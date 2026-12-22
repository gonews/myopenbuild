import { describe, expect, test } from "bun:test"
import {
  buildCliApi,
  buildManifestChannel,
  classifyDesktopAsset,
  cliApiPath,
  desktopFeedPath,
  nextSequence,
  toUnifiedEnvelope,
  wireChannel,
  type ReleaseFile,
  type SignedReleaseV1,
} from "./feed"
import { planRelease } from "./plan"

const plan = planRelease("v2.6.5-my.1")
const devPlan = planRelease("v2.6.5-mb1")
const config = { binaryOrigin: "https://myopenbuild.oss-cn-beijing.aliyuncs.com", cliPackage: "myopenbuild" }
const file = (name: string, extra: Partial<ReleaseFile> = {}): ReleaseFile => ({
  name,
  size: 100,
  sha256: "a".repeat(64),
  ...extra,
})

const signed = (overrides: Partial<SignedReleaseV1> = {}): SignedReleaseV1 => ({
  schema: 1,
  app: "myopenbuild",
  artifact: "desktop",
  channel: "latest",
  sequence: 7,
  release: {
    version: "2.6.5-my.1",
    rollout_percent: 100,
    targets: {
      "windows-x64-zst": {
        url: "https://myopenbuild.oss-cn-beijing.aliyuncs.com/releases/2.6.5-my.1/myopenbuild-2.6.5-my.1-windows-x64.tar.zst",
        size: 100,
        sha256: "a".repeat(64),
        signature: "c2lnbmF0dXJl",
      },
    },
  },
  ...overrides,
})

describe("wireChannel / feed paths", () => {
  test("stable publishes on the latest wire channel, dev stays dev", () => {
    expect(wireChannel("stable")).toBe("latest")
    expect(wireChannel("dev")).toBe("dev")
    expect(desktopFeedPath(plan)).toBe("update/api/latest/desktop/myopenbuild")
    expect(desktopFeedPath(devPlan)).toBe("update/api/dev/desktop/myopenbuild")
    expect(cliApiPath(plan)).toBe("update/api/latest/cli/npm")
  })
})

describe("classifyDesktopAsset", () => {
  test("windows artifacts map to rune_update target keys", () => {
    expect(classifyDesktopAsset("myopenbuild-2.6.5-my.1-windows-x64.tar.zst")).toEqual({ targetKey: "windows-x64-zst", platform: "win-x64", kind: "zst" })
    expect(classifyDesktopAsset("myopenbuild-2.6.5-my.1-windows-x64.zip")).toEqual({ targetKey: "windows-x64", platform: "win-x64", kind: "zip" })
    expect(classifyDesktopAsset("myopenbuild-2.6.5-my.1-windows-x64-setup.exe")).toEqual({ targetKey: "windows-x64-setup", platform: "win-x64", kind: "exe" })
    expect(classifyDesktopAsset("myopenbuild-2.6.5-my.1-windows-arm64.tar.zst")).toEqual({ targetKey: "windows-arm64-zst", platform: "win-arm64", kind: "zst" })
  })

  test("linux artifacts map all four formats", () => {
    expect(classifyDesktopAsset("myopenbuild-2.6.5-my.1-linux-x64.tar.zst")).toEqual({ targetKey: "linux-x64-zst", platform: "linux-x64", kind: "zst" })
    expect(classifyDesktopAsset("myopenbuild-2.6.5-my.1-linux-x64.AppImage")).toEqual({ targetKey: "linux-x64-appimage", platform: "linux-x64", kind: "appimage" })
    expect(classifyDesktopAsset("myopenbuild-2.6.5-my.1-linux-arm64.deb")).toEqual({ targetKey: "linux-arm64-deb", platform: "linux-arm64", kind: "deb" })
    expect(classifyDesktopAsset("myopenbuild-2.6.5-my.1-linux-arm64.rpm")).toEqual({ targetKey: "linux-arm64-rpm", platform: "linux-arm64", kind: "rpm" })
  })

  test("macos patterns are ready for the deferred mac builds", () => {
    expect(classifyDesktopAsset("myopenbuild-2.6.5-my.1-macos-arm64.tar.zst")).toEqual({ targetKey: "macos-arm64-zst", platform: "mac-arm64", kind: "zst" })
    expect(classifyDesktopAsset("myopenbuild-2.6.5-my.1-macos-arm64.zip")).toEqual({ targetKey: "macos-arm64", platform: "mac-arm64", kind: "zip" })
    expect(classifyDesktopAsset("myopenbuild-2.6.5-my.1-macos-x64.dmg")).toEqual({ targetKey: "macos-x64-dmg", platform: "mac-x64", kind: "dmg" })
  })

  test("non-artifacts and bare exe are skipped", () => {
    expect(classifyDesktopAsset("myopenbuild-2.6.5-my.1-windows-x64.exe")).toBeUndefined()
    expect(classifyDesktopAsset("myopenbuild-2.6.5-my.1-windows-x64.tar.zst.blockmap")).toBeUndefined()
    expect(classifyDesktopAsset("opencode-desktop-win-x64.tar.zst")).toBeUndefined()
    expect(classifyDesktopAsset("stage")).toBeUndefined()
  })
})

describe("toUnifiedEnvelope", () => {
  test("carries signing-payload fields verbatim into the unified shape", () => {
    const envelope = toUnifiedEnvelope(signed(), "latest")
    expect(envelope).toEqual({
      schema: 1,
      channel: "latest",
      name: "desktop",
      distribution: "myopenbuild",
      version: "2.6.5-my.1",
      sequence: 7,
      metadata: {
        rollout_percent: 100,
        targets: signed().release.targets,
      },
    })
  })

  test("required and notes pass through only when present", () => {
    const doc = signed()
    doc.release.required = true
    doc.release.notes = "myopenbuild 2.6.5-my.1"
    const envelope = toUnifiedEnvelope(doc, "latest")
    expect(envelope.metadata.required).toBe(true)
    expect(envelope.metadata.notes).toBe("myopenbuild 2.6.5-my.1")
  })

  test("a channel mismatch between signature and feed fails loudly", () => {
    expect(() => toUnifiedEnvelope(signed(), "dev")).toThrow(/does not match/)
  })
})

describe("nextSequence", () => {
  test("first release is 1, published manifest advances by 1", () => {
    expect(nextSequence(undefined)).toBe(1)
    expect(nextSequence(toUnifiedEnvelope(signed(), "latest"))).toBe(8)
  })

  test("explicit sequence wins but never rolls back", () => {
    const prev = toUnifiedEnvelope(signed(), "latest")
    expect(nextSequence(prev, 42)).toBe(42)
    expect(nextSequence(undefined, 5)).toBe(5)
    expect(() => nextSequence(prev, 7)).toThrow(/does not advance/)
    expect(() => nextSequence(prev, 6)).toThrow(/does not advance/)
    expect(() => nextSequence(undefined, 0)).toThrow(/positive integer/)
    expect(() => nextSequence(undefined, 1.5)).toThrow(/positive integer/)
  })
})

describe("buildManifestChannel", () => {
  test("classifies the new artifact names into unique absolute asset urls", () => {
    const { manifest, matched } = buildManifestChannel(plan, config, "2026-12-22", "2026-12-22", [
      file("myopenbuild-2.6.5-my.1-windows-x64.tar.zst"),
      file("myopenbuild-2.6.5-my.1-windows-x64-setup.exe"),
      file("myopenbuild-2.6.5-my.1-linux-x64.AppImage"),
      file("stage"),
    ])
    expect(matched).toBe(3)
    expect(manifest.schemaVersion).toBe(1)
    const stable = manifest.channels.stable!
    expect(stable.upstreamVersion).toBe("2.6.5")
    expect(stable.cli).toEqual({ npm: "myopenbuild", version: "2.6.5-my.1" })
    expect(stable.assets.map((asset) => asset.platform).sort()).toEqual(["linux-x64", "win-x64", "win-x64"])
    expect(stable.assets[0]!.url).toStartWith("https://myopenbuild.oss-cn-beijing.aliyuncs.com/releases/2.6.5-my.1/")
    expect(Object.keys(manifest.channels)).toEqual(["stable"])
  })

  test("the dev channel lands under channels.dev", () => {
    const { manifest } = buildManifestChannel(devPlan, config, "now", "now", [file("myopenbuild-2.6.5-mb1-windows-x64.tar.zst")])
    expect(manifest.channels.dev!.version).toBe("2.6.5-mb1")
    expect(manifest.channels.stable).toBeUndefined()
  })
})

describe("buildCliApi", () => {
  test("carries exactly the fields both CLI consumers read", () => {
    expect(buildCliApi(plan, config)).toEqual({ version: "2.6.5-my.1", metadata: { package: "myopenbuild" } })
  })
})