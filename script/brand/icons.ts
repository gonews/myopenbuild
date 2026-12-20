#!/usr/bin/env bun
/**
 * Regenerates the web icon assets from one transparent-background master PNG (>= 1024x1024).
 *
 *   bun script/brand/icons.ts --logo <master.png> --channel <dev|beta|prod>
 *
 * App public: writes the myopenbuild favicon SVG and regenerates the v3 favicon/apple-touch
 * icons, PWA web-app-manifest icons and social-share.png from the master. The favicon .ico
 * comes from the Tauri icon generator run in an isolated temp project.
 *
 * Desktop icon regeneration is deferred to the Rune phase: packages/desktop is now a Rust
 * workspace whose icons live at apps/desktop/assets/icon*.ico, not the retired Tauri
 * packages/desktop/icons/<channel>/ layout this script used to sync (channel folder, dock.png,
 * macOS icon.icon composer bundle). --channel is kept for that future desktop step; today it
 * is validated but selects no desktop folder.
 *
 * sharp is resolved through services/site (the only package that depends on it); the
 * script itself adds no workspace dependency.
 */
import { cp, mkdtemp, writeFile } from "fs/promises"
import { tmpdir } from "os"
import { join } from "path"
import { createRequire } from "module"

// Isometric cube wireframe with a glowing cursor block at the front vertex, matching the
// desktop master. Full-bleed dark square: browsers clip favicons themselves.
const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512" fill="none">
<rect width="512" height="512" fill="#0e0e11"/>
<defs>
<linearGradient id="g" x1="109" y1="341" x2="403" y2="171" gradientUnits="userSpaceOnUse">
<stop stop-color="#22d3ee"/>
<stop offset="1" stop-color="#8b5cf6"/>
</linearGradient>
</defs>
<g stroke="url(#g)" stroke-width="22" stroke-linejoin="round" stroke-linecap="round">
<path d="M256 86 403 171 403 341 256 426 109 341 109 171 256 86Z"/>
<path d="M256 256 109 171M256 256 403 171M256 256 256 426"/>
<path d="M256 86 256 256" opacity="0.35"/>
</g>
<path d="M256 224 300 249 256 274 212 249Z" fill="#a5f3fc"/>
<path d="M212 249 212 279 256 304 256 274Z" fill="#67e8f9"/>
<path d="M300 249 300 279 256 304 256 274Z" fill="#22d3ee"/>
</svg>
`

const root = join(import.meta.dirname, "../..")
const sharp = createRequire(join(root, "services/site/package.json"))("sharp") as typeof import("sharp")

const argv = process.argv.slice(2)
const flag = (name: string) => argv[argv.indexOf(name) + 1]
const logo = flag("--logo")
const channel = flag("--channel")
if (!logo || !channel || !["dev", "beta", "prod"].includes(channel)) {
  console.error("usage: bun script/brand/icons.ts --logo <master.png> --channel <dev|beta|prod>")
  process.exit(1)
}

const faviconDir = join(root, "packages/ui/src/assets/favicon")

// 1. Tauri base set in an isolated temp project (bunx must not touch the workspace lockfile);
// only its icon.ico is consumed today, for the favicon.
const tmp = await mkdtemp(join(tmpdir(), "mb-icons-"))
await writeFile(join(tmp, "package.json"), JSON.stringify({ name: "mb-icons-tmp", private: true }))
const tauriOut = join(tmp, "icons")
const tauri = Bun.spawnSync(["bunx", "@tauri-apps/cli@latest", "icon", logo, "-o", tauriOut], {
  cwd: tmp,
  stdout: "inherit",
  stderr: "inherit",
})
if (tauri.exitCode !== 0) {
  console.error(`tauri icon failed with exit code ${tauri.exitCode}`)
  process.exit(1)
}

// 2. App public assets in packages/ui/src/assets (the surviving web surface).
await writeFile(join(faviconDir, "favicon-v3.svg"), FAVICON_SVG)
await cp(join(tauriOut, "icon.ico"), join(faviconDir, "favicon-v3.ico"), { overwrite: true })
await sharp(logo).resize(96, 96).png().toFile(join(faviconDir, "favicon-96x96-v3.png"))
await sharp(logo).resize(180, 180).png().toFile(join(faviconDir, "apple-touch-icon-v3.png"))
// PWA manifest icons (also referenced as the OAuth registration logo_uri on the site)
await sharp(logo).resize(192, 192).png().toFile(join(faviconDir, "web-app-manifest-192x192.png"))
await sharp(logo).resize(512, 512).png().toFile(join(faviconDir, "web-app-manifest-512x512.png"))
await sharp({ create: { width: 1280, height: 721, channels: 3, background: "#0a0a0c" } })
  .composite([{ input: await sharp(logo).resize(512, 512).png().toBuffer(), gravity: "center" }])
  .png()
  .toFile(join(root, "packages/ui/src/assets/images/social-share.png"))

console.log(`web icons regenerated for ${channel} (desktop icon sync deferred to the Rune phase)`)
