import { describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { LEAK_PATTERN, localeValueLeaks, rustLiteralBodies } from "./shared"
import { rustLiteralSpans, sweepFile, sweepJsonText, transformDisplayValue } from "./desktop"

const script = fileURLToPath(new URL("./desktop.ts", import.meta.url))

// A flat catalog in the exact shape sync.ts writes: sorted keys, 2-space indent, trailing newline.
const catalog = (entries: Record<string, string>) =>
  JSON.stringify(Object.fromEntries(Object.entries(entries).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))), null, 2) + "\n"

describe("transformDisplayValue", () => {
  test("rebrands a bare display token and leaves lowercase identifiers/urls alone", () => {
    expect(transformDisplayValue("OpenCode keeps running")).toBe("myopenbuild keeps running")
    expect(transformDisplayValue("edit opencode.json or run opencode pair")).toBe("edit opencode.json or run opencode pair")
    expect(transformDisplayValue("see https://opencode.ai/console")).toBe("see https://opencode.ai/console")
  })

  test("keeps the upstream integration names the leak pattern excludes", () => {
    for (const name of ["OpenCode Go", "OpenCode Zen", "OpenCode Console", "OpenCode Free", "OpenCode Browser Proxy"]) {
      expect(transformDisplayValue(`use ${name} today`)).toBe(`use ${name} today`)
    }
  })

  test("normalizes a hyphenated kept-name compound so the kept name survives", () => {
    expect(transformDisplayValue("Ihr OpenCode-Go-Kontingent und Ihre Console-Budgets anzeigen", "de"))
      .toBe("Ihr OpenCode Go-Kontingent und Ihre Console-Budgets anzeigen")
    expect(transformDisplayValue("Das OpenCode-Go-Limit ist aufgebraucht.", "de")).toBe("Das OpenCode Go-Limit ist aufgebraucht.")
  })

  test("rebrands site links but keeps upstream service urls", () => {
    expect(transformDisplayValue("www.opencode.ai")).toBe("www.myopenbuild.com")
    expect(transformDisplayValue("too old for OpenCode: https://opencode.ai/docs/troubleshooting#illegal-instruction-at-startup"))
      .toBe("too old for myopenbuild: https://myopenbuild.com/docs/troubleshooting#illegal-instruction-at-startup")
    expect(transformDisplayValue("https://opencode.ai/console")).toBe("https://opencode.ai/console")
    expect(transformDisplayValue("http://localhost:4096")).toBe("http://localhost:4096")
  })

  test("preserves bidi isolation marks around a rebranded site link", () => {
    expect(transformDisplayValue("\u2068www.opencode.ai\u2069")).toBe("\u2068www.myopenbuild.com\u2069")
  })

  test("applies locale-scoped inflection rules the word-boundary pattern cannot see", () => {
    expect(transformDisplayValue("Tilpas OpenCodes tema.", "da")).toBe("Tilpas myopenbuilds tema.")
    expect(transformDisplayValue("OpenCoden tarjoamat ilmaiset mallit", "fi")).toBe("myopenbuildin tarjoamat ilmaiset mallit")
    expect(transformDisplayValue("Linkki pyytää OpenCodea avaamaan tämän kansion.", "fi")).toBe("Linkki pyytää myopenbuildia avaamaan tämän kansion.")
    expect(transformDisplayValue("Ongelma on OpenCodessa, ei sivustossa.", "fi")).toBe("Ongelma on myopenbuildissa, ei sivustossa.")
    expect(transformDisplayValue("stanje OpenCodea je oštećeno", "hr")).toBe("stanje myopenbuilda je oštećeno")
    expect(transformDisplayValue("Pristupite OpenCodeu na telefonu", "bs")).toBe("Pristupite myopenbuildu na telefonu")
    // a locale without a rule keeps the inflected form (no unsafe cross-language guess)
    expect(transformDisplayValue("OpenCoden teema", "en")).toBe("OpenCoden teema")
  })

  test("result never matches the leak pattern for the swept locale forms", () => {
    for (const [value, locale] of [
      ["OpenCode keeps running", "en"],
      ["Ihr OpenCode-Go-Kontingent", "de"],
      ["Tilpas OpenCodes tema.", "da"],
      ["OpenCoden tarjoamat ilmaiset mallit", "fi"],
      ["stanje OpenCodea", "hr"],
    ] as const) {
      expect(LEAK_PATTERN.test(transformDisplayValue(value, locale))).toBe(false)
    }
  })
})

describe("sweepJsonText", () => {
  test("transforms only values, never keys, and keeps rune.egg keys", () => {
    const input = catalog({
      "rune.egg.title": "OpenCode",
      "settings.about.website": "www.opencode.ai",
      "desktop.backgroundNotice.message": "OpenCode keeps going",
    })
    const { text, changes } = sweepJsonText(input, "locales/rune/en.json")
    const parsed = JSON.parse(text)
    expect(changes).toBe(3)
    expect(parsed["rune.egg.title"]).toBe("myopenbuild")
    expect(parsed["settings.about.website"]).toBe("www.myopenbuild.com")
    expect(parsed["desktop.backgroundNotice.message"]).toBe("myopenbuild keeps going")
    expect(Object.keys(parsed)).toEqual(["desktop.backgroundNotice.message", "rune.egg.title", "settings.about.website"])
  })

  test("preserves the sync.ts byte format and is idempotent", () => {
    const input = catalog({ "a.title": "OpenCode", "b.note": "plain" })
    const first = sweepJsonText(input, "locales/official/en.json")
    expect(first.text).toBe(catalog({ "a.title": "myopenbuild", "b.note": "plain" }))
    const second = sweepJsonText(first.text, "locales/official/en.json")
    expect(second.changes).toBe(0)
    expect(second.text).toBe(first.text)
  })

  test("reports zero changes for a catalog with no display leak", () => {
    const input = catalog({ "a.kept": "OpenCode Go", "a.url": "https://opencode.ai/console", "a.id": "opencode.json" })
    const { text, changes } = sweepJsonText(input, "locales/official/en.json")
    expect(changes).toBe(0)
    expect(text).toBe(input)
  })

  test("rephrases an inflected kept-name via the locale override instead of breaking it", () => {
    const input = catalog({ "usage.signedOut.title": "Et ole kirjautunut OpenCode Consoleen" })
    const { text, changes } = sweepJsonText(input, "locales/official/fi.json")
    expect(changes).toBe(1)
    expect(JSON.parse(text)["usage.signedOut.title"]).toBe("Et ole kirjautunut OpenCode Console -palveluun")
    expect(LEAK_PATTERN.test(JSON.parse(text)["usage.signedOut.title"])).toBe(false)
  })

  test("rebrands the localized Faroese website display", () => {
    const input = catalog({ "settings.about.website": "www.opna koda.ai" })
    const { text } = sweepJsonText(input, "locales/official/fo.json")
    expect(JSON.parse(text)["settings.about.website"]).toBe("www.myopenbuild.com")
  })

  test("keeps the upstream integration display name and seed source via key-scoped allowances", () => {
    const input = catalog({
      "provider.connect.opencode.name": "OpenCode",
      "rune.storage.seedFailed.title": "Could not import from OpenCode Desktop",
    })
    const { text, changes } = sweepJsonText(input, "locales/rune/en.json")
    expect(changes).toBe(0)
    expect(text).toBe(input)
  })
})

describe("locale key allowances", () => {
  test("keep the upstream provider display name in every locale layer", () => {
    const official = catalog({ "provider.connect.opencode.name": "OpenCode" })
    expect(sweepJsonText(official, "locales/official/en.json").changes).toBe(0)
    expect(sweepJsonText(official, "locales/official/en.json").text).toBe(official)
    // the fill layer's kept-name variant stays too (the leak pattern already excludes it)
    const fill = catalog({ "provider.connect.opencode.name": "OpenCode Console" })
    expect(sweepJsonText(fill, "locales/fill/de.json").changes).toBe(0)
    expect(sweepJsonText(fill, "locales/fill/de.json").text).toBe(fill)
  })

  test("keep the seed source messages, the German compound, and the bare relaunch target", () => {
    const input = catalog({
      "rune.storage.seedDroppedDrafts.description": "Deine OpenCode-Desktop-Daten wurden nicht verändert.",
      "rune.storage.seedFailed.descriptionRetry": "Nepodařilo se importovat nastavení a karty z OpenCode Desktop ({{why}}). Zavřete OpenCode Desktop a znovu spusťte OpenCode, aby se import zopakoval. Vaše data se nezměnila.",
      "rune.storage.seedFailed.title": "Could not import from OpenCode Desktop",
    })
    const { text, changes } = sweepJsonText(input, "locales/fill/cs.json")
    expect(changes).toBe(0)
    expect(text).toBe(input)
  })

  test("do not exempt other keys in the same file", () => {
    const input = catalog({
      "provider.connect.opencode.name": "OpenCode",
      "desktop.backgroundNotice.message": "OpenCode keeps going",
    })
    const { text, changes } = sweepJsonText(input, "locales/official/en.json")
    expect(changes).toBe(1)
    const parsed = JSON.parse(text)
    expect(parsed["provider.connect.opencode.name"]).toBe("OpenCode")
    expect(parsed["desktop.backgroundNotice.message"]).toBe("myopenbuild keeps going")
  })

  test("do not exempt other OpenCode phrases inside the same seed value", () => {
    // phrase-level, not whole-value: only the "OpenCode Desktop" span is protected here
    const input = catalog({ "rune.storage.seedFailed.title": "OpenCode Desktop and OpenCode" })
    const { text, changes } = sweepJsonText(input, "locales/rune/en.json")
    expect(changes).toBe(1)
    expect(JSON.parse(text)["rune.storage.seedFailed.title"]).toBe("OpenCode Desktop and myopenbuild")
  })

  test("do not exempt non-matching files", () => {
    const input = catalog({ "rune.storage.seedFailed.title": "Could not import from OpenCode Desktop" })
    // the seed allowance covers the fill and rune layers only
    const official = sweepJsonText(input, "locales/official/en.json")
    expect(official.changes).toBe(1)
    expect(JSON.parse(official.text)["rune.storage.seedFailed.title"]).toBe("Could not import from myopenbuild Desktop")
    // a non-locale JSON path matches no allowance at all
    const other = sweepJsonText(input, "plugins/en.json")
    expect(other.changes).toBe(1)
    expect(JSON.parse(other.text)["rune.storage.seedFailed.title"]).toBe("Could not import from myopenbuild Desktop")
  })

  test("check side: exempt spans do not count as leaks, everything else does", () => {
    expect(localeValueLeaks("locales/official/en.json", "provider.connect.opencode.name", "OpenCode")).toBe(false)
    expect(localeValueLeaks("locales/fill/de.json", "rune.storage.seedDroppedDrafts.description", "Deine OpenCode-Desktop-Daten wurden nicht verändert.")).toBe(false)
    expect(localeValueLeaks("locales/fill/cs.json", "rune.storage.seedFailed.descriptionRetry", "Zavřete OpenCode Desktop a znovu spusťte OpenCode.")).toBe(false)
    // a bare token outside the literal span still leaks
    expect(localeValueLeaks("locales/rune/en.json", "rune.storage.seedFailed.title", "OpenCode Desktop and OpenCode")).toBe(true)
    // other keys and non-locale files are never exempt
    expect(localeValueLeaks("locales/official/en.json", "desktop.backgroundNotice.message", "OpenCode keeps going")).toBe(true)
    expect(localeValueLeaks("plugins/en.json", "provider.connect.opencode.name", "OpenCode")).toBe(true)
  })
})

describe("sweepFile dispatch", () => {
  test("json routes through the value transform", () => {
    const input = catalog({ "a.title": "OpenCode" })
    const out = sweepFile("locales/rune/en.json", input)
    expect(out.changes).toBe(1)
    expect(JSON.parse(out.text)["a.title"]).toBe("myopenbuild")
  })

  test("javascript rebrands string literals but not identifiers or comments", () => {
    const input = '// OpenCode comment\nconst OpenCode = 1\nconst label = "OpenCode rocks"\n'
    const out = sweepFile("plugins/x.js", input)
    expect(out.text).toBe('// OpenCode comment\nconst OpenCode = 1\nconst label = "myopenbuild rocks"\n')
    expect(out.changes).toBe(1)
  })

  test("rust rebrands string literals but not identifiers or comments", () => {
    const input = '// OpenCode comment\nfn f() { let OpenCode = 1; let s = "OpenCode rocks"; }\n'
    const out = sweepFile("features/x/src/lib.rs", input)
    expect(out.text).toBe('// OpenCode comment\nfn f() { let OpenCode = 1; let s = "myopenbuild rocks"; }\n')
    expect(out.changes).toBe(1)
  })

  test("rust span scanner agrees with the shared audit scanner", () => {
    const input = 'let a = "OpenCode"; let b = r#"raw OpenCode"#; // OpenCode\n/* OpenCode */ let c = b"bytes OpenCode";\n'
    expect(rustLiteralSpans(input).map((s) => s.body)).toEqual(rustLiteralBodies(input))
  })

  test("rust skips a file-allowance literal but rebrands other display strings", () => {
    const input = 'let name = "OpenCode"; let msg = "OpenCode rocks";\n'
    const out = sweepFile("features/connect/src/unpaid.rs", input)
    expect(out.text).toBe('let name = "OpenCode"; let msg = "myopenbuild rocks";\n')
    expect(out.changes).toBe(1)
  })
})

describe("desktop CLI", () => {
  test("dry-run reports counts without writing; --write applies and is idempotent", async () => {
    const dir = await mkdtemp(join(tmpdir(), "brand-desktop-"))
    const file = join(dir, "en.json")
    const target = dir.replaceAll("\\", "/") + "/*.json"
    await Bun.write(file, catalog({ "a.title": "OpenCode", "a.kept": "OpenCode Go", "a.note": "plain" }))

    const dry = Bun.spawnSync([process.execPath, script, target])
    expect(dry.exitCode).toBe(0)
    expect(dry.stdout.toString()).toContain("1")
    expect(await Bun.file(file).text()).toBe(catalog({ "a.title": "OpenCode", "a.kept": "OpenCode Go", "a.note": "plain" }))

    const write = Bun.spawnSync([process.execPath, script, "--write", target])
    expect(write.exitCode).toBe(0)
    expect(await Bun.file(file).text()).toBe(catalog({ "a.title": "myopenbuild", "a.kept": "OpenCode Go", "a.note": "plain" }))

    const again = Bun.spawnSync([process.execPath, script, "--write", target])
    expect(again.exitCode).toBe(0)
    expect(again.stdout.toString()).toContain("0")
    expect(await Bun.file(file).text()).toBe(catalog({ "a.title": "myopenbuild", "a.kept": "OpenCode Go", "a.note": "plain" }))

    await rm(dir, { recursive: true, force: true })
    // Three real CLI subprocess spawns (dry-run, write, idempotent re-write); cold bun boots are slow on Windows CI.
  }, 15_000)
})
