#!/usr/bin/env bun
// Feed artifacts for a fork release (分发设计 §3 契约 3/6、§4 管线 1 第 3-4 步). Pure functions over
// already-hashed files; release.ts collects the inputs from the build output.

import type { ReleasePlan } from "./plan"

/** One installer as found in the desktop build output, hashed by the collect step. */
export interface ReleaseFile {
  /** File name, e.g. myopenbuild-desktop-win-x64.exe. */
  name: string
  /** Bytes of the file. */
  size: number
  /** Hex sha256, for the site manifest. */
  sha256: string
  /** Base64 sha512, for the electron-updater yml. */
  sha512: string
  /** Co-located .blockmap, when electron-builder emitted one (differential downloads). */
  blockmap?: { name: string; size: number }
}

export interface FeedConfig {
  /** Origin the installer blobs are served from (两源设计 §3): the OSS bucket domain. */
  binaryOrigin: string
  /** The site CLI package name, e.g. myopenbuild. */
  cliPackage: string
}

/** The immutable per-version directory every installer is served from. */
export function releaseDir(plan: ReleasePlan) {
  return `/releases/${plan.version}`
}

export interface DesktopYml {
  version: string
  files: Array<{ url: string; sha512: string; size: number; blockMapSize?: number }>
  path: string
  sha512: string
  releaseDate: string
}

/**
 * The legacy top-level artifact of a feed, mirroring electron-builder: the extension the updater
 * actually installs (exe on Windows, zip on macOS where the dmg is install-only, AppImage on Linux)
 * preferring the x64 build, since a mixed-arch group may list arm64 first by directory order.
 */
function primaryFile(files: ReleaseFile[]): ReleaseFile {
  const preferred = files.some((f) => f.name.startsWith("myopenbuild-desktop-mac-"))
    ? ".zip"
    : files.some((f) => f.name.startsWith("myopenbuild-desktop-linux-"))
      ? ".AppImage"
      : ".exe"
  const candidates = files.filter((f) => f.name.endsWith(preferred))
  const chosen = candidates.find((f) => !ARM.test(f.name)) ?? candidates[0]
  if (!chosen) throw new Error(`A desktop feed needs a ${preferred} primary artifact`)
  return chosen
}

/**
 * One electron-updater channel manifest. The URL fields are absolute because the yml (served by the
 * self-hosted site) and the installer blobs (served by the bucket origin) live on two different
 * hosts, and electron-updater resolves relative URLs against the feed directory. The version field
 * is required here: unlike the
 * upstream update server, static yml files get no injected version.
 */
export function buildDesktopYml(plan: ReleasePlan, config: FeedConfig, releasedAt: string, files: ReleaseFile[]): DesktopYml {
  const listed = files.map((file) => ({
    url: `${config.binaryOrigin}${releaseDir(plan)}/${file.name}`,
    sha512: file.sha512,
    size: file.size,
    ...(file.blockmap ? { blockMapSize: file.blockmap.size } : {}),
  }))
  if (!listed.length) throw new Error("A desktop feed needs at least one installer")
  const primary = primaryFile(files)
  const primaryEntry = listed[files.indexOf(primary)]!
  return {
    version: plan.version,
    files: listed,
    path: primaryEntry.url,
    sha512: primaryEntry.sha512,
    releaseDate: releasedAt,
  }
}

/** YAML for a DesktopYml object; only nested maps and short scalars, so a flat serializer suffices. */
export function stringifyDesktopYml(yml: DesktopYml): string {
  const lines: string[] = [`version: ${yml.version}`]
  lines.push("files:")
  for (const file of yml.files) {
    lines.push(`  - url: ${file.url}`)
    lines.push(`    sha512: ${file.sha512}`)
    lines.push(`    size: ${file.size}`)
    if (file.blockMapSize !== undefined) lines.push(`    blockMapSize: ${file.blockMapSize}`)
  }
  lines.push(`path: ${yml.path}`)
  lines.push(`sha512: ${yml.sha512}`)
  lines.push(`releaseDate: ${JSON.stringify(yml.releaseDate)}`)
  return lines.join("\n") + "\n"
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
    beta?: ManifestChannel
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
 * The site manifest channel for one release. `classify` maps a file name to the download-island
 * platform and asset kind, or returns undefined for files the site does not list (blockmaps,
 * app.tar intermediates). Asset URLs are absolute on the binary origin and unique (两源设计 §3.2).
 */
export function buildManifestChannel(
  plan: ReleasePlan,
  config: FeedConfig,
  releasedAt: string,
  generatedAt: string,
  files: ReleaseFile[],
  classify: (file: ReleaseFile) => { platform: string; kind: string } | undefined,
): { manifest: SiteManifest; matched: number } {
  const assets: ManifestAsset[] = []
  for (const file of files) {
    const found = classify(file)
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
 * The CLI version-check document served at /update/api/<channel>/cli/npm (design §3 决定 6,
 * 方案 A 形态). Both consumers only read these fields: the root install script extracts version,
 * and updater.ts requires version plus metadata.package. If the pending A/B decision lands on 方案 B
 * (a site-side proxy to the registry), only this endpoint's hosting changes, not this shape.
 */
export function buildCliApi(plan: ReleasePlan, config: FeedConfig): { version: string; metadata: { package: string } } {
  return { version: plan.version, metadata: { package: config.cliPackage } }
}

/** Map a collected desktop file name to its manifest platform, or undefined when it is not a listed asset. */
export function classifyDesktopAsset(name: string): { platform: string; kind: string } | undefined {
  const win = name.match(/^myopenbuild-desktop-win-(x64|arm64)\.exe$/)
  if (win) return { platform: `win-${win[1]}`, kind: "exe" }
  const dmg = name.match(/^myopenbuild-desktop-mac-(arm64|x64)\.dmg$/)
  if (dmg) return { platform: `mac-${dmg[1]}`, kind: "dmg" }
  const zip = name.match(/^myopenbuild-desktop-mac-(arm64|x64)\.zip$/)
  if (zip) return { platform: `mac-${zip[1]}`, kind: "zip" }
  const linux = name.match(/^myopenbuild-desktop-linux-(x86_64|amd64|x64|aarch64|arm64)\.(AppImage|deb|rpm)$/)
  if (linux) {
    const arch = { x86_64: "x64", amd64: "x64", x64: "x64", aarch64: "arm64", arm64: "arm64" }[linux[1]!]!
    return { platform: `linux-${arch}`, kind: linux[2]!.toLowerCase() }
  }
  return undefined
}

/** Installer extensions electron-updater or the site lists; intermediates like app.tar are skipped. */
const INSTALLER = /\.(exe|dmg|zip|AppImage|deb|rpm)$/
const ARM = /-(arm64|aarch64)\./

/**
 * Which electron-updater channel file a desktop installer belongs to. Windows takes latest.yml and
 * mac latest-mac.yml, both of which list every arch (the updater filters by an `arm64` token in the
 * URL); linux splits by arch because the updater requests `latest-<getChannelFilePrefix()>`:
 * latest-linux.yml on x64, latest-linux-arm64.yml on arm64.
 */
export function desktopFeedFile(name: string): "latest.yml" | "latest-mac.yml" | "latest-linux.yml" | "latest-linux-arm64.yml" | undefined {
  if (!INSTALLER.test(name)) return undefined
  if (name.startsWith("myopenbuild-desktop-win-")) return "latest.yml"
  if (name.startsWith("myopenbuild-desktop-mac-")) return "latest-mac.yml"
  if (name.startsWith("myopenbuild-desktop-linux-")) return ARM.test(name) ? "latest-linux-arm64.yml" : "latest-linux.yml"
  return undefined
}
