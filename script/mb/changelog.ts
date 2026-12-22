#!/usr/bin/env bun
// The What's New changelog (分发设计 §3 决定 6: /changelog.json). Fork release notes live in
// docs/fork/CHANGELOG-my.md so upstream's CHANGELOG.md stays untouched; this turns the markdown
// into the exact shape packages/gui-plugins/src/updater/whats-new.tsx decodes.

/** One release entry as the desktop panel consumes it. `date` (YYYY-MM-DD, from the section
 *  heading `## v… — 2026-12-18`) is additive: whats-new.tsx ignores unknown fields, the site's
 *  /changelog page renders it. */
export interface ChangelogRelease {
  tag: string
  tag_name: string
  name: string
  date?: string
  highlights: ChangelogGroup[]
}

/**
 * whats-new.tsx keeps a group only when source contains "desktop", then expands items when present.
 * Group-level title/description are optional (the site never relies on them while items exist).
 */
export interface ChangelogGroup {
  source: string
  items: Array<{ title: string; description: string }>
}

const SECTION = /^## +(v[0-9][^ ]*)(?: *[—–-]+ *(\d{4}-\d{2}-\d{2}))?/
const HIGHLIGHT = /^### +Highlights *$/
const BULLET = /^ *- +\*\*([^*:]+)\*\*:?(.*)$/

/**
 * Parse fork changelog markdown, newest section first (the file's own order is kept).
 * Sections without a `### Highlights` block yield an entry with no items, and the desktop
 * renders nothing for them — bullet lines are the contract: `- **Title**: description`.
 */
export function parseForkChangelog(markdown: string): ChangelogRelease[] {
  const releases: ChangelogRelease[] = []
  let items: ChangelogGroup["items"] = []
  let current: ChangelogRelease | undefined
  let inHighlights = false

  const close = () => {
    if (current) current.highlights = items.length ? [{ source: "Desktop", items }] : []
    items = []
  }

  for (const line of markdown.split(/\r?\n/)) {
    const section = line.match(SECTION)
    if (section) {
      close()
      const tag = section[1]!
      current = { tag, tag_name: tag, name: tag, ...(section[2] ? { date: section[2] } : {}), highlights: [] }
      releases.push(current)
      inHighlights = false
      continue
    }
    if (!current) continue

    if (HIGHLIGHT.test(line)) {
      inHighlights = true
      continue
    }
    if (line.startsWith("### ")) {
      inHighlights = false
      continue
    }
    if (!inHighlights) continue

    const bullet = line.match(BULLET)
    if (!bullet) continue
    const title = bullet[1]!.trim()
    const description = bullet[2]!.replace(/^:\s*/, "").trim()
    if (title && description) items.push({ title, description })
  }
  close()

  return releases
}

/** The document served at /changelog.json; the desktop accepts the array or the wrapped object. */
export function buildChangelog(releases: ChangelogRelease[]): { releases: ChangelogRelease[] } {
  return { releases }
}
