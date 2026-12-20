import { describe, expect, test } from "bun:test"
import ts from "typescript"
import { transformBrandSource } from "./shared"

// Adversarial parse-validity corpus: every entry must survive the transform with (1) both
// input and output parsing under Bun.Transpiler for the entry's loader and (2) an identical
// non-literal skeleton — the AST kind sequence with identifier names, literal values excluded
// — so the transform is proven to only ever change string-literal values, never structure.
// The scanner has known blind spots by design (regex literals after `)`, regexes containing
// `}` inside template interpolations, apostrophes in JSX text); the contract is that they are
// graceful: the output still parses with the same structure, because the replacement text
// contains no quote, backslash, backtick, or `${`.
const CORPUS: ReadonlyArray<{ readonly name: string; readonly loader: "ts" | "tsx"; readonly code: string }> = [
  {
    name: "regex literals containing quotes",
    loader: "ts",
    code: `const re = /["']/g; const s = "Use OpenCode"`,
  },
  {
    name: "regex literal containing the brand name",
    loader: "ts",
    code: `const re = /"OpenCode"/; const s = "OpenCode is great"`,
  },
  {
    name: "regex after a closing paren (known miss)",
    loader: "ts",
    code: `if (x) /"OpenCode"/.test(y)`,
  },
  {
    name: "regex after keywords and division ambiguity",
    loader: "ts",
    code: `return /["']+/g.test(s); const w = width / 2; const s = "OpenCode"`,
  },
  {
    name: "comments containing quotes and apostrophes",
    loader: "ts",
    code: `/* " */ const s = "OpenCode"; // don't panic\nconst t = 'OpenCode'`,
  },
  {
    name: "nested templates",
    loader: "ts",
    code: "`a ${`OpenCode ${x}`} b`",
  },
  {
    name: "string inside a nested template interpolation",
    loader: "ts",
    code: "`x ${`a ${\"OpenCode\"} b`} y`",
  },
  {
    name: "regex inside an interpolation",
    loader: "ts",
    code: "`x ${/OpenCode/.test(y)} OpenCode`",
  },
  {
    name: "quoted regex plus nested template in one interpolation (wsl shellEscape shape)",
    loader: "ts",
    code: "const f = (v: string) => `'${v.replace(/'/g, `\"'\"'`)}'`; const s = 'OpenCode'",
  },
  {
    name: "quoted regex directly after an opening paren in an interpolation",
    loader: "ts",
    code: "`a ${wrap(/'/g)} b`",
  },
  {
    name: "comment and escaped quote inside an interpolation",
    loader: "ts",
    code: "`a ${x /* ' */ + y} b OpenCode`",
  },
  {
    name: "regex containing a brace inside an interpolation (known miss)",
    loader: "ts",
    code: "`${/}/.test(x)} OpenCode`",
  },
  {
    name: "template static segments around expressions",
    loader: "ts",
    code: "`OpenCode ${id} v${v} by OpenCode`",
  },
  {
    name: "kept upstream name in a template tail",
    loader: "ts",
    code: "`a ${x} OpenCode Go`",
  },
  {
    name: "escaped interpolation marker stays static",
    loader: "ts",
    code: "`a \\${notinterp} OpenCode`",
  },
  {
    name: "interpolation marker inside a quoted string",
    loader: "ts",
    code: `const s = "a \${OpenCode} b"`,
  },
  {
    name: "apostrophe in JSX text (known miss)",
    loader: "tsx",
    code: "<p>you'll restart OpenCode</p>\n",
  },
  {
    name: "apostrophe inside a JSX attribute string",
    loader: "tsx",
    code: `<p title="don't">OpenCode is here</p>`,
  },
  {
    name: "escaped quotes and backticks in literals",
    loader: "ts",
    code: String.raw`const s = "OpenCode \" q"; const t = 'Open\`Code'; const v = "OpenCode"`,
  },
  {
    name: "escape that decodes into the name",
    loader: "ts",
    code: String.raw`const w = "Open\u0043ode"; const v = "x\OpenCode"`,
  },
  {
    name: "line continuation inside the name",
    loader: "ts",
    code: 'const s = "Open\\\nCode"',
  },
  {
    name: "unicode isolate boundaries",
    loader: "ts",
    code: String.raw`const s = "\u2068OpenCode\u2069 is great" + "say \nOpenCode now"`,
  },
  {
    name: "kept upstream integration names",
    loader: "ts",
    code: `"OpenCode Go" + "OpenCode Zen" + "OpenCode Console" + "OpenCode Free" + "OpenCode Browser Proxy"`,
  },
  {
    name: "URLs, lowercase and uppercase identifiers",
    loader: "ts",
    code: `"https://opencode.ai/docs" + opencode_json + OPENCODE_ENV + "opencode.json" + "opencode"`,
  },
  {
    name: "winget id and exempted functional values",
    loader: "ts",
    code: `const cmd = "winget --id Anomaly.OpenCode"; const realm = "OpenCode Browser Proxy"; const header = "X-OpenCode-Capabilities"`,
  },
]

/** Node kinds and identifier names — literal values excluded — as one comparable string. */
function skeleton(code: string, loader: "ts" | "tsx"): string {
  const source = ts.createSourceFile(
    `corpus.${loader}`,
    code,
    ts.ScriptTarget.Latest,
    true,
    loader === "tsx" ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  )
  const parts: string[] = []
  const visit = (node: ts.Node): void => {
    parts.push(ts.SyntaxKind[node.kind] + (ts.isIdentifier(node) ? `:${node.text}` : ""))
    node.forEachChild(visit)
  }
  visit(source)
  return parts.join(" ")
}

describe("transformBrandSource parse-validity corpus", () => {
  for (const entry of CORPUS) {
    test(`${entry.loader}: ${entry.name}`, () => {
      const output = transformBrandSource(entry.code)

      const transpiler = new Bun.Transpiler({ loader: entry.loader })
      expect(() => transpiler.transformSync(entry.code)).not.toThrow()
      expect(() => transpiler.transformSync(output)).not.toThrow()

      expect(skeleton(output, entry.loader)).toBe(skeleton(entry.code, entry.loader))
    })
  }
})
