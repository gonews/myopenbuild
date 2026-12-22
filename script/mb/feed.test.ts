import { describe, expect, test } from "bun:test"
import {
  buildCliApi,
  buildDesktopYml,
  buildManifestChannel,
  classifyDesktopAsset,
  desktopFeedFile,
  stringifyDesktopYml,
  type ReleaseFile,
} from "./feed"
import { planRelease } from "./plan"

const plan = planRelease("v2.5.1-my.1")
const config = { binaryOrigin: "https://myopenbuild.oss-cn-beijing.aliyuncs.com", cliPackage: "myopenbuild" }
const file = (name: string, extra: Partial<ReleaseFile> = {}): ReleaseFile => ({
  name,
  size: 100,
  sha256: "a".repeat(64),
  sha512: "zz".repeat(43) + "==",
  ...extra,
})

describe("buildDesktopYml", () => {
  test("absolute installer URLs and the version field are present", () => {
    const yml = buildDesktopYml(plan, config, "2026-12-18T10:00:00.000Z", [
      file("myopenbuild-desktop-win-x64.exe", { blockmap: { name: "myopenbuild-desktop-win-x64.exe.blockmap", size: 9 } }),
    ])
    expect(yml.version).toBe("2.5.1-my.1")
    expect(yml.files[0]!.url).toBe("https://myopenbuild.oss-cn-beijing.aliyuncs.com/releases/2.5.1-my.1/myopenbuild-desktop-win-x64.exe")
    expect(yml.files[0]!.blockMapSize).toBe(9)
    expect(yml.path).toBe(yml.files[0]!.url)
    expect(yml.releaseDate).toBe("2026-12-18T10:00:00.000Z")
  })

  test("the serialized yml round-trips through the YAML subset electron-updater parses", () => {
    const yml = buildDesktopYml(plan, config, "2026-12-18T10:00:00.000Z", [
      file("myopenbuild-desktop-win-x64.exe"),
      file("myopenbuild-desktop-win-arm64.exe"),
    ])
    const text = stringifyDesktopYml(yml)
    expect(text).toContain("version: 2.5.1-my.1")
    expect(text.match(/^  - url:/gm)).toHaveLength(2)
    expect(text.endsWith("\n")).toBe(true)
  })

  test("the top-level path prefers the updater artifact: zip over dmg, x64 over arm64", () => {
    const mac = buildDesktopYml(plan, config, "now", [
      file("myopenbuild-desktop-mac-arm64.dmg"),
      file("myopenbuild-desktop-mac-arm64.zip"),
      file("myopenbuild-desktop-mac-x64.dmg"),
      file("myopenbuild-desktop-mac-x64.zip"),
    ])
    expect(mac.path).toBe("https://myopenbuild.oss-cn-beijing.aliyuncs.com/releases/2.5.1-my.1/myopenbuild-desktop-mac-x64.zip")
    expect(mac.sha512).toBe(mac.files[3]!.sha512)
    const win = buildDesktopYml(plan, config, "now", [
      file("myopenbuild-desktop-win-arm64.exe"),
      file("myopenbuild-desktop-win-x64.exe"),
    ])
    expect(win.path).toEndWith("myopenbuild-desktop-win-x64.exe")
  })

  test("an empty installer list fails loudly", () => {
    expect(() => buildDesktopYml(plan, config, "now", [])).toThrow(/at least one installer/)
  })
})

describe("buildManifestChannel", () => {
  test("classifies installers and emits absolute binary-origin unique asset urls", () => {
    const { manifest, matched } = buildManifestChannel(plan, config, "2026-12-18", "2026-12-18", [
      file("myopenbuild-desktop-win-x64.exe"),
      file("myopenbuild-desktop-mac-arm64.dmg"),
      file("myopenbuild-desktop-mac-arm64.app.tar"),
      file("myopenbuild-desktop-linux-x86_64.AppImage"),
    ], (entry) => classifyDesktopAsset(entry.name))
    expect(matched).toBe(3)
    expect(manifest.schemaVersion).toBe(1)
    const stable = manifest.channels.stable!
    expect(stable.upstreamVersion).toBe("2.5.1")
    expect(stable.cli).toEqual({ npm: "myopenbuild", version: "2.5.1-my.1" })
    expect(stable.assets.map((asset) => asset.platform).sort()).toEqual(["linux-x64", "mac-arm64", "win-x64"])
    expect(stable.assets[0]!.url).toStartWith("https://myopenbuild.oss-cn-beijing.aliyuncs.com/releases/2.5.1-my.1/")
  })

  test("the app.tar intermediate is never a listed asset", () => {
    expect(classifyDesktopAsset("myopenbuild-desktop-mac-arm64.app.tar")).toBeUndefined()
    expect(desktopFeedFile("myopenbuild-desktop-mac-arm64.app.tar")).toBeUndefined()
  })

  test("linux deb and rpm map through the arch aliases", () => {
    expect(classifyDesktopAsset("myopenbuild-desktop-linux-amd64.deb")).toEqual({ platform: "linux-x64", kind: "deb" })
    expect(classifyDesktopAsset("myopenbuild-desktop-linux-aarch64.rpm")).toEqual({ platform: "linux-arm64", kind: "rpm" })
  })

  test("linux feeds split by arch the way electron-updater requests them", () => {
    expect(desktopFeedFile("myopenbuild-desktop-linux-x64.AppImage")).toBe("latest-linux.yml")
    expect(desktopFeedFile("myopenbuild-desktop-linux-x64.deb")).toBe("latest-linux.yml")
    expect(desktopFeedFile("myopenbuild-desktop-linux-arm64.deb")).toBe("latest-linux-arm64.yml")
    expect(desktopFeedFile("myopenbuild-desktop-linux-aarch64.rpm")).toBe("latest-linux-arm64.yml")
    expect(desktopFeedFile("myopenbuild-desktop-win-x64.exe")).toBe("latest.yml")
    expect(desktopFeedFile("myopenbuild-desktop-mac-x64.dmg")).toBe("latest-mac.yml")
  })
})

describe("buildCliApi", () => {
  test("carries exactly the fields both CLI consumers read", () => {
    expect(buildCliApi(plan, config)).toEqual({ version: "2.5.1-my.1", metadata: { package: "myopenbuild" } })
  })
})
