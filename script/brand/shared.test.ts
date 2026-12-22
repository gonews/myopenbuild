import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import {
  RUST_BINARY_ALLOWANCES,
  RUST_SOURCE,
  binaryBrandLeaks,
  brandFiles,
  literalBodies,
  rustFileAllowed,
  rustLiteralBodies,
  transformBrandSource,
  transformBrandText,
} from "./shared"

describe("transformBrandSource", () => {
  test("replaces the product name inside string literals only", () => {
    expect(transformBrandSource(`const a = "OpenCode is great"; const OpenCode = 1; // OpenCode note`))
      .toBe(`const a = "myopenbuild is great"; const OpenCode = 1; // OpenCode note`)
  })
  test("keeps upstream integration display names", () => {
    expect(transformBrandSource(`"Connect OpenCode Go" + "OpenCode Zen" + "OpenCode Console" + "OpenCode Free"`))
      .toBe(`"Connect OpenCode Go" + "OpenCode Zen" + "OpenCode Console" + "OpenCode Free"`)
  })
  test("keeps URLs and lowercase identifiers", () => {
    expect(transformBrandSource(`"see https://opencode.ai/docs" + "opencode-go" + 'opencode'`))
      .toBe(`"see https://opencode.ai/docs" + "opencode-go" + 'opencode'`)
  })
  test("rebrands static segments of interpolated templates, leaving expressions verbatim", () => {
    expect(transformBrandSource("`OpenCode ${id}`")).toBe("`myopenbuild ${id}`")
    expect(transformBrandSource("`OpenCode ${id} v${v} by OpenCode`")).toBe("`myopenbuild ${id} v${v} by myopenbuild`")
    expect(transformBrandSource("`a ${x} uses OpenCode here`")).toBe("`a ${x} uses myopenbuild here`")
  })
  test("keeps upstream names inside template static segments", () => {
    expect(transformBrandSource("`a ${x} OpenCode Go`")).toBe("`a ${x} OpenCode Go`")
  })
  test("leaves string literals inside template expressions verbatim", () => {
    expect(transformBrandSource("`x ${label(\"OpenCode\")} y`")).toBe("`x ${label(\"OpenCode\")} y`")
  })
  test("an escaped interpolation marker stays static text", () => {
    expect(transformBrandSource("`a \\${notinterp} OpenCode`")).toBe("`a \\${notinterp} myopenbuild`")
  })
  test("replaces inside plain template literals without interpolation", () => {
    expect(transformBrandSource("`OpenCode is great`")).toBe("`myopenbuild is great`")
  })
  test("keeps regex literals containing quotes from derailing the scan", () => {
    expect(transformBrandSource(`const re = /["']/g; const s = "Use OpenCode"`))
      .toBe(`const re = /["']/g; const s = "Use myopenbuild"`)
  })
  test("a quoted regex with a nested template in one interpolation stays intact (wsl shellEscape)", () => {
    expect(transformBrandSource("const f = (v: string) => `'${v.replace(/'/g, `'\"'\"'`)}'`; const s = 'OpenCode'"))
      .toBe("const f = (v: string) => `'${v.replace(/'/g, `'\"'\"'`)}'`; const s = 'myopenbuild'")
  })
  test("literalBodies survives a quoted regex with a nested template in an interpolation", () => {
    expect(literalBodies("const f = (v: string) => `'${v.replace(/'/g, `'\"'\"'`)}'`"))
      .toEqual(["'", `'\"'\"'`, "'"])
  })
  test("treats a slash after an identifier as division, not a regex", () => {
    expect(transformBrandSource(`const x = width / 2; const s = "OpenCode"`))
      .toBe(`const x = width / 2; const s = "myopenbuild"`)
  })
  test("handles escaped quotes inside literals", () => {
    expect(transformBrandSource(String.raw`const s = "OpenCode \" quoted"; const t = 'OpenCode'`))
      .toBe(String.raw`const s = "myopenbuild \" quoted"; const t = 'myopenbuild'`)
  })
  test("apostrophes in comments do not open strings", () => {
    expect(transformBrandSource(`// don't panic\nconst s = "OpenCode is great"`))
      .toBe(`// don't panic\nconst s = "myopenbuild is great"`)
  })
  test("leaves nested templates inside expressions verbatim", () => {
    expect(transformBrandSource("`a ${`OpenCode ${x}`} b`")).toBe("`a ${`OpenCode ${x}`} b`")
  })
  test("regex after a keyword is not division", () => {
    expect(transformBrandSource(`return /["']+/g.test(s); const s = "OpenCode"`))
      .toBe(`return /["']+/g.test(s); const s = "myopenbuild"`)
  })
  test("word boundaries see through escape sequences", () => {
    expect(transformBrandSource(String.raw`"\u2068OpenCode\u2069 is great" + "say \nOpenCode now"`))
      .toBe(String.raw`"\u2068myopenbuild\u2069 is great" + "say \nmyopenbuild now"`)
  })
  test("keeps the winget package id and the proxy auth realm", () => {
    expect(transformBrandSource(`winget --id Anomaly.OpenCode; realm = "OpenCode Browser Proxy"`))
      .toBe(`winget --id Anomaly.OpenCode; realm = "OpenCode Browser Proxy"`)
  })
  test("an apostrophe in JSX text never opens a string", () => {
    const raw = `An update is available. After installing, you'll be prompted to restart OpenCode.\n`
    expect(transformBrandSource(raw)).toBe(raw)
  })
  test("rebrands display strings around the exempted values", () => {
    expect(transformBrandSource(`"The OpenCode installer" + "OpenCode is already up to date"`))
      .toBe(`"The myopenbuild installer" + "myopenbuild is already up to date"`)
  })
})

describe("literalBodies", () => {
  test("collects quoted strings, template text, and strings inside interpolations", () => {
    expect(literalBodies(`a = "OpenCode"; b = \`x \${"y"} · OpenCode\`; c = 'z'`))
      .toEqual(["OpenCode", "x ", "y", " · OpenCode", "z"])
  })
  test("skips identifiers, comments, and regex literals", () => {
    expect(literalBodies(`const OpenCode = 1; // "OpenCode" note; const re = /["']OpenCode/`)).toEqual([])
  })
})

describe("rustLiteralBodies", () => {
  test("collects double-quoted bodies with escapes preserved", () => {
    expect(rustLiteralBodies(String.raw`let s = "OpenCode \"quoted\" \\ path"; let t = "plain";`)).toEqual([
      String.raw`OpenCode \"quoted\" \\ path`,
      "plain",
    ])
  })
  test("collects raw strings at every hash level", () => {
    expect(rustLiteralBodies(`let a = r"OpenCode"; let b = r#"OpenCode "x""#; let c = r##"OpenCode "# inner"##;`)).toEqual([
      "OpenCode",
      `OpenCode "x"`,
      `OpenCode "# inner`,
    ])
  })
  test("collects byte strings and raw byte strings", () => {
    expect(rustLiteralBodies(`let a = b"OpenCode"; let b = br#"OpenCode"#;`)).toEqual(["OpenCode", "OpenCode"])
  })
  test("skips line, doc, and nested block comments", () => {
    const code = [
      `// "OpenCode"`,
      `//! "OpenCode"`,
      `/// "OpenCode"`,
      `/* "OpenCode" */`,
      `/* outer /* "OpenCode" */ still comment */ let s = "OpenCode";`,
    ].join("\n")
    expect(rustLiteralBodies(code)).toEqual(["OpenCode"])
  })
  test("a quote inside a comment never opens a string", () => {
    expect(rustLiteralBodies(`/* " */ let s = "OpenCode"; // "OpenCode"`)).toEqual(["OpenCode"])
  })
  test("an unterminated quote stops at the newline", () => {
    expect(rustLiteralBodies(`let s = "OpenCode\nlet t = "real";`)).toEqual(["real"])
  })
  test("an escaped backslash before the closing quote still terminates", () => {
    expect(rustLiteralBodies(String.raw`let s = "OpenCode\\"; let t = "next";`)).toEqual([String.raw`OpenCode\\`, "next"])
  })
  test("identifier characters before r do not form a raw-string prefix", () => {
    expect(rustLiteralBodies(`foobar"OpenCode"`)).toEqual(["OpenCode"])
  })
})

describe("rustFileAllowed", () => {
  test("exempts exactly the registered literal in the registered file", () => {
    expect(rustFileAllowed("D:/x/packages/desktop/features/connect/src/unpaid.rs", "OpenCode")).toBe(true)
    expect(rustFileAllowed("D:\\x\\packages\\desktop\\features\\connect\\src\\unpaid.rs", "OpenCode")).toBe(true)
    expect(rustFileAllowed("D:/x/packages/desktop/crates/browser-pane/src/cookies/electron.rs", "OpenCode Safe Storage")).toBe(true)
    expect(rustFileAllowed("D:/x/packages/desktop/apps/browser-engine/src/cef_runtime.rs", "OpenCode Browser Safe Storage")).toBe(true)
    expect(rustFileAllowed("D:/x/packages/desktop/features/office/src/engine/installer.rs", "OpenCode Office Engine.app")).toBe(true)
    expect(rustFileAllowed("D:/x/packages/desktop/crates/opencode-kit/src/client.rs", "X-OpenCode-Capabilities")).toBe(true)
    expect(rustFileAllowed("D:/x/packages/desktop/crates/opencode-kit/src/client/http.rs", "X-OpenCode-Capabilities")).toBe(true)
    // Upstream coexistence cookie reads: the official Electron OpenCode keychain items, install
    // paths, and browser-source display names (P2.17 KEEP — the referent is the upstream app).
    expect(rustFileAllowed("D:/x/packages/desktop/crates/browser-pane/src/cookies/electron.rs", "OpenCode Key")).toBe(true)
    expect(rustFileAllowed("D:/x/packages/desktop/crates/browser-pane/src/cookies/electron.rs", "OpenCode Beta Safe Storage")).toBe(true)
    expect(rustFileAllowed("D:/x/packages/desktop/crates/browser-pane/src/cookies/electron.rs", "OpenCode Dev Key")).toBe(true)
    expect(rustFileAllowed("D:/x/packages/desktop/crates/browser-pane/src/cookies/icons.rs", "OpenCode.exe")).toBe(true)
    expect(rustFileAllowed("D:/x/packages/desktop/crates/browser-pane/src/cookies/icons.rs", "OpenCode Beta.exe")).toBe(true)
    expect(rustFileAllowed("D:/x/packages/desktop/crates/browser-pane/src/cookies/sources.rs", "OpenCode Dev")).toBe(true)
    // Official engine install bundle names (bare Windows/Linux folder) and the CEF keychain account.
    expect(rustFileAllowed("D:/x/packages/desktop/crates/browser-pane/src/installer.rs", "OpenCode Browser Engine")).toBe(true)
    expect(rustFileAllowed("D:/x/packages/desktop/features/office/src/engine/installer.rs", "OpenCode Office Engine")).toBe(true)
    expect(rustFileAllowed("D:/x/packages/desktop/apps/browser-engine/src/cef_runtime.rs", "OpenCode Browser")).toBe(true)
    // Upstream provider/integration display names (provider id "opencode" = opencode.ai Console/Zen).
    expect(rustFileAllowed("D:/x/packages/desktop/apps/desktop/src/dialogs/connect/scenes.rs", "Sign in with OpenCode")).toBe(true)
    expect(rustFileAllowed("D:/x/packages/desktop/apps/desktop/src/dialogs/connect/scenes.rs", "Personal / OpenCode")).toBe(true)
    expect(rustFileAllowed("D:/x/packages/desktop/apps/desktop/src/dialogs/model_picker/story.rs", "Anomaly / OpenCode")).toBe(true)
    expect(rustFileAllowed("D:/x/packages/desktop/apps/desktop/src/dialogs/model_picker/story.rs", "NVIDIA / OpenCode")).toBe(true)
    expect(rustFileAllowed("D:/x/packages/desktop/apps/desktop/src/dialogs/model_picker/preset_story.rs", "Anomaly / OpenCode API")).toBe(true)
    expect(rustFileAllowed("D:/x/packages/desktop/apps/desktop/src/dialogs/settings/stories.rs", "OpenCode")).toBe(true)
    expect(rustFileAllowed("D:/x/packages/desktop/apps/desktop/src/shell/view/composer.rs", "OpenCode")).toBe(true)
    expect(rustFileAllowed("D:/x/packages/desktop/apps/desktop/src/session/composer/free_limit.rs", "OpenCode")).toBe(true)
  })
  test("never exempts other display literals in the same file or the same literal elsewhere", () => {
    expect(rustFileAllowed("D:/x/packages/desktop/crates/win-install/src/win/electron.rs", "OpenCode is great")).toBe(false)
    expect(rustFileAllowed("D:/x/packages/desktop/crates/win-install/src/win/electron.rs", "OpenCode.exe.extra")).toBe(false)
    // The Electron exe-name exemptions converged with the migration removal.
    expect(rustFileAllowed("D:/x/packages/desktop/crates/win-install/src/win/electron.rs", "OpenCode.exe")).toBe(false)
    expect(rustFileAllowed("D:/x/packages/desktop/crates/opencode-ui/src/lib.rs", "OpenCode.exe")).toBe(false)
    expect(rustFileAllowed("D:/x/packages/desktop/crates/opencode-kit/src/client/http.rs", "X-OpenCode-Mcp-App")).toBe(false)
    // The MCP host page exempts the whole HOST_HTML body, never the bare header sub-phrase.
    expect(rustFileAllowed("D:/x/packages/desktop/features/mcp-apps/src/server.rs", "X-OpenCode-Mcp-App")).toBe(false)
    // A KEEP literal is exempt only in its registered file, never elsewhere; other display literals
    // in the same file still leak, and the Go variant is not over-exempted by the provider name.
    expect(rustFileAllowed("D:/x/packages/desktop/crates/browser-pane/src/cookies/sources.rs", "OpenCode Key")).toBe(false)
    expect(rustFileAllowed("D:/x/packages/desktop/apps/desktop/src/dialogs/connect/scenes.rs", "OpenCode is great")).toBe(false)
    expect(rustFileAllowed("D:/x/packages/desktop/apps/desktop/src/dialogs/model_picker/story.rs", "NVIDIA / OpenCode Go")).toBe(false)
    // The go_refusal Plus/Teams no-op exemptions converged away: the real literals are "OpenCode Go
    // Plus"/"OpenCode Go Teams" (LEAK_PATTERN's Go lookahead excludes them), so nothing is registered.
    expect(rustFileAllowed("D:/x/packages/desktop/crates/opencode-kit/src/model/go_refusal.rs", "OpenCode Plus")).toBe(false)
    expect(rustFileAllowed("D:/x/packages/desktop/crates/opencode-kit/src/model/go_refusal.rs", "OpenCode Go Plus")).toBe(false)
  })
  test("exempts the whole MCP host page body, whose only OpenCode tokens are the functional header", () => {
    const server = fileURLToPath(new URL("../../packages/desktop/features/mcp-apps/src/server.rs", import.meta.url))
    const body = rustLiteralBodies(readFileSync(server, "utf8")).find((b) => b.includes("X-OpenCode-Mcp-App"))
    expect(body).toBeTruthy()
    expect(rustFileAllowed(server, body!)).toBe(true)
    expect(rustFileAllowed(server, "X-OpenCode-Mcp-App")).toBe(false)
  })
})

describe("RUST_SOURCE", () => {
  test("matches the desktop workspace Rust trees on both separators", () => {
    expect(RUST_SOURCE.test("D:/x/packages/desktop/apps/desktop/src/main.rs")).toBe(true)
    expect(RUST_SOURCE.test("D:\\x\\packages\\desktop\\crates\\brand\\src\\lib.rs")).toBe(true)
    expect(RUST_SOURCE.test("D:/x/packages/desktop/features/updater/src/engine.rs")).toBe(true)
    // Glob.scan hands back cwd-relative paths; they must match too.
    expect(RUST_SOURCE.test("packages/desktop/crates/brand/src/lib.rs")).toBe(true)
    expect(RUST_SOURCE.test("packages\\desktop\\apps\\desktop\\src\\main.rs")).toBe(true)
  })
  test("rejects target dirs, other desktop trees, other packages, and non-Rust files", () => {
    expect(RUST_SOURCE.test("D:/x/packages/desktop/target/debug/build/x.rs")).toBe(false)
    expect(RUST_SOURCE.test("D:/x/packages/desktop/tools/x.rs")).toBe(false)
    expect(RUST_SOURCE.test("D:/x/packages/desktop/scripts/x.rs")).toBe(false)
    expect(RUST_SOURCE.test("D:/x/packages/cli/src/main.rs")).toBe(false)
    expect(RUST_SOURCE.test("D:/x/packages/desktop/apps/web/index.html")).toBe(false)
  })
})

describe("RUST_BINARY_ALLOWANCES", () => {
  test("the table is re-derived from the shipped desktop bytes, in lockstep with the audit", () => {
    expect(RUST_BINARY_ALLOWANCES.length).toBe(23)
    expect(RUST_BINARY_ALLOWANCES.every((allowance) => allowance instanceof RegExp && allowance.global)).toBe(true)
  })
  test("registered desktop binary contexts carry no leak", () => {
    // Contexts extracted from the release-thin myopenbuild-desktop.dll bytes (T13 exit audit).
    const raw = [
      "null SID for \xc0\x00OpenCode Browser EngineLOCALAPPDATAAppDataLocal",
      ", peak \xc0\x03 MB\x00OpenCode Browser Enginecrates\\browser-pane\\src\\frame.rs\x00",
      "\x10\x00\x00\x00\x00\x00\x00\x00OpenCode BetaOpenCode Beta.exe\x00\x00",
      "n't create the browser socket directory.OpenCode Browser Engineopencode-browser-engine.dllchrome_elf.dll",
      " [host_pid=\xc0\x02] \xc0\x01.OpenCode Browser Enginelibcef.dlldxcompiler.dll",
      "\x09\x00\x00\x00OpenCode GoOpenCode Go PlusOpenCode Go Teamsimage/png",
      "OpenCode GoOpenCode Go PlusOpenCode Go Teamsdateapps\\desktop\\src\\session\\composer\\go_limit.rs",
      "\xc0\x01:\xc0\x00OpenCode Browser Proxyfeatures\\browser\\src\\rpc\\tunnel.rs\x00info",
      'headers: { "Content-Type": "application/json", "X-OpenCode-Mcp-App": "1" },',
      'fetch("./doc", { headers: { "X-OpenCode-Mcp-App": "1" } })',
      "OpenCode Office Engine\x00\x00\xa0J(",
      "Signing in from another device?OpenCode FreeOpenCodeYour myopenbuild credentials will be stored on this server.",
      "Your OpenCode Desktop data was not modified.",
      "Your OpenCode Desktop data was not modified and is still in {{path}}.",
      "{{count}} drafts could not be brought over from OpenCode Desktop",
      "1 draft could not be brought over from OpenCode Desktop",
      "Could not import settings and tabs from OpenCode Desktop after multiple attempts ({{why}}). Your OpenCode Desktop data was not modified.",
      "Could not import settings and tabs from OpenCode Desktop ({{why}}). Close OpenCode Desktop and relaunch to try again; your data was not modified.",
      "Could not import from OpenCode Desktop",
      "Manage {{name}} in ConsoleReplaces OpenCode ConsoleSwitches temporarily control MCP connections",
      '{\n "name": "OpenCode",\n "blend": {\n  "mode": "srgb",\n  "over": "v2-background-bg-base"\n },',
      "(function(require, module, exports) {// OpenCode v2 (`oc-2`) theme palette resolver (`Theme.Resolve` returns sRGB)",
      "    // Restrained Swiss / OpenCode v2 tinting: true warm charcoal base",
      "    // Harmonious, quiet OpenCode v2 tokens:",
      "// Unified Context tab in OpenCode v2 / Anomaly design language:",
    ].join("\n")
    expect(binaryBrandLeaks(raw, RUST_BINARY_ALLOWANCES)).toEqual([])
  })
  test("kept upstream names with a real boundary need no allowance", () => {
    expect(binaryBrandLeaks("OpenCode Go\x00OpenCode Console\x00OpenCode Free\x00OpenCode Browser Proxy\x00", RUST_BINARY_ALLOWANCES)).toEqual([])
  })
  test("near-miss variants of every registered context still leak", () => {
    expect(binaryBrandLeaks("\x00OpenCode Browser Engine is great\x00", RUST_BINARY_ALLOWANCES)).toHaveLength(1)
    expect(binaryBrandLeaks("OpenCode Office Engine.app", RUST_BINARY_ALLOWANCES)).toHaveLength(1)
    expect(binaryBrandLeaks("\x00OpenCode Beta\x00", RUST_BINARY_ALLOWANCES)).toHaveLength(1)
    expect(binaryBrandLeaks("\x00OpenCode GoPlus\x00", RUST_BINARY_ALLOWANCES)).toHaveLength(1)
    expect(binaryBrandLeaks("OpenCode Browser Proxyother", RUST_BINARY_ALLOWANCES)).toHaveLength(1)
    expect(binaryBrandLeaks("Replaces OpenCode ConsoleOther", RUST_BINARY_ALLOWANCES)).toHaveLength(1)
    expect(binaryBrandLeaks("OpenCode FreeOpenCodeOther", RUST_BINARY_ALLOWANCES)).toHaveLength(1)
    expect(binaryBrandLeaks("X-OpenCode-Mcp-App", RUST_BINARY_ALLOWANCES)).toHaveLength(1)
    expect(binaryBrandLeaks("Welcome to OpenCode Desktop!", RUST_BINARY_ALLOWANCES)).toHaveLength(1)
    expect(binaryBrandLeaks('"name": "OpenCode", "other": 1', RUST_BINARY_ALLOWANCES)).toHaveLength(1)
    expect(binaryBrandLeaks("// OpenCode v2 is great", RUST_BINARY_ALLOWANCES)).toHaveLength(1)
  })
})

describe("binaryBrandLeaks", () => {
  test("registered functional and upstream contexts carry no leak", () => {
    const raw = [
      "\x00\x01ClientError\x02toH as OpenCode,gj as isConflictError\x03",
      'a.set("X-OpenCode-Capabilities","experimental-media-uri")',
      '"X-BILLING-INVOKE-ORIGIN":"OpenCode"},userWins:["X-BILLING-INVOKE-ORIGIN"]',
      'var ZL="dynamic_agent_client",e8="OpenCode",Us="https://auth.openai.com"',
      'var dl="OpenCode mobile notifications v2"',
      'fb="Mozilla/5.0; compatible; OpenCode-User/1.0; +https://opencode.ai"',
      "Cannot destructure property 'OpenCode' from null or undefined value",
      'winget --id Anomaly.OpenCode --exact',
      'let{OpenCode:p}=await import("chunk.js")',
      "U(toH,{OpenCode:()=>toH,make:()=>of})",
      'label:"OpenCode account",form:[{key:"server"}]',
      "ve=(xe,Ze)=>({id:xe,name:\"OpenCode Web Search\",execute:1})",
      'xe.update("opencode",(Ze)=>{Ze.name="OpenCode"})',
      'Lq=No({id:"opencode",name:"OpenCode",baseURL:"https://opencode.ai/inference/openai/v1"})',
      '"failed to load OpenCode provider config"',
      "Error(`Invalid OpenCode server URL: ${x}`)",
      "Error(`OpenCode organization not found: ${x}`)",
      'Error("OpenCode web search request timed out")',
      "Error(`OpenCode web search returned provider ${x}`)",
      '"OpenCode Console connection changed"',
      "\x00OpenCode account8\x00\x00\x80",
      'xP=["Accept-Encoding","Authorization","X-OpenCode-Directory"]',
      "\x14\x00\x00\x80\x91\xa3\x90\x00X-OpenCode-Directory",
      'g4="OpenCode Web Search requires payment (HTTP 402). Check workspace credits"',
      "OpenCode\x08\x00\x00\x80\x73\x41\x4c\x00opencode",
    ].join("\n")
    expect(binaryBrandLeaks(raw)).toEqual([])
  })
  test("a new bare occurrence is reported, even beside registered contexts", () => {
    expect(binaryBrandLeaks('name:"OpenCode Web Search"; s="Welcome to OpenCode!"')).toEqual([
      '...name:"OpenCode Web Search"; s="Welcome to OpenCode!"...',
    ])
    expect(binaryBrandLeaks("title\x00OpenCode\x00done")).toEqual(["...title.OpenCode.done..."])
    expect(binaryBrandLeaks("\x00OpenCode accounts\x00")).toEqual(["....OpenCode accounts...."])
    expect(binaryBrandLeaks("\x00OpenCode account is required\x00")).toEqual(["....OpenCode account is required...."])
    expect(binaryBrandLeaks('title:l.title||"OpenCode"')).toEqual(['...title:l.title||"OpenCode"...'])
    expect(binaryBrandLeaks("OpenCode\x08\x00\x00\x80\x73\x41\x4c\x00somethin")).toEqual([
      "...OpenCode....sAL.somethin...",
    ])
    expect(binaryBrandLeaks("X-OpenCode-Other")).toEqual(["...X-OpenCode-Other..."])
    expect(binaryBrandLeaks("OpenCode Web Search requires authentication (HTTP 401)")).toEqual([
      "...OpenCode Web Search requires authentication (HTTP 401)...",
    ])
  })
  test("extra allowances cover registered desktop binary contexts without touching the base table", () => {
    expect(binaryBrandLeaks("title\x00OpenCode\x00done")).toEqual(["...title.OpenCode.done..."])
    expect(binaryBrandLeaks("title\x00OpenCode\x00done", [/OpenCode/g])).toEqual([])
    expect(binaryBrandLeaks("title\x00OpenCode\x00done", [/Other/g])).toEqual(["...title.OpenCode.done..."])
  })
})

describe("transformBrandText", () => {
  test("rebrands display names in plain document text", () => {
    expect(transformBrandText("# OpenCode HTTP API\n\nOpaque to OpenCode. Child sessions inherit.")).toBe(
      "# myopenbuild HTTP API\n\nOpaque to myopenbuild. Child sessions inherit.",
    )
  })
  test("keeps upstream names, URLs, and lowercase or uppercase identifiers", () => {
    const text =
      "Use OpenCode Go, see https://opencode.ai/docs, edit `opencode.json`, set OPENCODE_CLI_CONFIG_CONTENT, run `opencode mcp add`."
    expect(transformBrandText(text)).toBe(text)
  })
})

describe("brandFiles", () => {
  test("matches i18n modules and the surviving fork client/ui sources", () => {
    expect(brandFiles("D:/x/packages/ui/src/i18n/en.ts")).toBe(true)
    expect(brandFiles("D:/x/packages/data/app/src/i18n/en.ts")).toBe(true)
    expect(brandFiles("D:/x/packages/tui/src/component/dialog-update.tsx")).toBe(true)
    expect(brandFiles("D:/x/packages/cli/src/commands/commands.ts")).toBe(true)
    expect(brandFiles("D:/x/packages/ui/src/theme/context.tsx")).toBe(true)
    expect(brandFiles("D:/x/packages/protocol/src/groups/session.ts")).toBe(true)
    expect(brandFiles("D:/x/packages/schema/src/config/flag.ts")).toBe(true)
    expect(brandFiles("D:/x/packages/ui/src/theme/themes/oc-2.json")).toBe(true)
    expect(brandFiles("D:/repo/install?raw")).toBe(true)
    expect(brandFiles("D:\\repo\\install")).toBe(true)
  })
  test("matches windows separators and vite query suffixes", () => {
    expect(brandFiles("D:\\x\\packages\\ui\\src\\i18n\\en.ts")).toBe(true)
    expect(brandFiles("D:\\x\\packages\\tui\\src\\component\\dialog-update.tsx")).toBe(true)
    expect(brandFiles("D:/x/packages/tui/src/component/dialog-update.tsx?t=123")).toBe(true)
    expect(brandFiles("D:/x/packages/data/app/src/i18n/en.ts?raw")).toBe(true)
  })
  test("never matches core, the unscoped packages, or unrelated files", () => {
    expect(brandFiles("D:/x/packages/core/src/plugin/provider/opencode.ts")).toBe(false)
    expect(brandFiles("D:/x/packages/client/src/promise/media.ts")).toBe(false)
    expect(brandFiles("D:/x/packages/sdk/src/internal/effect.ts")).toBe(false)
    expect(brandFiles("D:/x/packages/plugin-browser/src/proxy.ts")).toBe(false)
    expect(brandFiles("D:/x/packages/plugin/src/runtime.ts")).toBe(false)
    expect(brandFiles("D:/x/packages/ui/public/oc-theme-preload.js")).toBe(false)
    expect(brandFiles("D:/x/packages/ui/manifest.json")).toBe(false)
    expect(brandFiles("D:/x/install.sh")).toBe(false)
    expect(brandFiles("D:/x/packages/cli/script/install.ts")).toBe(false)
  })
  test("the retired Electron-era trees and the Rune desktop stay out of scope", () => {
    expect(brandFiles("D:/x/packages/app/src/runtime/i18n/en.ts")).toBe(false)
    expect(brandFiles("D:/x/packages/app/src/servers/connect/screen.tsx")).toBe(false)
    expect(brandFiles("D:/x/packages/gui-plugins/src/browser/network.ts")).toBe(false)
    expect(brandFiles("D:/x/packages/gui-plugins/src/updater/i18n/en.ts")).toBe(false)
    expect(brandFiles("D:/x/packages/session-ui/src/tools/context-group-label.ts")).toBe(false)
    expect(brandFiles("D:/x/packages/desktop/src/main/storage/migration.ts")).toBe(false)
    expect(brandFiles("D:/x/packages/desktop/crates/opencode-i18n/sync.ts")).toBe(false)
  })
  test("an i18n directory never enters scope from an out-of-scope tree", () => {
    expect(brandFiles("D:/x/packages/core/src/whatever/i18n/en.ts")).toBe(false)
    expect(brandFiles("D:/x/packages/server/src/i18n/en.ts")).toBe(false)
    expect(brandFiles("D:/x/packages/client/src/i18n/en.ts")).toBe(false)
    expect(brandFiles("D:/x/packages/sdk/src/i18n/en.ts")).toBe(false)
    expect(brandFiles("D:/x/services/site/src/i18n/en.ts")).toBe(false)
    expect(brandFiles("D:/x/services/site/src/docs/i18n/en.ts")).toBe(false)
  })
  test("the i18n directory rule matches any module inside it; the name alone matches nothing", () => {
    expect(brandFiles("D:/x/packages/core/src/x/desktop-native.ts")).toBe(false)
    expect(brandFiles("D:/x/packages/core/src/x/desktop-native.tsx")).toBe(false)
    expect(brandFiles("D:/x/packages/plugin/src/desktop-native.ts")).toBe(false)
    expect(brandFiles("D:/x/desktop-native.ts")).toBe(false)
    expect(brandFiles("D:/x/packages/ui/src/i18n/desktop-native.ts")).toBe(true)
  })
  test("only the repository-root install script matches the raw-asset scope", () => {
    expect(brandFiles("D:/x/packages/foo/install")).toBe(false)
    expect(brandFiles("D:/x/services/site/install")).toBe(false)
    expect(brandFiles("D:/x/script/install")).toBe(false)
  })
})
