#!/usr/bin/env bun
// Feed artifacts for a fork release (rune_update unified API contract, docs/fork/rune-feed-contract.md).
// Pure functions over already-hashed files; release.ts collects the inputs from the build output
// and calls rune-update-sign for the Ed25519 signatures (script/mb stays zero-dependency).
// The electron-updater latest*.yml compatibility feed is retired (clean break, design §4).

import type { ReleasePlan } from "./plan"

/** One release artifact as found in the desktop build output, hashed by the collect step. */
export interface ReleaseFile {
  /** File name, e.g. myopenbuild-2.6.5-my.1-windows-x64.tar.zst (package.ps1 stem). */
  name: string
  /** Bytes of the file. */
  size: number
  /** Lowercase hex sha256 — the rune_update target checksum. */
  sha256: string
}

export interface FeedConfig {
  /** Origin the release blobs are served from: the OSS bucket domain (or a loopback test site). */
  binaryOrigin: string
  /** The site CLI package name, e.g. myopenbuild. */
  cliPackage: string
}

/** The immutable per-version directory every release artifact is served from. */
export function releaseDir(plan: ReleasePlan) {
  return `/releases/${plan.version}`
}

/** stable publishes on the wire channel "latest"; dev stays "dev" (contract §1). */
export function wireChannel(channel: ReleasePlan["channel"]): "latest" | "dev" {
  return channel === "stable" ? "latest" : "dev"
}

/** The desktop manifest's path inside the feed tree (unified API layout, contract §1). */
export function desktopFeedPath(plan: ReleasePlan) {
  return `update/api/${wireChannel(plan.channel)}/desktop/myopenbuild`
}

/** The CLI version-check document's path inside the feed tree (contract unchanged). */
export function cliApiPath(plan: ReleasePlan) {
  return `update/api/${wireChannel(plan.channel)}/cli/npm`
}

/** One target artifact inside a signed manifest. `url` is not part of the signing payload. */
export interface TargetArtifact {
  url: string
  size: number
  sha256?: string
  sha512?: string
  signature?: string
  patches?: unknown[]
}

/** The signed schema:1 document rune-update-sign emits (ReleaseV1 shape, contract §5). */
export interface SignedReleaseV1 {
  schema: 1
  app: string
  artifact: string
  channel: string
  sequence: number
  release: {
    version: string
    rollout_percent: number
    required?: boolean
    notes?: string
    targets: Record<string, TargetArtifact>
  }
}

/** The unified API envelope the desktop's AnomalyFeed parses (contract §2). */
export interface UnifiedManifest {
  schema: 1
  channel: string
  name: string
  distribution: string
  version: string
  sequence: number
  metadata: {
    required?: boolean
    rollout_percent: number
    notes?: string
    targets: Record<string, TargetArtifact>
  }
}

/**
 * Reshapes a signed ReleaseV1 document into the unified envelope. Every field that enters the
 * signing payload (app/artifact/channel/sequence/version/target keys/size/checksum) is carried
 * over verbatim; url is not signed, so the OSS URL baked in at signing time stays valid.
 */
export function toUnifiedEnvelope(doc: SignedReleaseV1, channel: string): UnifiedManifest {
  if (doc.channel !== channel)
    throw new Error(`signed channel ${JSON.stringify(doc.channel)} does not match feed channel ${JSON.stringify(channel)}`)
  return {
    schema: 1,
    channel: doc.channel,
    name: doc.artifact,
    distribution: doc.app,
    version: doc.release.version,
    sequence: doc.sequence,
    metadata: {
      ...(doc.release.required ? { required: true } : {}),
      rollout_percent: doc.release.rollout_percent,
      ...(doc.release.notes !== undefined ? { notes: doc.release.notes } : {}),
      targets: doc.release.targets,
    },
  }
}

/**
 * Sequence allocation (contract §6 fork policy): an explicit value wins but never rolls back
 * below the published manifest; otherwise the published manifest's sequence + 1; first release
 * is 1. The published feed file itself is the counter — no separate state file.
 */
export function nextSequence(previous: UnifiedManifest | undefined, explicit?: number): number {
  if (explicit !== undefined) {
    if (!Number.isInteger(explicit) || explicit < 1) throw new Error(`--sequence must be a positive integer, got ${explicit}`)
    if (previous && explicit <= previous.sequence)
      throw new Error(`--sequence ${explicit} does not advance the published sequence ${previous.sequence}`)
    return explicit
  }
  return previous ? previous.sequence + 1 : 1
}

/**
 * Maps a release artifact name to its rune_update target key (preferred_targets order, contract
 * §3) plus the site manifest's platform/kind identity. Undefined = not a listed release artifact.
 */
export function classifyDesktopAsset(name: string): { targetKey: string; platform: string; kind: string } | undefined {
  const win = name.match(/^myopenbuild-.+-windows-(x64|arm64)(-setup)?\.(tar\.zst|zip|exe)$/)
  if (win) {
    const [, arch, setup, ext] = win
    if (ext === "exe" && !setup) return undefined
    if (ext !== "exe" && setup) return undefined
    const suffix = ext === "tar.zst" ? "-zst" : setup ? "-setup" : ""
    return { targetKey: `windows-${arch}${suffix}`, platform: `win-${arch}`, kind: ext === "tar.zst" ? "zst" : setup ? "exe" : "zip" }
  }
  const linux = name.match(/^myopenbuild-.+-linux-(x64|arm64)\.(tar\.zst|AppImage|deb|rpm)$/)
  if (linux) {
    const [, arch, ext] = linux
    const suffix = { "tar.zst": "-zst", AppImage: "-appimage", deb: "-deb", rpm: "-rpm" }[ext!]!
    return { targetKey: `linux-${arch}${suffix}`, platform: `linux-${arch}`, kind: ext === "tar.zst" ? "zst" : ext!.toLowerCase() }
  }
  const mac = name.match(/^myopenbuild-.+-macos-(x64|arm64)\.(tar\.zst|zip|dmg)$/)
  if (mac) {
    const [, arch, ext] = mac
    const suffix = ext === "tar.zst" ? "-zst" : ext === "dmg" ? "-dmg" : ""
    return { targetKey: `macos-${arch}${suffix}`, platform: `mac-${arch}`, kind: ext === "tar.zst" ? "zst" : ext! }
  }
  return undefined
}

export interface ManifestAsset {
  platform: string
  kind: string
  url: string
  size: number
  sha256: string
}

export interface SiteManifest {
  schemaVersion: 1
  generatedAt: string
  channels: {
    stable?: ManifestChannel
    dev?: ManifestChannel
  }
}

export interface ManifestChannel {
  version: string
  upstreamVersion: string
  releasedAt: string
  assets: ManifestAsset[]
  cli: { npm: string; version: string }
}

/**
 * The site manifest channel for one release (download island). Asset URLs are absolute on the
 * binary origin and unique. beta is retired from the site contract (design §4).
 */
export function buildManifestChannel(
  plan: ReleasePlan,
  config: FeedConfig,
  releasedAt: string,
  generatedAt: string,
  files: ReleaseFile[],
): { manifest: SiteManifest; matched: number } {
  const assets: ManifestAsset[] = []
  for (const file of files) {
    const found = classifyDesktopAsset(file.name)
    if (!found) continue
    assets.push({
      platform: found.platform,
      kind: found.kind,
      url: `${config.binaryOrigin}${releaseDir(plan)}/${file.name}`,
      size: file.size,
      sha256: file.sha256,
    })
  }
  const urls = new Set(assets.map((asset) => asset.url))
  if (urls.size !== assets.length) throw new Error(`Manifest asset URLs must be unique: ${assets.map((a) => a.url).join(", ")}`)
  const channel: ManifestChannel = {
    version: plan.version,
    upstreamVersion: plan.upstreamVersion,
    releasedAt,
    assets,
    cli: { npm: config.cliPackage, version: plan.version },
  }
  return {
    manifest: { schemaVersion: 1, generatedAt, channels: { [plan.channel]: channel } as SiteManifest["channels"] },
    matched: assets.length,
  }
}

/**
 * The CLI version-check document served at /update/api/<channel>/cli/npm. Both consumers only
 * read these fields: the root install script extracts version, and updater.ts requires version
 * plus metadata.package. Contract unchanged by the Rune migration.
 */
export function buildCliApi(plan: ReleasePlan, config: FeedConfig): { version: string; metadata: { package: string } } {
  return { version: plan.version, metadata: { package: config.cliPackage } }
}