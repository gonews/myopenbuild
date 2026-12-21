import { Glob } from "bun"
import { readFileSync } from "node:fs"
import { argv, exit } from "process"
import { fileURLToPath } from "node:url"
import {
  FUNCTIONAL_LITERALS,
  LEAK_PATTERN,
  LOCALE_CATALOG,
  RUST_BINARY_ALLOWANCES,
  RUST_SOURCE,
  binaryBrandLeaks,
  literalBodies,
  localeValueLeaks,
  rustFileAllowed,
  rustLiteralBodies,
} from "./shared"

// Generated-constant sync gate: the committed Rust identity table (crates/brand) must match
// packages/brand before any artifact audit runs, so a stale generated file can never pass.
const root = fileURLToPath(new URL("../..", import.meta.url))
const gate = Bun.spawnSync(["bun", "script/brand/rust.ts", "--check"], { cwd: root })
if (gate.exitCode !== 0) {
  console.error(`brand check failed: rust constant table drifted\n${gate.stdout.toString()}${gate.stderr.toString()}`)
  exit(1)
}

// Run from the repository root (`bun script/brand/check.ts`) or pass explicit glob targets.
// `--require-targets` (put it before any explicit globs) fails the check when nothing was
// scanned — use it in release pipelines so a silently failed build can't pass vacuously.
// The CLI compiles straight to binaries (no text chunks ship), so `dist/*/bin/*` is audited as
// raw text: the binary's strings are ASCII, so LEAK_PATTERN applies to raw bytes and the
// registered functional/upstream contexts (binaryBrandLeaks) are exempted — a bare
// "OpenCode" that matches none of them fails the audit. A target with no built files yet
// matches nothing, so a partial build never fails the check. HTML and the web manifest are
// markup (everything visible is display), so they are scanned as raw text; plugin TOML and
// non-catalog JSON are data and scan raw too. Locale catalogs parse and scan value by value
// with key context: LOCALE_KEY_ALLOWANCES exempts the upstream identity phrases (the provider
// display name, the storage seed's official-app source) at phrase-span level, never whole values.
// Rust sources scan string literals only (rustLiteralBodies): identifiers and comments stay
// out of the audit, and RUST_SOURCE rejects any target/ build tree a glob might sweep in.
const args = argv.slice(2)
const requireTargets = args.includes("--require-targets")
const targets =
  args.filter((arg) => arg !== "--require-targets").length > 0
    ? args.filter((arg) => arg !== "--require-targets")
    : [
        "packages/cli/dist/**/*.js",
        "packages/cli/dist/*/bin/*",
        "packages/desktop/{apps,crates,features}/**/*.rs",
        "packages/desktop/crates/opencode-i18n/locales/**/*.json",
        "packages/desktop/plugins/**/*.js",
        "packages/desktop/plugins/**/*.toml",
        "packages/desktop/apps/web/index.html",
        "packages/desktop/apps/web/pwa/manifest.webmanifest",
      ]

// Markup, data, and script files are read as UTF-8 text; anything else (the compiled
// binaries) is read as raw bytes decoded one byte per character, preserving offsets for
// reporting.
const TEXT_FILE = /\.(?:js|mjs|cjs|rs|json|toml|html|webmanifest)$/i

const leaks: string[] = []
let scanned = 0
for (const target of targets) {
  for (const file of await Array.fromAsync(new Glob(target).scan({ dot: true }))) {
    try {
      if (TEXT_FILE.test(file)) {
        if (/\.rs$/.test(file) && !RUST_SOURCE.test(file)) continue
        const text = await Bun.file(file).text()
        scanned++
        if (/\.rs$/.test(file)) {
          for (const body of rustLiteralBodies(text)) {
            if (!LEAK_PATTERN.test(body) || rustFileAllowed(file, body)) continue
            leaks.push(`${file}: ${JSON.stringify(body.slice(0, 80))}`)
          }
        } else if (/\.(?:js|mjs|cjs)$/.test(file)) {
          for (const body of literalBodies(text)) {
            if (FUNCTIONAL_LITERALS.has(body) || !LEAK_PATTERN.test(body) || rustFileAllowed(file, body)) continue
            leaks.push(`${file}: ${JSON.stringify(body.slice(0, 80))}`)
          }
        } else if (LOCALE_CATALOG.test(file)) {
          for (const [key, value] of Object.entries(JSON.parse(text) as Record<string, unknown>)) {
            if (typeof value !== "string" || !localeValueLeaks(file, key, value)) continue
            leaks.push(`${file}: ${key}: ${JSON.stringify(value.slice(0, 80))}`)
          }
        } else if (LEAK_PATTERN.test(text)) {
          leaks.push(file)
        }
      } else {
        scanned++
        for (const context of binaryBrandLeaks(readFileSync(file).toString("latin1"), RUST_BINARY_ALLOWANCES)) {
          leaks.push(`${file}: ${context}`)
        }
      }
    } catch {
      // Unreadable files are skipped: the glob should target built artifacts.
    }
  }
}

if (leaks.length > 0) {
  console.error(`brand check failed, bare "OpenCode" remains in:\n${leaks.join("\n")}`)
  exit(1)
}
if (requireTargets && scanned === 0) {
  console.error("brand check failed: no targets were scanned (--require-targets)")
  exit(1)
}
console.log(`brand check passed (${scanned} files scanned)`)
