#!/usr/bin/env bun
// Reads the updater's persisted state from the scratch storage database. The app holds
// PRAGMA locking_mode = EXCLUSIVE until it exits (opencode-storage native/boot/sqlite.rs), so
// reading the live file is always SQLITE_BUSY: snapshot the db + -wal into a temp dir and read
// the copy (a fresh -shm is rebuilt on open; the live database is never opened). A torn
// snapshot (copy mid-write) fails loudly and the caller retries on its next poll.
// Usage: bun assert-state.ts <opencode.sqlite> [key]
import { Database } from "bun:sqlite"
import { copyFileSync, existsSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

const file = process.argv[2]
if (!file) {
  console.error("usage: bun assert-state.ts <opencode.sqlite> [key]")
  process.exit(1)
}
const dir = mkdtempSync(path.join(tmpdir(), "mb-state-"))
try {
  const copy = path.join(dir, "opencode.sqlite")
  copyFileSync(file, copy)
  if (existsSync(`${file}-wal`)) copyFileSync(`${file}-wal`, `${copy}-wal`)
  // Read-write open on the disposable copy lets SQLite recover the WAL; the live DB is untouched.
  const db = new Database(copy)
  const rows = db.query("SELECT key, value FROM state WHERE name = 'plugin.updater'").all() as Array<{ key: string; value: string }>
  // The value column holds JSON text (storage::set_json writes value.to_string()): ready is a
  // JSON string, the sequence keys JSON objects. Parse each entry back into its real value.
  const state = Object.fromEntries(rows.map((row) => [row.key, JSON.parse(row.value)]))
  const key = process.argv[3]
  console.log(JSON.stringify(key ? { [key]: state[key] } : state, null, 2))
  db.close()
} finally {
  rmSync(dir, { recursive: true, force: true })
}
