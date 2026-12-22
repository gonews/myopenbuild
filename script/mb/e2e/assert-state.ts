#!/usr/bin/env bun
// Reads the updater's persisted state from the scratch storage database (strictly read-only).
// Usage: bun assert-state.ts <opencode.sqlite> [key]
import { Database } from "bun:sqlite"

const file = process.argv[2]
if (!file) {
  console.error("usage: bun assert-state.ts <opencode.sqlite> [key]")
  process.exit(1)
}
const db = new Database(file, { readonly: true })
const rows = db.query("SELECT key, value FROM state WHERE name = 'plugin.updater'").all() as Array<{ key: string; value: string }>
// The value column holds JSON text (storage::set_json writes value.to_string()): ready is a
// JSON string, the sequence keys JSON objects. Parse each entry back into its real value.
const state = Object.fromEntries(rows.map((row) => [row.key, JSON.parse(row.value)]))
const key = process.argv[3]
console.log(JSON.stringify(key ? { [key]: state[key] } : state, null, 2))
db.close()
