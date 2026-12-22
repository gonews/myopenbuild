import { describe, expect, test } from "bun:test"
import { buildChangelog, parseForkChangelog } from "./changelog"

const MARKDOWN = `# myopenbuild fork changelog

Intro text ignored.

## v2.5.1-my.1 — 2026-12-18

### Highlights

- **订阅网关内置**: myopenbuild Console 提供商位于 Popular 首位, 登录即可用。
- **自建更新源**: 桌面与 CLI 更新均走 myopenbuild.com。
- plain bullet without a bold title is skipped

### Other

- **Not captured**: Highlights ended here.

## v2.5.1-mb3 — 2026-12-17

### Highlights

- **Practice release**: no highlights of its own.
`

describe("parseForkChangelog", () => {
  test("sections become releases newest first with one Desktop group", () => {
    const releases = parseForkChangelog(MARKDOWN)
    expect(releases.map((release) => release.tag)).toEqual(["v2.5.1-my.1", "v2.5.1-mb3"])
    expect(releases.map((release) => release.date)).toEqual(["2026-12-18", "2026-12-17"])
    const first = releases[0]!
    expect(first.highlights).toHaveLength(1)
    expect(first.highlights[0]!.source).toBe("Desktop")
    expect(first.highlights[0]!.items).toEqual([
      { title: "订阅网关内置", description: "myopenbuild Console 提供商位于 Popular 首位, 登录即可用。" },
      { title: "自建更新源", description: "桌面与 CLI 更新均走 myopenbuild.com。" },
    ])
  })

  test("sections without usable bullets still parse", () => {
    const release = parseForkChangelog("## v1.0.0-my.1\n### Highlights\n").find((r) => r.tag === "v1.0.0-my.1")!
    expect(release.highlights).toEqual([])
    expect(release.date).toBeUndefined()
  })

  test("the document shape matches what the desktop What's New panel decodes", () => {
    const document = buildChangelog(parseForkChangelog(MARKDOWN))
    expect(document.releases[0]).toMatchObject({ tag: "v2.5.1-my.1", tag_name: "v2.5.1-my.1" })
    const group = document.releases[0]!.highlights[0]!
    expect(group.source.toLowerCase()).toContain("desktop")
  })
})
