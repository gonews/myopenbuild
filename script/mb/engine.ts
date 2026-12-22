#!/usr/bin/env bun
// Engine mirror (design §4/§5, docs/fork/rune-feed-contract.md §7): pulls the upstream engine
// index, picks the version compatible with this fork's ENGINE_REVISION pins, downloads the
// selected platform archives, verifies sha256, and emits a mirror index whose URLs point at the
// fork binary origin. Archive bytes are untouched, so upstream's Authenticode signatures still
// verify client-side at install time (url is not in any signing payload). The mirror-time check
// is sha256 transport integrity — script/mb stays zero-dependency and cannot inspect signatures
// inside the archives; the client's publisher pin does that (E2E proves it on a loopback site).

import { createHash } from "node:crypto"
import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

/** The fork's pinned engine revisions (crates/browser-pane ENGINE_REVISION, office installer). */
export const ENGINE_REVISIONS: Record<string, number> = { "browser-engine": 69, "office-engine": 11 }
export const UPSTREAM_API = "https://opencode.ai/update/api"

export interface EngineTarget {
  url: string
  size: number
  sha256: string
}

export interface EngineIndex {
  channel: string
  name: string
  distribution: string
  version: string
  metadata: {
    targets: Record<string, EngineTarget>
    history?: Array<{ version: string; targets: Record<string, EngineTarget> }>
    revoked_versions?: string[]
    notes_url?: string
    github?: unknown
  }
}

/** `<base>-<revision>`: the revision is the fourth segment after '.' / '-' splits. */
export function revisionOf(version: string): number | undefined {
  const parts = version.split(/[.-]/)
  if (parts.length !== 4) return undefined
  const revision = Number(parts[3])
  return Number.isInteger(revision) && revision >= 0 ? revision : undefined
}

/** The newest index version whose revision matches the pin: the top, else the first history entry. */
export function compatibleVersion(index: EngineIndex, revision: number): { version: string; targets: Record<string, EngineTarget> } {
  if (revisionOf(index.version) === revision) return { version: index.version, targets: index.metadata.targets }
  for (const entry of index.metadata.history ?? []) {
    if (revisionOf(entry.version) === revision) return { version: entry.version, targets: entry.targets }
  }
  throw new Error(`no ${index.name} version with revision ${revision} in the upstream index (top ${index.version})`)
}

/** Target keys for one platform: browser splits into cef + wrapper (+ combined fallback). */
export function platformKeys(artifact: string, platform: string): string[] {
  return artifact === "browser-engine" ? [`${platform}-cef`, `${platform}-wrapper`, platform] : [platform]
}

export function selectTargets(artifact: string, targets: Record<string, EngineTarget>, platforms: string[]): Record<string, EngineTarget> {
  const selected: Record<string, EngineTarget> = {}
  for (const key of platforms.flatMap((platform) => platformKeys(artifact, platform))) {
    const target = targets[key]
    if (target) selected[key] = target
  }
  if (Object.keys(selected).length === 0) throw new Error(`no targets for platforms ${platforms.join(", ")} in the index`)
  return selected
}

/** The mirror envelope: pinned-compatible version on top, URLs rewritten, history emptied. */
export function mirrorIndex(
  index: EngineIndex,
  compatible: { version: string; targets: Record<string, EngineTarget> },
  binaryOrigin: string,
): EngineIndex {
  const targets: Record<string, EngineTarget> = {}
  for (const [key, target] of Object.entries(compatible.targets)) {
    const file = target.url.split("/").pop()!
    targets[key] = { ...target, url: `${binaryOrigin}/engines/${index.name}/${compatible.version}/${file}` }
  }
  return {
    channel: index.channel,
    name: index.name,
    distribution: index.distribution,
    version: compatible.version,
    metadata: {
      ...(index.metadata.notes_url ? { notes_url: index.metadata.notes_url } : {}),
      targets,
      history: [],
      revoked_versions: index.metadata.revoked_versions ?? [],
    },
  }
}

/** Downloads one archive and verifies its sha256 against the upstream index entry. */
async function fetchVerified(url: string, expectedSha256: string, dest: string): Promise<void> {
  const response = await fetch(url, { cache: "no-store" })
  if (!response.ok) throw new Error(`engine download GET ${url} -> ${response.status}`)
  if (!response.body) throw new Error(`engine download GET ${url} -> empty body`)
  // Stream the body rather than response.arrayBuffer(): Bun's arrayBuffer() intermittently
  // stalls on the large engine archives on Windows (a 128MB CEF archive never resolved in
  // 600s), while reading the stream completes reliably. Hash incrementally as chunks arrive.
  const hash = createHash("sha256")
  const chunks: Uint8Array[] = []
  const reader = response.body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    hash.update(value)
    chunks.push(value)
  }
  const actual = hash.digest("hex")
  if (actual !== expectedSha256) throw new Error(`engine sha256 mismatch for ${url}: expected ${expectedSha256}, got ${actual}`)
  await mkdir(path.dirname(dest), { recursive: true })
  await writeFile(dest, Buffer.concat(chunks))
}

/** The engine-mirror orchestration (release.ts dispatches here). */
export async function engineMirror(opts: {
  channel: "latest" | "dev"
  artifacts: string[]
  platforms: string[]
  outDir: string
  binaryOrigin: string
}): Promise<void> {
  for (const artifact of opts.artifacts) {
    const revision = ENGINE_REVISIONS[artifact]
    if (revision === undefined) throw new Error(`unknown engine artifact ${artifact}`)
    const response = await fetch(`${UPSTREAM_API}/${opts.channel}/${artifact}/opencode`, { cache: "no-store" })
    if (!response.ok) throw new Error(`upstream index GET ${artifact} (${opts.channel}) -> ${response.status}`)
    const index = (await response.json()) as EngineIndex
    const compatible = compatibleVersion(index, revision)
    const selected = selectTargets(artifact, compatible.targets, opts.platforms)
    const mirror = mirrorIndex(index, { version: compatible.version, targets: selected }, opts.binaryOrigin)
    for (const [key, target] of Object.entries(mirror.metadata.targets)) {
      const upstream = selected[key]!
      const file = upstream.url.split("/").pop()!
      const dest = path.join(opts.outDir, "engines", artifact, compatible.version, file)
      await fetchVerified(upstream.url, upstream.sha256, dest)
      console.log(`engine-mirror: ${artifact} ${key} ${file} (${target.size} bytes) sha256 ok`)
    }
    const feedFile = path.join(opts.outDir, "update", "api", opts.channel, artifact, "opencode")
    await mkdir(path.dirname(feedFile), { recursive: true })
    await writeFile(feedFile, JSON.stringify(mirror, null, 2) + "\n")
    console.log(`engine-mirror: ${path.relative(opts.outDir, feedFile)} (version ${compatible.version}, ${Object.keys(selected).length} targets)`)
  }
}
