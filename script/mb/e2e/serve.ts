#!/usr/bin/env bun
// Static test-site server for the local update E2E: serves a feed tree on loopback and logs
// every request (the request log is E2E evidence: manifest GET with current=, payload GETs).
import path from "node:path"

const root = process.argv[2]
const port = Number(process.argv[3] ?? 47990)
if (!root) {
  console.error("usage: bun serve.ts <feed-root> [port]")
  process.exit(1)
}
const server = Bun.serve({
  port,
  hostname: "127.0.0.1",
  async fetch(req) {
    const url = new URL(req.url)
    const file = Bun.file(path.join(root, decodeURIComponent(url.pathname)))
    const found = await file.exists()
    console.log(`${new Date().toISOString()} ${req.method} ${url.pathname}${url.search} -> ${found ? 200 : 404}`)
    if (!found) return new Response("not found", { status: 404 })
    return new Response(file)
  },
})
console.log(`test site: http://127.0.0.1:${server.port} root=${root}`)
