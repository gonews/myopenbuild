import { describe, expect, test } from "bun:test"
import { compatibleVersion, mirrorIndex, platformKeys, revisionOf, selectTargets, type EngineIndex } from "./engine"

const target = (file: string) => ({ url: `https://opencode.ai/files/bin/latest-158.0.7-69-1/${file}`, size: 100, sha256: "b".repeat(64) })

const index = (overrides: Partial<EngineIndex> = {}): EngineIndex => ({
  channel: "latest",
  name: "browser-engine",
  distribution: "opencode",
  version: "158.0.7-76",
  metadata: {
    notes_url: "https://github.com/anomalyco/opencode",
    targets: {
      "windows-x64": target("OpenCode-Browser-Engine-158.0.7.76-windows-x64.tar.zst"),
      "windows-x64-cef": target("OpenCode-Browser-Engine-CEF-158.0.7.76-windows-x64.tar.zst"),
      "windows-x64-wrapper": target("OpenCode-Browser-Engine-Wrapper-158.0.7.76-windows-x64.tar.zst"),
      "linux-x64": target("OpenCode-Browser-Engine-158.0.7.76-linux-x64.tar.zst"),
    },
    history: [
      { version: "158.0.7-71", targets: { "windows-x64": target("old-71.tar.zst") } },
      {
        version: "158.0.7-69",
        targets: {
          "windows-x64": target("OpenCode-Browser-Engine-158.0.7.69-windows-x64.tar.zst"),
          "windows-x64-cef": target("OpenCode-Browser-Engine-CEF-158.0.7.69-windows-x64.tar.zst"),
          "windows-x64-wrapper": target("OpenCode-Browser-Engine-Wrapper-158.0.7.69-windows-x64.tar.zst"),
        },
      },
    ],
    revoked_versions: [],
  },
  ...overrides,
})

describe("revisionOf", () => {
  test("the revision is the fourth dot/dash segment", () => {
    expect(revisionOf("158.0.7-69")).toBe(69)
    expect(revisionOf("0.5.1-11")).toBe(11)
    expect(revisionOf("158.0.7")).toBeUndefined()
    expect(revisionOf("158.0.7-x")).toBeUndefined()
  })
})

describe("compatibleVersion", () => {
  test("a compatible top version wins without history", () => {
    const found = compatibleVersion(index({ version: "158.0.7-69" }), 69)
    expect(found.version).toBe("158.0.7-69")
  })

  test("an incompatible top falls back to the first compatible history entry", () => {
    const found = compatibleVersion(index(), 69)
    expect(found.version).toBe("158.0.7-69")
    expect(found.targets["windows-x64-cef"]).toBeDefined()
  })

  test("no compatible version anywhere fails loudly", () => {
    expect(() => compatibleVersion(index(), 99)).toThrow(/no browser-engine version with revision 99/)
  })
})

describe("platformKeys / selectTargets", () => {
  test("browser splits into cef + wrapper + combined, office is single", () => {
    expect(platformKeys("browser-engine", "windows-x64")).toEqual(["windows-x64-cef", "windows-x64-wrapper", "windows-x64"])
    expect(platformKeys("office-engine", "windows-x64")).toEqual(["windows-x64"])
  })

  test("selection keeps only the requested platforms and fails on empty", () => {
    const selected = selectTargets("browser-engine", index().metadata.history![1]!.targets, ["windows-x64"])
    expect(Object.keys(selected).sort()).toEqual(["windows-x64", "windows-x64-cef", "windows-x64-wrapper"])
    expect(() => selectTargets("browser-engine", index().metadata.history![1]!.targets, ["macos-arm64"])).toThrow(/no targets/)
  })
})

describe("mirrorIndex", () => {
  test("rewrites urls to the fork origin, pins the compatible top, empties history", () => {
    const compatible = compatibleVersion(index(), 69)
    const selected = selectTargets("browser-engine", compatible.targets, ["windows-x64"])
    const mirror = mirrorIndex(index(), { version: compatible.version, targets: selected }, "https://myopenbuild.oss-cn-beijing.aliyuncs.com")
    expect(mirror.version).toBe("158.0.7-69")
    expect(mirror.distribution).toBe("opencode")
    expect(mirror.name).toBe("browser-engine")
    expect(mirror.channel).toBe("latest")
    expect(mirror.metadata.history).toEqual([])
    expect(mirror.metadata.targets["windows-x64-cef"]!.url).toBe(
      "https://myopenbuild.oss-cn-beijing.aliyuncs.com/engines/browser-engine/158.0.7-69/OpenCode-Browser-Engine-CEF-158.0.7.69-windows-x64.tar.zst",
    )
    expect(mirror.metadata.targets["windows-x64-cef"]!.sha256).toBe("b".repeat(64))
    expect(mirror.metadata.targets["windows-x64-cef"]!.size).toBe(100)
  })
})
