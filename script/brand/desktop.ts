// Re-runnable display-brand sweep for the Rune desktop workspace. The locale catalogs
// (locales/{fill,official,intl,rune}/*.json) are the target this task sweeps: only JSON string
// VALUES are rebranded, keys and the sync.ts byte format are preserved, and the kept upstream
// integration names (OpenCode Go/Zen/Console/Free/Browser Proxy) survive. LOCALE_KEY_ALLOWANCES
// (shared with check.ts) protects the upstream identity phrases — the provider display name and
// the storage seed's official-app source — at span level, so a re-run never rebrands them. The
// dispatcher also recognizes .rs (rustLiteralBodies-style spans) and .js (transformBrandSource)
// so later sweep tasks can reuse it, but only JSON is exercised here.
//
// Run from the repository root: `bun script/brand/desktop.ts` (dry-run, prints counts) or
// `bun script/brand/desktop.ts --write` (applies). Idempotent: a second --write changes nothing.
// After an upstream merge re-run sync.ts, run this again to re-brand the freshly copied catalogs.
import { Glob } from "bun"
import { basename } from "node:path"
import {
  FUNCTIONAL_LITERALS,
  LEAK_PATTERN,
  literalBodies,
  localeAllowanceSpans,
  rustFileAllowed,
  transformBrandSource,
  transformBrandText,
} from "./shared"

// Site links in display text move to the fork domain; upstream SERVICE urls (console/go/oauth,
// api hosts) and local/LAN example urls are left alone. These two rules cover exactly the site
// links the catalogs carry today (the About website display and the docs troubleshooting link,
// matching the rebrand already done in packages/client/src/service-contender.ts). A future
// service url a sync introduces matches neither rule and stays upstream.
const SITE_LINKS: ReadonlyArray<{ readonly from: string; readonly to: string }> = [
  { from: "www.opencode.ai", to: "www.myopenbuild.com" },
  { from: "opencode.ai/docs/", to: "myopenbuild.com/docs/" },
]

// A kept integration name written as a hyphenated compound (German "OpenCode-Go-Kontingent")
// would otherwise be split by the word-boundary replacement. Normalize the hyphen between the
// brand and the kept suffix to a space so the leak pattern's kept-name exclusion applies and the
// upstream product name stays intact; only the surrounding display text is rebranded.
const KEPT_COMPOUND = /OpenCode-(Go|Zen|Console|Free)\b/g

// Surgical rephrases for inflected kept-names the pattern cannot exclude (Finnish case suffixes
// on Go/Console, Croatian genitive Console) and the localized Faroese website display. Each entry
// fires only on its exact source value, so it is idempotent and safe to re-run after a sync.
// Recorded per-item in the task report; the rephrases keep the upstream name and add a generic
// head noun (palvelu/service) or drop the case suffix where the grammar allows.
const OVERRIDES: ReadonlyArray<{ readonly locale: string; readonly key: string; readonly from: string; readonly to: string }> = [
  { locale: "fi", key: "command.provider.connect.description", from: "Kirjaudu OpenCode Gohon, OpenCode Consoleen tai muuhun mallipalveluntarjoajaan", to: "Kirjaudu OpenCode Go- tai OpenCode Console -palveluun tai muuhun mallipalveluntarjoajaan" },
  { locale: "fi", key: "provider.connect.console.serviceKeyDescription", from: "Yhdistä OpenCode Consolen palvelutilin API-avaimella.", to: "Yhdistä OpenCode Console -palvelutilin API-avaimella." },
  { locale: "fi", key: "settings.extensions.console.replaced", from: "Korvaa OpenCode Consolen", to: "Korvaa OpenCode Console" },
  { locale: "fi", key: "usage.signedOut.title", from: "Et ole kirjautunut OpenCode Consoleen", to: "Et ole kirjautunut OpenCode Console -palveluun" },
  { locale: "hr", key: "provider.connect.console.serviceKeyDescription", from: "Povežite se API ključem servisnog računa iz OpenCode Consolea.", to: "Povežite se API ključem servisnog računa za OpenCode Console." },
  { locale: "fo", key: "settings.about.website", from: "www.opna koda.ai", to: "www.myopenbuild.com" },
]

// Inflected brand forms the word-boundary leak pattern cannot see (the suffix is fused to the
// name, so there is no boundary after "OpenCode"). Scoped per locale so a form is only rewritten
// where its morphology is known: Scandinavian genitive -s, Finnish case suffixes (the consonant
// stem takes the linking -i-), and Croatian/Bosnian genitive -a / locative -u. A locale without a
// rule keeps its inflected form rather than risk a wrong cross-language guess.
const INFLECTIONS: Readonly<Record<string, ReadonlyArray<{ readonly pattern: RegExp; readonly to: string }>>> = {
  da: [{ pattern: /\bOpenCodes\b/g, to: "myopenbuilds" }],
  no: [{ pattern: /\bOpenCodes\b/g, to: "myopenbuilds" }],
  sv: [{ pattern: /\bOpenCodes\b/g, to: "myopenbuilds" }],
  fi: [
    { pattern: /\bOpenCodessa\b/g, to: "myopenbuildissa" },
    { pattern: /\bOpenCodelle\b/g, to: "myopenbuildille" },
    { pattern: /\bOpenCodeen\b/g, to: "myopenbuildiin" },
    { pattern: /\bOpenCoden\b/g, to: "myopenbuildin" },
    { pattern: /\bOpenCodea\b/g, to: "myopenbuildia" },
  ],
  hr: [
    { pattern: /\bOpenCodea\b/g, to: "myopenbuilda" },
    { pattern: /\bOpenCodeu\b/g, to: "myopenbuildu" },
  ],
  bs: [
    { pattern: /\bOpenCodea\b/g, to: "myopenbuilda" },
    { pattern: /\bOpenCodeu\b/g, to: "myopenbuildu" },
  ],
}

/**
 * Rebrand one locale display value: site links, kept-name compound protection, the shared
 * display-token replacement, then the locale's inflection rules. Keys never pass through here.
 */
export function transformDisplayValue(value: string, locale?: string): string {
  let text = value
  for (const { from, to } of SITE_LINKS) text = text.replaceAll(from, to)
  text = text.replace(KEPT_COMPOUND, "OpenCode $1")
  text = transformBrandText(text)
  for (const { pattern, to } of (locale ? INFLECTIONS[locale] : undefined) ?? []) text = text.replace(pattern, to)
  return text
}

/** The surgical override for an exact (locale, key, source) triple, or undefined. */
function overrideFor(locale: string, key: string, value: string): string | undefined {
  return OVERRIDES.find((o) => o.locale === locale && o.key === key && o.from === value)?.to
}

/**
 * Transform one catalog value with its key-scoped allowances: literal spans registered in
 * LOCALE_KEY_ALLOWANCES stay verbatim (the upstream identity), only the gaps between them are
 * rebranded. Without an allowance span the value takes the override/transform path.
 */
function transformCatalogValue(file: string, key: string, value: string, locale: string): string {
  const spans = localeAllowanceSpans(file, key, value)
  if (spans.length === 0) return overrideFor(locale, key, value) ?? transformDisplayValue(value, locale)
  let out = ""
  let pos = 0
  for (const [start, end] of spans) {
    out += transformDisplayValue(value.slice(pos, start), locale) + value.slice(start, end)
    pos = end
  }
  return out + transformDisplayValue(value.slice(pos), locale)
}

/**
 * Sweep a flat locale catalog: transform string values only, keep every key (including rune.egg.*
 * the egg-removal task deletes) in its existing order, and re-serialize in the sync.ts format
 * (2-space indent, trailing newline). `file` scopes the key allowances and names the locale.
 * Returns the original text untouched when nothing changed.
 */
export function sweepJsonText(text: string, file: string): { text: string; changes: number } {
  const parsed = JSON.parse(text) as Record<string, unknown>
  const locale = basename(file).replace(/\.json$/i, "")
  let changes = 0
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(parsed)) {
    if (typeof value !== "string") {
      out[key] = value
      continue
    }
    const next = transformCatalogValue(file, key, value, locale)
    if (next !== value) changes++
    out[key] = next
  }
  if (changes === 0) return { text, changes }
  // Preserve the catalog's existing key order (sync.ts writes official sorted but intl in a fixed
  // order); only values change, so re-sorting would rewrite keys the task must leave untouched.
  return { text: JSON.stringify(out, null, 2) + "\n", changes }
}

/** A Rust string-literal body with its source span, mirroring shared.rustLiteralBodies. */
export function rustLiteralSpans(text: string): Array<{ body: string; start: number; end: number }> {
  const spans: Array<{ body: string; start: number; end: number }> = []
  let i = 0
  while (i < text.length) {
    const c = text[i]!
    if (c === "/" && text[i + 1] === "/") {
      const newline = text.indexOf("\n", i + 2)
      i = newline === -1 ? text.length : newline + 1
      continue
    }
    if (c === "/" && text[i + 1] === "*") {
      i = skipBlockComment(text, i)
      continue
    }
    if (c === "r" || c === "b") {
      const open = rawOpen(text, i)
      if (open) {
        const end = scanRaw(text, open.bodyStart, open.hashes)
        if (end === -1) {
          i = text.length
          continue
        }
        spans.push({ body: text.slice(open.bodyStart, end - open.hashes - 1), start: open.bodyStart, end: end - open.hashes - 1 })
        i = end
        continue
      }
    }
    if (c === '"' || (c === "b" && text[i + 1] === '"')) {
      const start = c === "b" ? i + 1 : i
      const end = scanQuoted(text, start)
      if (text[end - 1] === '"') spans.push({ body: text.slice(start + 1, end - 1), start: start + 1, end: end - 1 })
      i = end
      continue
    }
    i++
  }
  return spans
}

function skipBlockComment(text: string, start: number): number {
  let depth = 1
  let i = start + 2
  while (i < text.length && depth > 0) {
    if (text[i] === "/" && text[i + 1] === "*") {
      depth++
      i += 2
      continue
    }
    if (text[i] === "*" && text[i + 1] === "/") {
      depth--
      i += 2
      continue
    }
    i++
  }
  return i
}

function rawOpen(text: string, i: number): { bodyStart: number; hashes: number } | undefined {
  if (i > 0 && /[A-Za-z0-9_]/.test(text[i - 1]!)) return undefined
  let j = i
  if (text[j] === "b") j++
  if (text[j] !== "r") return undefined
  j++
  let hashes = 0
  while (text[j] === "#") {
    hashes++
    j++
  }
  if (text[j] !== '"') return undefined
  return { bodyStart: j + 1, hashes }
}

function scanRaw(text: string, bodyStart: number, hashes: number): number {
  let j = bodyStart
  while (j < text.length) {
    const quote = text.indexOf('"', j)
    if (quote === -1) return -1
    let end = quote + 1
    let seen = 0
    while (seen < hashes && text[end] === "#") {
      end++
      seen++
    }
    if (seen === hashes) return end
    j = quote + 1
  }
  return -1
}

function scanQuoted(text: string, start: number): number {
  for (let i = start + 1; i < text.length; i++) {
    if (text[i] === "\\") i++
    else if (text[i] === '"') return i + 1
    else if (text[i] === "\n") return i
  }
  return text.length
}

/** Rebrand Rust display literals in place, skipping comments, identifiers and file allowances. */
function sweepRust(text: string, path: string): { text: string; changes: number } {
  const spans = rustLiteralSpans(text)
  let changes = 0
  let out = text
  for (const { body, start, end } of [...spans].reverse()) {
    if (!LEAK_PATTERN.test(body) || rustFileAllowed(path, body)) continue
    const next = transformBrandText(body)
    if (next === body) continue
    out = out.slice(0, start) + next + out.slice(end)
    changes++
  }
  return { text: out, changes }
}

/** Count the display literals a JavaScript/TypeScript source would rebrand (audit-equivalent). */
function countJsChanges(text: string, path: string): number {
  return literalBodies(text).filter((body) => !FUNCTIONAL_LITERALS.has(body) && !rustFileAllowed(path, body) && transformBrandText(body) !== body).length
}

/** Route a file to its type-specific sweep. Only JSON is targeted by this task's default globs. */
export function sweepFile(path: string, text: string): { text: string; changes: number } {
  if (/\.json$/i.test(path)) return sweepJsonText(text, path)
  if (/\.(?:js|mjs|cjs|ts|tsx)$/i.test(path)) return { text: transformBrandSource(text), changes: countJsChanges(text, path) }
  if (/\.rs$/i.test(path)) return sweepRust(text, path)
  return { text, changes: 0 }
}

const DEFAULT_TARGETS = ["packages/desktop/crates/opencode-i18n/locales/{fill,official,intl,rune}/*.json"]

if (import.meta.main) {
  const args = process.argv.slice(2)
  const write = args.includes("--write")
  const targets = args.filter((arg) => arg !== "--write")
  const globs = targets.length > 0 ? targets : DEFAULT_TARGETS
  let total = 0
  let files = 0
  for (const glob of globs) {
    for (const file of await Array.fromAsync(new Glob(glob).scan({ dot: true }))) {
      const text = await Bun.file(file).text()
      const { text: next, changes } = sweepFile(file, text)
      if (changes === 0) continue
      total += changes
      files++
      console.log(`${file}: ${changes}`)
      if (write) await Bun.write(file, next)
    }
  }
  console.log(`brand desktop: ${total} display strings across ${files} files (${write ? "written" : "dry-run"})`)
}
