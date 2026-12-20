import type { BunPlugin } from "bun"
import { brandFiles, transformBrandSource } from "./shared"

type SolidTransform = (code: string, filename: string) => Promise<string>

let solid: SolidTransform | undefined

/**
 * Bun build plugin that rebrands display strings in CLI/TUI sources during bundling.
 *
 * Bun's onLoad is first-match-wins and the solid plugin claims every .tsx file, so this plugin
 * must be registered BEFORE it. Plain .ts sources are branded directly; .tsx sources run
 * through the same solid transform first and are branded as JavaScript, which is also where
 * JSX text nodes become string literals. Files the transform does not change return undefined
 * so the solid plugin handles them exactly as it would without this plugin present.
 */
export function brandTransform(): BunPlugin {
  return {
    name: "myopenbuild:brand",
    setup(builder) {
      builder.onLoad({ filter: /\.(ts|tsx)$/ }, async (args) => {
        if (!brandFiles(args.path)) return undefined
        if (args.path.endsWith(".tsx")) {
          solid ??= await loadSolidTransform(args.path)
          const compiled = await solid(await Bun.file(args.path).text(), args.path)
          const next = transformBrandSource(compiled)
          return next === compiled ? undefined : { contents: next, loader: "js" }
        }
        const code = await Bun.file(args.path).text()
        const next = transformBrandSource(code)
        return next === code ? undefined : { contents: next, loader: "ts" }
      })
    },
  }
}

/**
 * The solid transform lives next to `@opentui/solid`'s bun-plugin entry, which is only
 * resolvable from the workspace packages (not from `script/`), so it is resolved relative to
 * the file being transformed and imported by file URL.
 */
async function loadSolidTransform(from: string): Promise<SolidTransform> {
  const { createRequire } = await import("node:module")
  const plugin = createRequire(from).resolve("@opentui/solid/bun-plugin")
  const file = Bun.pathToFileURL(plugin.replace(/solid-plugin\.(?:node\.)?js$/, "solid-transform.js")).href
  const module: { transformSolidSource(code: string, options: { filename: string; moduleName: string }): Promise<string> } =
    await import(file)
  return (code, filename) => module.transformSolidSource(code, { filename, moduleName: "@opentui/solid" })
}
