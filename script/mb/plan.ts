#!/usr/bin/env bun
// Release plans for fork tags (分发设计 §6「版本号」: 上游版本 + -my.N 后缀). Pure functions; the
// executable entry is release.ts. Fork releases are tag-driven, unlike the upstream event matrix.

export type Channel = "stable" | "beta" | "dev"

export interface ReleasePlan {
  /** The git tag, e.g. v2.5.1-my.1. */
  tag: string
  /** npm/package version, e.g. 2.5.1-my.1. Valid semver: the suffix is a prerelease. */
  version: string
  /** Upstream baseline, e.g. 2.5.1. Recorded in the site manifest. */
  upstreamVersion: string
  channel: Channel
  /** Desktop feed directory (stable|beta|dev), matching the electron-builder config. */
  feed: Channel
  /** npm dist-tag the CLI wrapper is published under. */
  npmTag: "latest" | "beta" | "dev"
  /** Whether the npm stage runs for this channel. */
  publishNpm: boolean
}

const BASE = "([0-9]+\\.[0-9]+\\.[0-9]+)"
const TAGS: Array<{ pattern: RegExp; channel: Channel; npmTag: ReleasePlan["npmTag"] }> = [
  { pattern: new RegExp(`^v${BASE}-my\\.([0-9]+)$`), channel: "stable", npmTag: "latest" },
  { pattern: new RegExp(`^v${BASE}-beta-my\\.([0-9]+)$`), channel: "beta", npmTag: "beta" },
  // Practice tags (v2.5.1-mb3 and friends) map to the dev feed and never touch npm.
  { pattern: new RegExp(`^v${BASE}-mb[0-9]+$`), channel: "dev", npmTag: "dev" },
]

/** `planRelease("v2.5.1-my.1")` or an Error naming the accepted tag shapes. */
export function planRelease(tag: string): ReleasePlan {
  for (const { pattern, channel, npmTag } of TAGS) {
    const match = tag.match(pattern)
    if (!match) continue
    const upstreamVersion = match[1]!
    return {
      tag,
      version: tag.slice(1),
      upstreamVersion,
      channel,
      feed: channel,
      npmTag,
      publishNpm: channel !== "dev",
    }
  }
  throw new Error(
    `Unsupported release tag ${JSON.stringify(tag)}: expected v<upstream>-my.<N>, v<upstream>-beta-my.<N> or v<upstream>-mb<N>`,
  )
}
