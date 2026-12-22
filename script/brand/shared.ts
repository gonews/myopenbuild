/**
 * myopenbuild brand replacement: only display-name tokens inside string literals, never
 * identifiers, URLs, or the kept upstream integration names (OpenCode Go/Zen/Console/Free).
 *
 * Two functional values are exempted so behavior never changes:
 * - `Anomaly.OpenCode` (CLI updater.ts) is the winget package id.
 * - `OpenCode Browser Proxy` is a proxy auth realm whose value is set by packages/plugin-browser,
 *   which stays outside the transform scope; rebranding only the comparison side would break
 *   the match.
 */
// A bare "OpenCode" outside string values is a brand leak: the product display name, kept
// upstream integration names (OpenCode Go/Zen/Console/Free and the Browser Proxy realm), and
// the winget id prefix excluded. Exported so check.ts, the binary audit, and the functional
// value registry share one definition.
export const LEAK_PATTERN = /\b(?<!Anomaly\.)OpenCode\b(?!\s+(?:Go|Zen|Console|Free|Browser Proxy)\b)/

const REPLACEMENTS: ReadonlyArray<{ readonly pattern: RegExp; readonly to: string }> = [
  { pattern: new RegExp(LEAK_PATTERN.source, "g"), to: "myopenbuild" },
]

// Registered functional values that are not display text: protocol tokens and wire values
// owned by packages outside the transform scope. check.ts exempts exact literal-body matches;
// the raw-text forms below (BINARY_ALLOWANCES) cover them inside compiled binaries.
export const FUNCTIONAL_LITERALS: ReadonlySet<string> = new Set([
  "Anomaly.OpenCode", // winget package id
  "OpenCode Browser Proxy", // proxy auth realm set by out-of-scope plugin-browser
  "X-OpenCode-Capabilities", // client protocol header
  "X-OpenCode-Directory", // server Vary response header name
  "OpenCode.make", // client Effect module tag
  "OpenCode.create", // sdk Effect module tag
  "@opencode/sdk/OpenCode", // sdk module path
])

// Registered functional and upstream contexts allowed to carry a bare OpenCode inside
// compiled CLI binaries. Raw binary text cannot separate identifiers, comments, and minified
// values, so each entry is anchored to the exact context it registers and must cover the
// whole leak span (binaryBrandLeaks checks coverage, not just proximity): anything else that
// matches LEAK_PATTERN fails the audit. The identifier entries cover the client SDK's
// `OpenCode` module export — the alias, the export/destructure key, the export-name table,
// and the JSC error template its minified destructuring can throw; the remaining entries are
// core's functional wire values and the opencode.ai Console/Web Search provider strings,
// which stay upstream like the provider file they come from.
export const BINARY_ALLOWANCES: ReadonlyArray<RegExp> = [
  // functional
  /X-OpenCode-Capabilities/g, // client protocol header
  /X-OpenCode-Directory/g, // server Vary response header name (middleware/etag.ts)
  /OpenCode\.make/g, // client Effect module tag
  /OpenCode\.create/g, // sdk Effect module tag
  /X-BILLING-INVOKE-ORIGIN":\s*"OpenCode"/g, // attribution origin header value
  /"dynamic_agent_client",[\w$]+="OpenCode"/g, // chatgpt agent_name_hint value
  /OpenCode mobile notifications v2/g, // push watcher crypto context
  /OpenCode-User\/1\.0/g, // webfetch user agent
  /ClientError[\s\S]{0,16}OpenCode[\s\S]{0,16}isConflictError/g, // export-name table
  /as OpenCode[,}]/g, // export alias: `toH as OpenCode`
  /\{OpenCode:/g, // identifier key: `{OpenCode:p}` / `{OpenCode:()=>toH}`
  /Cannot destructure property 'OpenCode'/g, // JSC destructure error template
  // upstream opencode.ai Console/Web Search provider (core provider/opencode.ts)
  /label:\s*"OpenCode account"/g,
  /name:\s*"OpenCode Web Search"/g,
  /\.name\s*=\s*"OpenCode"/g, // integration.name = "OpenCode"
  /name:\s*"OpenCode",\s*baseURL:\s*"https:\/\/opencode\.ai/g, // inference provider entry
  /failed to load OpenCode provider config/g,
  /Invalid OpenCode server URL: /g,
  /OpenCode organization not found: /g,
  /OpenCode web search request timed out/g,
  /OpenCode web search returned provider /g,
  /OpenCode Web Search requires payment \(HTTP 402\)/g, // upstream web search service 402 message
  // the same two display values stored in the binary's string constant pool, delimited by
  // non-printable metadata bytes (the minified-code forms are the entries above)
  /[^ -~]OpenCode account[^ -~]/g,
  /[^ -~]OpenCode Web Search[^ -~]/g,
  // the pool entry after the label can start with a printable length byte: entries are
  // [u32 length | 0x80000000][u32 hash][bytes], so a following 32–126 byte string puts its
  // length's low byte in [ -~] right after the label (observed in the linux-musl binaries:
  // `OpenCode account` + 0x38 0x00 0x00 0x80). The trailing \x00\x00\x80 is the rest of that
  // length field with the pool flag bit, so extended words like "OpenCode accounts" still fail.
  /[^ -~]OpenCode account[ -~]\x00\x00\x80/g,
  // the provider display name's pool entry sits directly before the provider id entry:
  // "OpenCode" then the next entry's u32 length field (value 8, the length of "opencode"), hash, and the id "opencode"
  // (observed in the windows-x64 binary; the minified-code forms are the entries above).
  // Pool ordering is platform-specific: if this leak re-surfaces on another platform, re-derive
  // the allowance from that binary's bytes; do not widen this entry to paper over it.
  /OpenCode\x08\x00\x00\x80[\s\S]{4}opencode/g,
]

// File-level exact exemptions for the desktop audit: upstream coexistence names that must
// keep reading official artifacts (the Electron install, the official browser/office engines,
// the official Desktop sidecar fallback) plus functional wire values. An entry exempts only
// the exact literal body in a file its regex matches — never other display strings in that
// file. Entries that match no real literal today are harmless; the sweep tasks converge them.
export const RUST_FILE_ALLOWANCES: ReadonlyArray<{ file: RegExp; literal: string }> = [
  // Upstream coexistence reads: browser-pane imports the official profile's keychain item;
  // browser-engine keeps the official CEF keychain service name; the engine installers stage
  // the official bundle names; the sidecar keeps the official Desktop app/install directory names.
  { file: /browser-pane[\\/]src[\\/]/, literal: "OpenCode Safe Storage" }, // official Electron/CEF keychain item
  { file: /browser-engine[\\/]src[\\/]/, literal: "OpenCode Browser Safe Storage" }, // official CEF keychain service
  { file: /(browser-pane|office)[\\/]src[\\/]/, literal: "OpenCode Browser Engine.app" }, // official engine bundle name
  { file: /(browser-pane|office)[\\/]src[\\/]/, literal: "OpenCode Office Engine.app" }, // official engine bundle name
  // Verified against find_official_app_cli in sidecar/cli.rs: the official Desktop bundle names
  // (macOS), Programs install directories (Windows), and /opt install directories (Linux).
  { file: /sidecar[\\/]cli\.rs$/, literal: "OpenCode.app" }, // official macOS app bundle
  { file: /sidecar[\\/]cli\.rs$/, literal: "OpenCode Beta.app" }, // official macOS app bundle
  { file: /sidecar[\\/]cli\.rs$/, literal: "OpenCode Dev.app" }, // official macOS app bundle
  { file: /sidecar[\\/]cli\.rs$/, literal: "OpenCode" }, // official Windows Programs install directory
  { file: /sidecar[\\/]cli\.rs$/, literal: "OpenCode Beta" }, // official Windows Programs install directory
  { file: /sidecar[\\/]cli\.rs$/, literal: "OpenCode Dev" }, // official Windows Programs install directory
  { file: /sidecar[\\/]cli\.rs$/, literal: "/opt/OpenCode" }, // official Linux install directory
  { file: /sidecar[\\/]cli\.rs$/, literal: "/opt/OpenCode Beta" }, // official Linux install directory
  { file: /sidecar[\\/]cli\.rs$/, literal: "/opt/OpenCode Dev" }, // official Linux install directory
  { file: /net-trust[\\/]src[\\/]sidecar[\\/]mod\.rs$/, literal: "OpenCode" }, // SIDECAR_USER_AGENT upstream compatibility
  { file: /browser[\\/]github_pr\.rs$/, literal: "OpenCode" }, // same upstream user agent
  // Upstream integration display name (registry functional allowlist): provider id "opencode" is the
  // upstream opencode.ai Console/Zen service. FEATURED's "OpenCode" fallback never renders \u2014 both
  // branches of featured_providers() resolve opencode via t!("provider.connect.opencode.name").
  { file: /connect[\\/]src[\\/]unpaid\.rs$/, literal: "OpenCode" },
  { file: /client[\\/]http\.rs$/, literal: "X-OpenCode-Capabilities" }, // client protocol header
  { file: /kit[\\/]src[\\/]client\.rs$/, literal: "X-OpenCode-Capabilities" }, // client protocol header
  // MCP app host page: exempt the whole HOST_HTML body \u2014 its only OpenCode tokens are the functional
  // X-OpenCode-Mcp-App request header, and a sub-phrase entry cannot exempt a mixed literal.
  { file: /mcp-apps[\\/]src[\\/]server\.rs$/, literal: `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
html,body,iframe{margin:0;padding:0;width:100%;height:100%;border:0;overflow:hidden;display:block;background:transparent;}
</style>
</head>
<body>
<iframe id="f" sandbox="allow-scripts allow-forms" referrerpolicy="no-referrer" allow="camera 'none'; microphone 'none'; geolocation 'none'; display-capture 'none'; clipboard-read 'none'; clipboard-write 'none'; usb 'none'; serial 'none'; hid 'none'; bluetooth 'none'"></iframe>
<script>
(() => {
  const f = document.getElementById("f");
  const tz = () => {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; }
    catch { return "UTC"; }
  };
  const send = (message) => {
    if (!message || typeof message !== "object") return;
    fetch("./msg", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-OpenCode-Mcp-App": "1" },
      body: JSON.stringify({ message, timeZone: tz() }),
    }).catch(() => {});
  };
  window.addEventListener("message", (event) => {
    if (!f || event.source !== f.contentWindow) return;
    send(event.data);
  });
  const applyBg = (theme, color) => {
    document.documentElement.style.colorScheme = theme === "dark" ? "dark" : "light";
    if (color) {
      document.documentElement.style.background = color;
      document.body.style.background = color;
    }
  };
  const es = new EventSource("./events");
  es.onmessage = (event) => {
    let pkt;
    try { pkt = JSON.parse(event.data); } catch { return; }
    if (pkt.kind === "bg") {
      applyBg(pkt.theme, pkt.color);
      return;
    }
    if (pkt.kind === "rpc" && f && f.contentWindow) {
      f.contentWindow.postMessage(pkt.data, "*");
    }
  };
  fetch("./doc", { headers: { "X-OpenCode-Mcp-App": "1" } })
    .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
    .then((html) => { f.srcdoc = html; })
    .catch(() => {});
})();
</script>
</body>
</html>
` }, // MCP app host page (functional X-OpenCode-Mcp-App header)
  // Upstream coexistence: browser-pane imports the official Electron OpenCode app's cookies \u2014 macOS
  // keychain service/account pairs, Linux Secret Service attributes, and the official install paths.
  { file: /cookies[\\/]electron\.rs$/, literal: "OpenCode Key" }, // official Electron keychain account
  { file: /cookies[\\/]electron\.rs$/, literal: "OpenCode" }, // official Electron keychain account
  { file: /cookies[\\/]electron\.rs$/, literal: "OpenCode Beta Safe Storage" }, // official Electron keychain service
  { file: /cookies[\\/]electron\.rs$/, literal: "OpenCode Beta Key" }, // official Electron keychain account
  { file: /cookies[\\/]electron\.rs$/, literal: "OpenCode Beta" }, // official Electron keychain account
  { file: /cookies[\\/]electron\.rs$/, literal: "OpenCode Dev Safe Storage" }, // official Electron keychain service
  { file: /cookies[\\/]electron\.rs$/, literal: "OpenCode Dev Key" }, // official Electron keychain account
  { file: /cookies[\\/]electron\.rs$/, literal: "OpenCode Dev" }, // official Electron keychain account
  { file: /cookies[\\/]icons\.rs$/, literal: "OpenCode" }, // official Electron app bundle/install name
  { file: /cookies[\\/]icons\.rs$/, literal: "OpenCode.exe" }, // official Electron Windows executable
  { file: /cookies[\\/]icons\.rs$/, literal: "OpenCode Beta" }, // official Electron app bundle/install name
  { file: /cookies[\\/]icons\.rs$/, literal: "OpenCode Beta.exe" }, // official Electron Windows executable
  { file: /cookies[\\/]icons\.rs$/, literal: "OpenCode Dev" }, // official Electron app bundle/install name
  { file: /cookies[\\/]icons\.rs$/, literal: "OpenCode Dev.exe" }, // official Electron Windows executable
  { file: /cookies[\\/]sources\.rs$/, literal: "OpenCode" }, // official Electron browser source display name
  { file: /cookies[\\/]sources\.rs$/, literal: "OpenCode Beta" }, // official Electron browser source display name
  { file: /cookies[\\/]sources\.rs$/, literal: "OpenCode Dev" }, // official Electron browser source display name
  // Official engine install bundle names (bare Windows/Linux folder name; the .app variants are above).
  { file: /browser-pane[\\/]src[\\/]installer\.rs$/, literal: "OpenCode Browser Engine" }, // official engine bundle name
  { file: /office[\\/]src[\\/]engine[\\/]installer\.rs$/, literal: "OpenCode Office Engine" }, // official engine bundle name
  { file: /browser-engine[\\/]src[\\/]cef_runtime\.rs$/, literal: "OpenCode Browser" }, // official CEF keychain account
  // Upstream provider/integration display names (provider id "opencode" = opencode.ai Console/Zen):
  // connect scenes, model-picker stories, and the composer/free-limit provider seeds all name it.
  { file: /dialogs[\\/]connect[\\/]scenes\.rs$/, literal: "Sign in with OpenCode" }, // upstream provider sign-in scene
  { file: /dialogs[\\/]connect[\\/]scenes\.rs$/, literal: "OpenCode" }, // upstream integration display name
  { file: /dialogs[\\/]connect[\\/]scenes\.rs$/, literal: "Personal / OpenCode" }, // upstream provider display name
  { file: /model_picker[\\/]story\.rs$/, literal: "Anomaly / OpenCode" }, // upstream provider display name
  { file: /model_picker[\\/]story\.rs$/, literal: "NVIDIA / OpenCode" }, // upstream provider display name
  { file: /model_picker[\\/]story\.rs$/, literal: "OpenCode" }, // upstream provider display name
  { file: /model_picker[\\/]preset_story\.rs$/, literal: "Anomaly / OpenCode API" }, // upstream provider display name
  { file: /dialogs[\\/]settings[\\/]stories\.rs$/, literal: "OpenCode" }, // upstream integration display name
  { file: /shell[\\/]view[\\/]composer\.rs$/, literal: "OpenCode" }, // upstream provider seed display name
  { file: /session[\\/]composer[\\/]free_limit\.rs$/, literal: "OpenCode" }, // upstream provider group display name
]

// Registered contexts allowed to carry a bare OpenCode inside compiled desktop binaries
// (exe/dll), re-derived from the release-thin myopenbuild-desktop.dll bytes at the Phase 2
// exit audit (T13). binaryBrandLeaks applies them with the same whole-span coverage check as
// BINARY_ALLOWANCES. String-pool entries run into the next entry's bytes without a separator,
// so a kept name's LEAK_PATTERN lookahead loses its word boundary and each entry anchors the
// observed successor bytes; if a leak re-surfaces with different neighbors, re-derive from the
// new bytes rather than widening an entry.
export const RUST_BINARY_ALLOWANCES: ReadonlyArray<RegExp> = [
  // Official engine bundle names (RUST_FILE_ALLOWANCES registers the same literals for the
  // browser-pane/office installers); each anchors the pool successor observed in the dll.
  /OpenCode Browser EngineLOCALAPPDATA/g, // pool: engine name + LOCALAPPDATA env name (installer.rs)
  /OpenCode Browser Enginecrates\\browser-pane\\src\\frame\.rs/g, // pool: engine name + panic location
  /OpenCode Browser Engineopencode-browser-engine\.dll/g, // pool: engine name + engine dll name
  /OpenCode Browser Enginelibcef\.dll/g, // pool: engine name + the CEF dll list
  /OpenCode Office Engine\x00\x00/g, // office installer pool entry, NUL-terminated
  // Official Electron install names (cookies/icons.rs), pool-adjacent: only the first name's
  // OpenCode has a leading word boundary, so the run leaks once.
  /OpenCode BetaOpenCode Beta\.exe/g,
  // Kept upstream integration names (Go/Console/Free) and the Browser Proxy realm whose pool
  // run defeats LEAK_PATTERN's kept-name lookahead (no boundary before the next entry).
  /OpenCode GoOpenCode Go PlusOpenCode Go Teams/g, // go_limit pool run (two dll sections)
  /OpenCode Browser Proxyfeatures\\browser\\src\\rpc\\tunnel\.rs/g, // proxy realm + panic location
  /OpenCode ConsoleSwitches temporarily/g, // "Replaces OpenCode Console" locale + next pool entry
  /OpenCode FreeOpenCodeYour myopenbuild credentials/g, // connect scenes: kept Free tier + upstream provider name
  // Functional MCP app host request header (RUST_FILE_ALLOWANCES exempts the whole HOST_HTML
  // body in source; the binary carries the page verbatim).
  /"X-OpenCode-Mcp-App": "1"/g,
  // Official-app storage seed messages (rune.storage.seed*, LOCALE_KEY_ALLOWANCES-registered):
  // the embedded English catalog names the official OpenCode Desktop data directory.
  /Your OpenCode Desktop data was not modified\./g, // seedDroppedDrafts.description + descriptionFinal tail
  /Your OpenCode Desktop data was not modified and is still in \{\{path\}\}/g, // descriptionPath
  /drafts? could not be brought over from OpenCode Desktop/g, // titleMany/titleOne
  /Could not import settings and tabs from OpenCode Desktop after multiple attempts/g, // descriptionFinal head
  /Could not import settings and tabs from OpenCode Desktop \(\{\{why\}\}\)/g, // descriptionRetry head
  /Close OpenCode Desktop and relaunch to try again/g, // descriptionRetry tail
  /Could not import from OpenCode Desktop/g, // seedFailed.title
  // Upstream design-language identity inside the pinned rune-theme-opencode git dependency
  // (themes/opencode/assets/theme.json); the fork's own theme.json/themes.json ship "myopenbuild".
  /"name": "OpenCode",\n "blend": \{\n  "mode": "srgb",\n  "over": "v2-background-bg-base"/g,
  // Upstream design-language citations in builtin plugin comments (plugins/context/*.js):
  // comments are not display strings (the source audit scans literal bodies only), and raw
  // binary text cannot separate them, so each entry anchors the exact comment text.
  /\/\/ OpenCode v2 \(`oc-2`\) theme palette resolver/g,
  /Restrained Swiss \/ OpenCode v2 tinting/g,
  /Harmonious, quiet OpenCode v2 tokens/g,
  /Unified Context tab in OpenCode v2 \/ Anomaly design language/g,
]

/** Whether a file-level allowance exempts exactly this literal body in this file. */
export function rustFileAllowed(file: string, body: string): boolean {
  return RUST_FILE_ALLOWANCES.some((allowance) => allowance.file.test(file) && allowance.literal === body)
}

// Key-level exemptions for the locale catalogs: upstream identity values that must keep naming
// the upstream product (the registry's functional allowlist, expressed as exemptions exactly
// like RUST_FILE_ALLOWANCES). An entry exempts only the spans of its literal phrase inside
// values of keys its key regex matches, in files its file regex matches — other OpenCode
// tokens in the same value, other keys, and other files still leak. check.ts skips exempt
// leak spans; desktop.ts keeps the exempt spans verbatim so a re-run never rebrands them.
export const LOCALE_KEY_ALLOWANCES: ReadonlyArray<{ file: RegExp; key: RegExp; literal: string }> = [
  // Upstream integration display name (registry functional allowlist; Phase 1 keeps the TS
  // core integration.name and the ai provider name "OpenCode"): provider id "opencode" is the
  // upstream opencode.ai Console/Zen service, so its connect row must keep reading "OpenCode".
  { file: /locales[\\/](official|fill|rune|intl)[\\/].*\.json$/, key: /^provider\.connect\.opencode\.name$/, literal: "OpenCode" },
  // Coexistence import source: the storage seed reads only the upstream official OpenCode
  // Desktop data directory (dirs::official()), so its messages must keep naming that app.
  // The seed keys ship in the fill and rune layers (fill carries most of the translations).
  { file: /locales[\\/](fill|rune)[\\/].*\.json$/, key: /^rune\.storage\.seed/, literal: "OpenCode Desktop" },
  // German hyphenates the same official app name ("OpenCode-Desktop-Daten", fill/de); the
  // compound is the identical upstream identity, not a fork display token.
  { file: /locales[\\/](fill|rune)[\\/].*\.json$/, key: /^rune\.storage\.seed/, literal: "OpenCode-Desktop" },
  // The retry instruction names the official app as the relaunch target ("Close OpenCode
  // Desktop and relaunch OpenCode", seven fill locales); the bare token is the same identity.
  { file: /locales[\\/](fill|rune)[\\/].*\.json$/, key: /^rune\.storage\.seedFailed\.descriptionRetry$/, literal: "OpenCode" },
]

// The locale catalog files: flat key→display-value JSON under opencode-i18n/locales/<layer>/.
// check.ts parses these and scans values with key context; other JSON (the locale list,
// web manifests, theme files) keeps the raw-text scan.
export const LOCALE_CATALOG = /locales[\\/](official|fill|rune|intl)[\\/][^\\/]+\.json$/

/**
 * Merged spans of allowance-literal occurrences in a locale value for this file/key. Both
 * audit (check.ts) and sweep (desktop.ts) share this one definition of what is protected.
 */
export function localeAllowanceSpans(file: string, key: string, value: string): Array<[number, number]> {
  const spans: Array<[number, number]> = []
  for (const allowance of LOCALE_KEY_ALLOWANCES) {
    if (!allowance.file.test(file) || !allowance.key.test(key)) continue
    let at = value.indexOf(allowance.literal)
    while (at !== -1) {
      spans.push([at, at + allowance.literal.length])
      at = value.indexOf(allowance.literal, at + allowance.literal.length)
    }
  }
  const merged: Array<[number, number]> = []
  for (const [start, end] of spans.sort((a, b) => a[0] - b[0])) {
    const last = merged[merged.length - 1]
    if (last && start <= last[1]) last[1] = Math.max(last[1], end)
    else merged.push([start, end])
  }
  return merged
}

/** Whether a locale value still has a leak outside its key-scoped allowance spans. */
export function localeValueLeaks(file: string, key: string, value: string): boolean {
  const spans = localeAllowanceSpans(file, key, value)
  const leak = new RegExp(LEAK_PATTERN.source, "g")
  let match: RegExpExecArray | null
  while ((match = leak.exec(value)) !== null) {
    const start = match.index
    const end = start + match[0].length
    if (!spans.some(([a, b]) => a <= start && end <= b)) return true
  }
  return false
}

// Vite appends `?query` to module ids in dev; Bun hands the plain path to onLoad.
const SUFFIX = "(?:[?#].*)?"

// Translated UI data is keyed by directory: `i18n/` modules inside the scoped packages.
// `packages/data/app/src/i18n` is an intentional member — the data app ships translated docs
// routes even though the rest of its tree stays out of scope — so `data` joins the FORK_SOURCE
// package set here. The guard means a future `i18n/` directory under an out-of-scope tree
// (core, server, client, sdk, or the site under services/) can never silently enter scope.
// Every module inside an i18n/ directory matches the directory rule, not just catalogs; a
// file merely NAMED desktop-native.ts(x) outside an i18n/ directory matches nothing.
const I18N_FILE = new RegExp(
  `[\\\\/]packages[\\\\/](?:ui|protocol|schema|cli|tui|data)[\\\\/](?:.*[\\\\/])?i18n[\\\\/]`,
  "i",
)

// Workspace trees whose display strings ship in built artifacts: the surviving TS packages
// of v2.6.5. The Electron-era `app`/`gui-plugins`/`session-ui` trees are gone. `desktop` is
// now a Rust workspace: check.ts audits its display strings (RUST_SOURCE below) and they are
// rebranded surgically in the Rust sources, so the bundler transform does not scope it here.
// Every package here was surveyed for functional OpenCode literals; only the winget id above
// was found. Deliberately NOT scoped: `core` (never, per the fork's rule), `client`/`sdk`
// (protocol tokens: X-OpenCode-Capabilities, OpenCode.make/create, @opencode/sdk/OpenCode),
// and `plugin-browser` (server-side; also owns the Browser Proxy realm). JSON is included for
// the ui theme files (oc-2.json's display `name`); vite serves JSON modules as JS.
const FORK_SOURCE = new RegExp(
  `[\\\\/]packages[\\\\/](?:ui|protocol|schema|cli|tui)[\\\\/]src[\\\\/].*\\.(?:tsx?|json)${SUFFIX}$`,
  "i",
)

// The Rune desktop workspace trees whose Rust sources check.ts audits: apps/, crates/, and
// features/. The workspace target/ tree sits outside them, and the lookahead also rejects any
// nested target/ build directory a glob might sweep in. The leading boundary accepts both
// absolute paths and the cwd-relative paths Glob.scan hands back. This is an audit scope, not
// a transform scope: brandFiles stays TS-only because desktop display strings are rebranded
// surgically in the Rust sources, never by the bundler plugin.
export const RUST_SOURCE = new RegExp(
  `(?:^|[\\\\/])packages[\\\\/]desktop[\\\\/](?:apps|crates|features)[\\\\/](?!target[\\\\/]).*\\.rs$`,
  "i",
)

// The repository-root `install` script is deliberately upstream (its opencode.ai endpoints and
// app ids stay untouched), but a build that embeds it through a `?raw` import ships its display
// tokens inside a single string literal: Vite's core asset plugin turns that import into a
// string before user normal-phase plugins run, so the transform rebrands its display tokens
// (the "OpenCode Installer" banner) while URLs and lowercase identifiers pass through. No
// v2.6.5 build embeds it today (the Electron desktop's desktop-cli.ts did); the rule stays so
// a future raw embed is branded. The lookahead rejects paths inside the repo's other trees, so
// only the root script — the one extensionless file of that name — matches; a future
// `packages/*/install` or `services/*/install` can never be swept in accidentally.
const RAW_INSTALL_FILE = new RegExp(
  `^(?![^?#]*[\\\\/](?:packages|services|script|node_modules|\\.bun-cache)[\\\\/]).*[\\\\/]install${SUFFIX}$`,
  "i",
)

export function brandFiles(path: string): boolean {
  return I18N_FILE.test(path) || FORK_SOURCE.test(path) || RAW_INSTALL_FILE.test(path)
}

function replaceBrand(body: string): string {
  return REPLACEMENTS.reduce((text, { pattern, to }) => replaceDecoded(text, pattern, to), body)
}

/**
 * Plain-text variant for generated documents that are not source code (the API skill
 * markdown rendered from the OpenAPI document): the same display-name replacements over
 * the whole text. URLs and lowercase identifiers (`opencode.ai`, `opencode.json`) are
 * case-sensitive non-matches, and the kept upstream integration names are excluded by
 * the same pattern.
 */
export function transformBrandText(text: string): string {
  return replaceBrand(text)
}

/**
 * Bare leak spans in raw compiled-binary text, for the artifact audit. `raw` is the latin1
 * decoding of the binary: its strings are ASCII, so LEAK_PATTERN applies to raw text, but
 * identifiers and minified values are inseparable there — every registered context in
 * BINARY_ALLOWANCES (plus any `extraAllowances`, e.g. RUST_BINARY_ALLOWANCES for desktop
 * binaries) is anchored and must cover the whole leak span. Returns each surviving leak with
 * printable context for reporting.
 */
export function binaryBrandLeaks(raw: string, extraAllowances: ReadonlyArray<RegExp> = []): string[] {
  const allowances = extraAllowances.length === 0 ? BINARY_ALLOWANCES : [...BINARY_ALLOWANCES, ...extraAllowances]
  const leak = new RegExp(LEAK_PATTERN.source, "g")
  const leaks: string[] = []
  let match: RegExpExecArray | null
  while ((match = leak.exec(raw)) !== null) {
    const start = match.index
    const end = start + match[0].length
    if (coveredByAllowance(raw, start, end, allowances)) continue
    const context = raw.slice(Math.max(0, start - 60), end + 60).replace(/[^\x20-\x7e]/g, ".")
    leaks.push(`...${context}...`)
    if (match[0].length === 0) leak.lastIndex++
  }
  return leaks
}

/** Whether a registered allowance's matched span contains the leak span [start, end). */
function coveredByAllowance(raw: string, start: number, end: number, allowances: ReadonlyArray<RegExp>): boolean {
  const lo = Math.max(0, start - 160)
  const hi = Math.min(raw.length, end + 160)
  const window = raw.slice(lo, hi)
  for (const pattern of allowances) {
    pattern.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = pattern.exec(window)) !== null) {
      const matchStart = lo + match.index
      if (matchStart <= start && end <= matchStart + match[0].length) return true
      if (match[0].length === 0) pattern.lastIndex++
    }
  }
  return false
}

/**
 * Word boundaries must be evaluated on decoded text: `\u2068OpenCode` decodes to a non-word
 * character before the name while the raw hex digits read as word characters, and `\n` before
 * the name behaves the same way. The body is decoded with a raw-offset map, matches are found
 * on the decoded text, and the replacements are spliced back into the raw escape-preserving
 * source so no escape is re-encoded or disturbed.
 */
function replaceDecoded(body: string, pattern: RegExp, to: string): string {
  let decoded = ""
  const rawStarts: number[] = []
  const rawEnds: number[] = []
  let raw = 0
  while (raw < body.length) {
    const escape = body[raw] === "\\" && raw + 1 < body.length ? decodeEscape(body, raw) : undefined
    const value = escape ? escape.value : body[raw]!
    const length = escape ? escape.length : 1
    for (let k = 0; k < value.length; k++) {
      rawStarts[decoded.length + k] = raw
      rawEnds[decoded.length + k] = raw + length
    }
    decoded += value
    raw += length
  }

  pattern.lastIndex = 0
  const spans: Array<[number, number]> = []
  let match: RegExpExecArray | null
  while ((match = pattern.exec(decoded)) !== null) {
    spans.push([match.index, match.index + match[0].length])
    if (match[0].length === 0) pattern.lastIndex++
  }
  if (spans.length === 0) return body

  let out = ""
  let rawPos = 0
  for (const [start, end] of spans) {
    out += body.slice(rawPos, rawStarts[start]!) + to
    rawPos = rawEnds[end - 1]!
  }
  return out + body.slice(rawPos)
}

/** The decoded value and raw length of the escape sequence starting at `raw`. */
function decodeEscape(body: string, raw: number): { value: string; length: number } {
  const c = body[raw + 1]!
  if (c === "u" && body[raw + 2] === "{") {
    const close = body.indexOf("}", raw + 3)
    const hex = close === -1 ? "" : body.slice(raw + 3, close)
    if (/^[0-9a-fA-F]+$/.test(hex)) {
      const code = Number.parseInt(hex, 16)
      return { value: String.fromCodePoint(code), length: close + 1 - raw }
    }
  }
  if (c === "u" && /^[0-9a-fA-F]{4}$/.test(body.slice(raw + 2, raw + 6))) {
    return { value: String.fromCharCode(Number.parseInt(body.slice(raw + 2, raw + 6), 16)), length: 6 }
  }
  if (c === "x" && /^[0-9a-fA-F]{2}$/.test(body.slice(raw + 2, raw + 4))) {
    return { value: String.fromCharCode(Number.parseInt(body.slice(raw + 2, raw + 4), 16)), length: 4 }
  }
  if (c === "\n") return { value: "", length: 2 } // line continuation
  const simple: Record<string, string> = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", v: "\v", "0": "\0" }
  if (c in simple) return { value: simple[c]!, length: 2 }
  return { value: c, length: 2 }
}

// A `/` starts a regex literal unless the previous significant token can end an expression:
// after an identifier, a number, or a closing quote/paren/bracket it is division. Keywords
// like `return` and operators leave a regex legal. Comments are transparent.
const REGEX_KEYWORDS = new Set([
  "return",
  "typeof",
  "instanceof",
  "in",
  "of",
  "new",
  "delete",
  "void",
  "throw",
  "case",
  "do",
  "else",
  "yield",
  "await",
])
const IDENTIFIER = /[A-Za-z0-9_$]/
const REGEX_AFTER = new Set(["(", "[", "{", ";", ",", ":", "=", "!", "&", "|", "?", "+", "-", "*", "%", "^", "~", "<", ">"])

/**
 * Replace only inside string literals so identifiers, comments, and regex literals never
 * change. Inside interpolated templates only the static text segments are rebranded:
 * `${...}` expressions are code and pass through verbatim. The replacement text contains no
 * quote, backtick, `${`, or backslash, so a rebranded segment can never corrupt a literal's
 * structure.
 */
export function transformBrandSource(code: string): string {
  const parts: string[] = []
  let start = 0 // start of the not-yet-emitted verbatim run
  let i = 0
  let prevChar = "" // last significant (non-space, non-comment) character consumed
  let prevWord = "" // identifier ending at prevChar, "" when it is not part of one

  const keep = (end: number) => {
    if (end > start) parts.push(code.slice(start, end))
  }
  // Flush the verbatim run before the literal, emit its replacement, and skip past it.
  const emit = (end: number, replaced: string) => {
    keep(i)
    parts.push(replaced)
    start = end
    i = end
  }

  while (i < code.length) {
    const c = code[i]

    if (c === "/" && code[i + 1] === "/") {
      i = code.indexOf("\n", i + 2)
      if (i === -1) i = code.length
      continue
    }
    if (c === "/" && code[i + 1] === "*") {
      const close = code.indexOf("*/", i + 2)
      i = close === -1 ? code.length : close + 2
      continue
    }

    if (c === '"' || c === "'") {
      const end = scanQuoted(code, i, c)
      // An unterminated "string" (the scan hit a raw newline or EOF) is not a string literal:
      // in raw TSX an apostrophe in JSX text (`you'll`) starts one. Leave the character
      // verbatim — rebranding and closing it would corrupt the source.
      if (code[end - 1] !== c) {
        prevChar = c
        prevWord = ""
        i++
        continue
      }
      const body = code.slice(i + 1, end - 1)
      const replaced = replaceBrand(body)
      if (replaced !== body) emit(end, c + replaced + c)
      else i = end
      prevChar = c
      prevWord = ""
      continue
    }

    if (c === "`") {
      const end = scanTemplate(code, i)
      const body = code.slice(i + 1, end - 1)
      const replaced = replaceTemplateSegments(code, i, end)
      if (replaced !== body) emit(end, "`" + replaced + "`")
      else i = end
      prevChar = "`"
      prevWord = ""
      continue
    }

    if (c === "/" && regexAllowed(prevChar, prevWord)) {
      i = scanRegex(code, i)
      prevChar = code[i - 1] ?? ""
      prevWord = ""
      continue
    }

    if (!/\s/.test(c)) {
      prevChar = c
      prevWord = IDENTIFIER.test(c) ? prevWord + c : ""
    }
    i++
  }

  keep(code.length)
  return parts.length === 0 ? code : parts.join("")
}

function regexAllowed(prevChar: string, prevWord: string): boolean {
  if (prevChar === "") return true
  if (prevWord && REGEX_KEYWORDS.has(prevWord)) return true
  return REGEX_AFTER.has(prevChar)
}

/** End index (exclusive) of the literal opened by `quote` at `start`, honoring escapes. */
function scanQuoted(code: string, start: number, quote: string): number {
  for (let i = start + 1; i < code.length; i++) {
    if (code[i] === "\\") i++
    else if (code[i] === quote) return i + 1
    // A raw newline means the literal is unterminated (invalid syntax); stop rather than
    // swallowing the rest of the file.
    else if (code[i] === "\n") return i
  }
  return code.length
}

/**
 * End index (exclusive) of the template literal opened at `start`. Interpolations are walked
 * with brace depth so nested templates and strings inside them cannot end the scan early.
 */
function scanTemplate(code: string, start: number): number {
  for (let i = start + 1; i < code.length; i++) {
    const c = code[i]
    if (c === "\\") i++
    else if (c === "`") return i + 1
    else if (c === "$" && code[i + 1] === "{") i = scanInterpolationEnd(code, i + 1) - 1
  }
  return code.length
}

/**
 * Index just past the `}` that closes the interpolation whose `{` sits at `open` (depth 1).
 * Nested braces, strings, templates, comments, and regex literals inside the expression cannot
 * end it early — a regex body may contain quotes and braces (`` `'${s.replace(/'/g, `'"'"'`)}'` ``),
 * so an unrecognized `/` would cascade into phantom strings and corrupt the output. A regex
 * containing an unbalanced `}` can still end the scan early — a known, graceful miss: the scan
 * merely splits the expression there, and segment replacement (inert text) never corrupts the
 * result.
 */
function scanInterpolationEnd(code: string, open: number): number {
  let depth = 1
  let prevChar = "" // last significant character inside the expression; "" at expression start
  let prevWord = "" // identifier ending at prevChar, "" when it is not part of one
  for (let i = open + 1; i < code.length; i++) {
    const c = code[i]
    if (c === "\\") i++
    else if (c === "{") {
      depth++
      prevChar = c
      prevWord = ""
    } else if (c === "}") {
      depth--
      if (depth === 0) return i + 1
      prevChar = c
      prevWord = ""
    } else if (c === '"' || c === "'") {
      i = scanQuoted(code, i, c) - 1
      prevChar = c
      prevWord = ""
    } else if (c === "`") {
      i = scanTemplate(code, i) - 1
      prevChar = "`"
      prevWord = ""
    } else if (c === "/" && code[i + 1] === "/") {
      const newline = code.indexOf("\n", i + 2)
      i = (newline === -1 ? code.length : newline) - 1
    } else if (c === "/" && code[i + 1] === "*") {
      const close = code.indexOf("*/", i + 2)
      i = (close === -1 ? code.length : close + 2) - 1
    } else if (c === "/" && regexAllowed(prevChar, prevWord)) {
      i = scanRegex(code, i) - 1
      prevChar = code[i] ?? ""
      prevWord = ""
    } else if (!/\s/.test(c)) {
      prevChar = c
      prevWord = IDENTIFIER.test(c) ? prevWord + c : ""
    }
  }
  return code.length
}

/**
 * Rebrand the static text segments of the template literal spanning (start, end): each
 * segment is the text between the opening backtick (or a closing `}`) and the next `${` or
 * the closing backtick. `${...}` expressions — including nested templates inside them — pass
 * through verbatim. The replacement text contains no backtick, `${`, or backslash, so a
 * rebranded segment cannot change the template's structure.
 */
function replaceTemplateSegments(code: string, start: number, end: number): string {
  const parts: string[] = []
  let segStart = start + 1
  let i = start + 1
  while (i < end - 1) {
    const c = code[i]
    if (c === "\\") {
      i += 2
      continue
    }
    if (c === "$" && code[i + 1] === "{") {
      parts.push(replaceBrand(code.slice(segStart, i)))
      const exprEnd = scanInterpolationEnd(code, i + 1)
      parts.push(code.slice(i, exprEnd))
      i = segStart = exprEnd
      continue
    }
    i++
  }
  parts.push(replaceBrand(code.slice(segStart, end - 1)))
  return parts.join("")
}

/** End index (exclusive) of the regex literal starting at `start`, honoring classes/escapes. */
function scanRegex(code: string, start: number): number {
  let inClass = false
  for (let i = start + 1; i < code.length; i++) {
    const c = code[i]
    if (c === "\\") i++
    else if (c === "\n") return i // regexes cannot span lines
    else if (inClass) {
      if (c === "]") inClass = false
    } else if (c === "[") inClass = true
    else if (c === "/") {
      i++
      while (i < code.length && /[a-z]/i.test(code[i]!)) i++
      return i
    }
  }
  return code.length
}

/**
 * String-literal bodies for artifact audits: quoted strings, template static text, and
 * strings inside template interpolations. Minified bundles keep literal contents intact, so
 * a leak scan over these bodies sees exactly the text that can reach users, without tripping
 * on identifiers or comments the way a raw-text regex does.
 */
export function literalBodies(code: string): string[] {
  const bodies: string[] = []

  // Walk a `${...}` interpolation's balanced braces, collecting nested strings and templates.
  // Regex literals (whose bodies can contain quotes) and comments are skipped so they cannot
  // derail the brace depth or yield garbage bodies.
  const scanInterpolation = (start: number): number => {
    let depth = 1
    let prevChar = "" // last significant character inside the expression; "" at expression start
    let prevWord = ""
    let j = start
    while (j < code.length) {
      const c = code[j]
      if (c === "\\") j++
      else if (c === "{") {
        depth++
        prevChar = c
        prevWord = ""
      } else if (c === "}") {
        depth--
        if (depth === 0) return j + 1
        prevChar = c
        prevWord = ""
      } else if (c === '"' || c === "'") {
        const end = scanQuoted(code, j, c)
        // Only a properly terminated literal contributes a body (apostrophes in JSX-derived
        // text cannot appear here, but unterminated input must not yield a garbage body).
        if (code[end - 1] === c) {
          bodies.push(code.slice(j + 1, end - 1))
          j = end - 1
          prevChar = c
          prevWord = ""
        }
      } else if (c === "`") {
        j = scanTemplateBodies(j) - 1
        prevChar = "`"
        prevWord = ""
      } else if (c === "/" && code[j + 1] === "/") {
        const newline = code.indexOf("\n", j + 2)
        j = (newline === -1 ? code.length : newline) - 1
      } else if (c === "/" && code[j + 1] === "*") {
        const close = code.indexOf("*/", j + 2)
        j = (close === -1 ? code.length : close + 2) - 1
      } else if (c === "/" && regexAllowed(prevChar, prevWord)) {
        j = scanRegex(code, j) - 1
        prevChar = code[j] ?? ""
        prevWord = ""
      } else if (!/\s/.test(c)) {
        prevChar = c
        prevWord = IDENTIFIER.test(c) ? prevWord + c : ""
      }
      j++
    }
    return j
  }

  const scanTemplateBodies = (start: number): number => {
    let segment = ""
    let j = start + 1
    while (j < code.length) {
      const c = code[j]
      if (c === "\\") {
        segment += code.slice(j, j + 2)
        j += 2
        continue
      }
      if (c === "`") {
        if (segment) bodies.push(segment)
        return j + 1
      }
      if (c === "$" && code[j + 1] === "{") {
        if (segment) bodies.push(segment)
        segment = ""
        j = scanInterpolation(j + 2)
        continue
      }
      segment += c
      j++
    }
    if (segment) bodies.push(segment)
    return j
  }

  let i = 0
  let prevChar = ""
  let prevWord = ""
  while (i < code.length) {
    const c = code[i]
    if (c === "/" && code[i + 1] === "/") {
      i = code.indexOf("\n", i + 2)
      if (i === -1) i = code.length
      continue
    }
    if (c === "/" && code[i + 1] === "*") {
      const close = code.indexOf("*/", i + 2)
      i = close === -1 ? code.length : close + 2
      continue
    }
    if (c === '"' || c === "'") {
      const end = scanQuoted(code, i, c)
      bodies.push(code.slice(i + 1, end - 1))
      i = end
      prevChar = c
      prevWord = ""
      continue
    }
    if (c === "`") {
      i = scanTemplateBodies(i)
      prevChar = "`"
      prevWord = ""
      continue
    }
    if (c === "/" && regexAllowed(prevChar, prevWord)) {
      i = scanRegex(code, i)
      prevChar = code[i - 1] ?? ""
      prevWord = ""
      continue
    }
    if (!/\s/.test(c)) {
      prevChar = c
      prevWord = IDENTIFIER.test(c) ? prevWord + c : ""
    }
    i++
  }
  return bodies
}

/**
 * String-literal bodies in Rust sources for the desktop audit: double-quoted strings
 * (including byte strings b"…") and raw strings r"…" / r#"…"# / r##"…"## (and their raw byte
 * variants br"…" / br#"…"#). Comments are skipped — line, doc, and block comments, which nest
 * in Rust. Bodies stay escape-preserving like literalBodies so LEAK_PATTERN sees the source
 * text; raw-string bodies are verbatim. Unterminated literals contribute nothing.
 */
export function rustLiteralBodies(text: string): string[] {
  const bodies: string[] = []
  let i = 0
  while (i < text.length) {
    const c = text[i]!
    if (c === "/" && text[i + 1] === "/") {
      const newline = text.indexOf("\n", i + 2)
      i = newline === -1 ? text.length : newline + 1
      continue
    }
    if (c === "/" && text[i + 1] === "*") {
      i = skipRustBlockComment(text, i)
      continue
    }
    if (c === "r" || c === "b") {
      const open = rustRawStringOpen(text, i)
      if (open) {
        const end = scanRustRaw(text, open.bodyStart, open.hashes)
        if (end === -1) {
          i = text.length
          continue
        }
        bodies.push(text.slice(open.bodyStart, end - open.hashes - 1))
        i = end
        continue
      }
    }
    if (c === '"' || (c === "b" && text[i + 1] === '"')) {
      const start = c === "b" ? i + 1 : i
      const end = scanQuoted(text, start, '"')
      // Only a properly terminated literal contributes a body; an unterminated quote stops
      // at the raw newline so the following lines still scan.
      if (text[end - 1] === '"') bodies.push(text.slice(start + 1, end - 1))
      i = end
      continue
    }
    i++
  }
  return bodies
}

/** Index just past the block comment opening at `start`; Rust block comments nest. */
function skipRustBlockComment(text: string, start: number): number {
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

/** The raw-string opener at `i` (optional b prefix, r, hashes, quote), or undefined. */
function rustRawStringOpen(text: string, i: number): { bodyStart: number; hashes: number } | undefined {
  // The prefix must start a token: an identifier ending in r/b (foobar"…") is not a raw string.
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

/**
 * Index just past the closing delimiter of the raw string whose body starts at `bodyStart`
 * with `hashes` opening hashes, or -1 when unterminated. Raw strings have no escapes: the
 * body ends at the first quote followed by exactly the opening hash count.
 */
function scanRustRaw(text: string, bodyStart: number, hashes: number): number {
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
