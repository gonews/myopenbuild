import { describe, expect, test } from "bun:test"
import {
  LINUX_SIZES,
  MASKABLE_SCALE,
  PWA_ICONS,
  alwaysDesktopFaces,
  channelDir,
  channelFaces,
  pwaFaces,
} from "./icons"

describe("channelDir", () => {
  test("maps each channel to its Rune asset folder", () => {
    expect(channelDir("prod")).toBe("icon-prod")
    expect(channelDir("dev")).toBe("icon-dev")
    expect(channelDir("beta")).toBe("icon")
  })

  test("the three channels select three distinct folders", () => {
    expect(new Set(["prod", "dev", "beta"].map(channelDir)).size).toBe(3)
  })
})

describe("channelFaces", () => {
  test("prod carries the packaged set under icon-prod, without icon-1024 or the composer bundle", () => {
    const faces = channelFaces("prod")
    expect(faces.every((f) => f.startsWith("icon-prod/"))).toBe(true)
    for (const f of ["icon-prod/icon.ico", "icon-prod/icon.icns", "icon-prod/art-512.png", "icon-prod/icon.png", "icon-prod/32x32.png", "icon-prod/64x64.png", "icon-prod/128x128.png", "icon-prod/128x128@2x.png"]) {
      expect(faces).toContain(f)
    }
    expect(faces).not.toContain("icon-prod/icon-1024.png")
    expect(faces.some((f) => f.includes("icon.icon"))).toBe(false)
  })

  test("dev is the packaged set plus icon-1024 under icon-dev", () => {
    const faces = channelFaces("dev")
    expect(faces.every((f) => f.startsWith("icon-dev/"))).toBe(true)
    expect(faces).toContain("icon-dev/icon.ico")
    expect(faces).toContain("icon-dev/icon.icns")
    expect(faces).toContain("icon-dev/icon-1024.png")
    expect(faces).toContain("icon-dev/icon.png")
  })

  test("beta is the base set: assets/icon art + linux with the root exe/bundle ico/icns", () => {
    const faces = channelFaces("beta")
    expect(faces).toContain("icon/art-512.png")
    expect(faces).toContain("icon/icon-1024.png")
    expect(faces).toContain("icon.ico")
    expect(faces).toContain("icon.icns")
    // the base folder keeps no packaged per-size PNGs or icon.png of its own
    expect(faces.some((f) => f.startsWith("icon/") && /32x32|64x64|128x128|icon\.png/.test(f))).toBe(false)
  })

  test("every channel ships the linux hicolor sizes the packaging scripts install", () => {
    for (const channel of ["prod", "dev", "beta"]) {
      const dir = channel === "beta" ? "icon" : channelDir(channel)
      for (const s of LINUX_SIZES) expect(channelFaces(channel)).toContain(`${dir}/linux/${s}.png`)
    }
  })

  test("no channel emits the Tauri-era MSIX Square/Store logos the Rune layout does not consume", () => {
    for (const channel of ["prod", "dev", "beta"]) {
      expect(channelFaces(channel).some((f) => /Square\d|StoreLogo/.test(f))).toBe(false)
    }
  })
})

describe("alwaysDesktopFaces", () => {
  test("the beta/base set and the stray story icon are channel-independent", () => {
    const faces = alwaysDesktopFaces()
    for (const f of channelFaces("beta")) expect(faces).toContain(f)
    expect(faces).toContain("stray-icon.icns")
  })
})

describe("size tables", () => {
  test("linux sizes match package-linux.sh (16..256 incl. the KDE 22)", () => {
    expect([...LINUX_SIZES]).toEqual([16, 22, 24, 32, 48, 64, 128, 256])
  })

  test("maskable safe zone keeps the art inside the canvas", () => {
    expect(MASKABLE_SCALE).toBeGreaterThan(0)
    expect(MASKABLE_SCALE).toBeLessThan(1)
  })
})

describe("web PWA faces", () => {
  test("the seven manifest/index.html icons are present with their declared sizes", () => {
    expect(pwaFaces()).toEqual(["icon-192.png", "icon-512.png", "maskable-192.png", "maskable-512.png", "favicon-32.png", "favicon-96.png", "apple-touch-icon.png"])
    const byFile = new Map(PWA_ICONS.map((i) => [i.file, i]))
    expect(byFile.get("icon-192.png")?.size).toBe(192)
    expect(byFile.get("icon-512.png")?.size).toBe(512)
    expect(byFile.get("favicon-32.png")?.size).toBe(32)
    expect(byFile.get("favicon-96.png")?.size).toBe(96)
    expect(byFile.get("apple-touch-icon.png")?.size).toBe(180)
  })

  test("only the maskable pair is scaled into the safe zone; only apple-touch flattens", () => {
    for (const icon of PWA_ICONS) {
      expect(icon.maskable ?? false).toBe(icon.file.startsWith("maskable-"))
      expect(icon.flatten ?? false).toBe(icon.file === "apple-touch-icon.png")
    }
  })
})
