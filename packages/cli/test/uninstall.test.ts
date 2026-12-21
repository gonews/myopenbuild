import { expect, test } from "bun:test"
import { cleanShellConfig } from "../src/commands/handlers/uninstall"

// The installer writes a `# myopenbuild` marker above the PATH entry; older installs wrote
// `# opencode`. Uninstall strips the entry and whichever marker introduced it, leaving the
// rest of the shell config untouched.
const entry = `export PATH="$HOME/.opencode/bin:$PATH"`
const fishEntry = `fish_add_path $HOME/.opencode/bin`

test("cleanShellConfig removes the PATH entry and its myopenbuild marker", () => {
  const content = ["# unrelated comment", `# myopenbuild`, entry, `alias ll="ls -l"`].join("\n")
  expect(cleanShellConfig(content)).toBe(["# unrelated comment", `alias ll="ls -l"`].join("\n"))
})

test("cleanShellConfig removes the PATH entry and its legacy opencode marker", () => {
  const content = [`# opencode`, entry, `alias ll="ls -l"`].join("\n")
  expect(cleanShellConfig(content)).toBe(`alias ll="ls -l"`)
})

test("cleanShellConfig removes a fish PATH entry and its marker", () => {
  const content = [`# myopenbuild`, fishEntry].join("\n")
  expect(cleanShellConfig(content)).toBe("")
})

test("cleanShellConfig removes an unmarked PATH entry", () => {
  const content = [`alias ll="ls -l"`, entry].join("\n")
  expect(cleanShellConfig(content)).toBe(`alias ll="ls -l"`)
})

test("cleanShellConfig keeps unrelated lines and markers that introduce no entry", () => {
  const content = [
    `# opencode`,
    `# myopenbuild`,
    `export PATH="$HOME/.local/bin:$PATH"`,
    `export EDITOR=vim`,
    `# opencode settings below`,
    `set -g theme_color_scheme dark`,
  ].join("\n")
  expect(cleanShellConfig(content)).toBe(content)
})

test("cleanShellConfig keeps a marker whose next line is not a PATH entry", () => {
  const content = [`# myopenbuild`, `export EDITOR=vim`, entry].join("\n")
  expect(cleanShellConfig(content)).toBe([`# myopenbuild`, `export EDITOR=vim`].join("\n"))
})
