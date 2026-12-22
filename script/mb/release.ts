#!/usr/bin/env bun
// Fork release pipeline entry (两源分发设计 §2, 单机一条龙). Turns build output into the feed
// directory (deployed with the site repo) plus the immutable OSS installer tree. Subcommands:
//
//   plan   <tag>                       print the release plan JSON
//   feed   --tag <tag> --out <dir> --desktop <dir>... [--manifest-base <file>] [--binary-origin <url>]
//                                     hash installers, write update feeds whose installer URLs point
//                                     at the OSS bucket domain, the site manifest, changelog.json,
//                                     the CLI api JSON and release.json (upload/verify input) under <dir>
//   npm    --tag <tag> [--publish]     npm publish orchestration: leaf packages first, wrappers
//                                     last; NPM_REGISTRY overrides the registry; dry by default
//   npm-visible --tag <tag> [--package <name>]
//                                     poll NPM_REGISTRY (default: the npmmirror mirror) until the
//                                     plan version resolves — visibility aid after npm --publish
//   upload --out <dir> [--publish]     ossutil upload of releases/<version>/ (installers + blockmaps
//                                     + .published marker) to the OSS bucket; dry by default
//   verify --tag <tag> --out <dir> [--binary-origin <url>] [--site-origin <url>]
//                                     feed files exist in <dir> and the first installer GETs on the
//                                     binary origin; --site-origin additionally GETs every feed file
//                                     on the self-hosted site (once the manual deploy has run)
//
// One machine owns the release (两源设计 §1, 方案 1): build → feed → upload --publish →
// npm --publish → copy <out> into myopenbuild-site public/ + deploy the site → push the tag
// (Flow runs gates only). Rehearse with no cloud or credentials: feed on any build output,
// then upload shows the plan.
/* eslint-disable no-console */

import { createHash } from "node:crypto"
import { createReadStream, existsSync } from "node:fs"
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises"
import path from "node:path"
import { buildChangelog, parseForkChangelog } from "./changelog"
import {
  buildCliApi,
  buildDesktopYml,
  buildManifestChannel,
  classifyDesktopAsset,
  desktopFeedFile,
  releaseDir,
  stringifyDesktopYml,
  type FeedConfig,
  type ReleaseFile,
} from "./feed"
import { planRelease } from "./plan"

const repoRoot = path.resolve(import.meta.dir, "../..")
const CLI_PACKAGE = "myopenbuild"
const BUCKET = process.env.MB_OSS_BUCKET ?? "oss://myopenbuild"
const ENDPOINT = process.env.MB_OSS_ENDPOINT ?? "oss-cn-beijing.aliyuncs.com"
const REGION = process.env.MB_OSS_REGION ?? ENDPOINT.replace(/^oss-/, "").replace(/\.aliyuncs\.com$/, "")
/** Public host of the installer blobs (两源设计 §2). Derived from the bucket so switching buckets
 *  needs no edit; MB_BINARY_ORIGIN overrides (e.g. a CDN custom domain after ICP filing). */
const BINARY_ORIGIN = process.env.MB_BINARY_ORIGIN ?? `https://${BUCKET.replace(/^oss:\/\//, "")}.${ENDPOINT}`

interface Args {
  flags: Map<string, string | true>
  positions: string[]
}

function parseArgs(argv: string[]): Args {
  const flags = new Map<string, string | true>()
  const positions: string[] = []
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]!
    const value = () => {
      const next = argv[++i]
      return next ?? die(`${token} needs a value`)
    }
    if (token === "--tag" || token === "--out" || token === "--site-origin" || token === "--binary-origin" || token === "--manifest-base" || token === "--package") flags.set(token.slice(2), value())
    else if (token === "--desktop") flags.set(`desktop:${value()}`, true)
    else if (token === "--publish") flags.set("publish", true)
    else if (token.startsWith("--")) die(`unknown flag ${token}`)
    else positions.push(token)
  }
  return { flags, positions }
}

function required(flags: Map<string, string | true>, name: string): string {
  return (flags.get(name) as string) ?? die(`this command needs --${name}`)
}

function die(message: string): never {
  console.error(`mb release: ${message}`)
  process.exit(1)
}

async function hashFile(file: string): Promise<{ sha256: string; sha512: string }> {
  const digests = { sha256: createHash("sha256"), sha512: createHash("sha512") }
  await new Promise<void>((resolve, reject) => {
    createReadStream(file)
      .on("data", (chunk) => Object.values(digests).forEach((hash) => hash.update(chunk)))
      .on("end", resolve)
      .on("error", reject)
  })
  return { sha256: digests.sha256.digest("hex"), sha512: digests.sha512.digest("base64") }
}

async function exists(file: string) {
  return stat(file).then(
    () => true,
    () => false,
  )
}

// ------------------------------------------------------------------- feed

interface Collected extends ReleaseFile {
  /** Absolute path of the installer on disk, recorded for the upload stage. */
  source: string
}

async function feed(args: Args) {
  const plan = planRelease(required(args.flags, "tag"))
  const outDir = path.resolve(required(args.flags, "out"))
  const cfg: FeedConfig = {
    binaryOrigin: ((args.flags.get("binary-origin") as string) || BINARY_ORIGIN).replace(/\/+$/, ""),
    cliPackage: CLI_PACKAGE,
  }
  const desktopDirs = [...args.flags.keys()].filter((key) => key.startsWith("desktop:")).map((key) => path.resolve(key.slice("desktop:".length)))
  if (desktopDirs.length === 0) die("feed needs at least one --desktop <dir>")

  const files: Collected[] = []
  for (const dir of desktopDirs) {
    for (const name of await readdir(dir).catch(() => die(`missing ${dir}`))) {
      if (name.endsWith(".blockmap") || desktopFeedFile(name) === undefined) continue
      const source = path.join(dir, name)
      const [info, digests] = await Promise.all([stat(source), hashFile(source)])
      const blockmapName = `${name}.blockmap`
      const blockmap = await exists(path.join(dir, blockmapName)) ? await stat(path.join(dir, blockmapName)) : undefined
      files.push({
        name,
        source,
        size: info.size,
        sha256: digests.sha256,
        sha512: digests.sha512,
        ...(blockmap ? { blockmap: { name: blockmapName, size: blockmap.size } } : {}),
      })
    }
  }
  if (files.length === 0) die(`no desktop installers found under ${desktopDirs.join(", ")}`)

  const releasedAt = new Date().toISOString()
  const feedDir = path.join(outDir, "update", "desktop", plan.feed)
  // The CLI channel vocabulary is dev|beta|latest, with latest ≡ stable (design §3 决定 6).
  const apiDir = path.join(outDir, "update", "api", plan.channel === "stable" ? "latest" : plan.channel, "cli")
  await Promise.all([mkdir(feedDir, { recursive: true }), mkdir(apiDir, { recursive: true })])

  const groups = new Map<string, ReleaseFile[]>()
  for (const file of files) {
    const name = desktopFeedFile(file.name)!
    groups.set(name, [...(groups.get(name) ?? []), file])
  }
  for (const [name, group] of groups) {
    const target = path.join(feedDir, name)
    await writeFile(target, stringifyDesktopYml(buildDesktopYml(plan, cfg, releasedAt, group)))
    console.log(`feed: ${path.relative(outDir, target)} (${group.length} installer${group.length > 1 ? "s" : ""})`)
  }

  const changelogFile = path.join(repoRoot, "docs/fork/CHANGELOG-my.md")
  const changelog = buildChangelog(parseForkChangelog(await readFile(changelogFile, "utf8").catch(() => die(`missing ${changelogFile}`))))
  if (!changelog.releases.some((entry) => entry.tag === `v${plan.version}` || entry.tag === plan.version))
    die(`${changelogFile} has no section for ${plan.tag}`)
  await writeFile(path.join(outDir, "changelog.json"), JSON.stringify(changelog, null, 2) + "\n")

  const built = buildManifestChannel(plan, cfg, releasedAt, releasedAt, files, (file) => classifyDesktopAsset(file.name))
  if (built.matched === 0) die("no installer matched the manifest classifier")
  const baseFile = args.flags.get("manifest-base") as string | undefined
  const base = baseFile ? JSON.parse(await readFile(path.resolve(baseFile), "utf8")) : undefined
  const merged = base
    ? { ...built.manifest, channels: { ...base.channels, ...built.manifest.channels } }
    : built.manifest
  if (merged.channels.stable && merged.channels.beta?.version === merged.channels.stable.version)
    console.log("feed: note, beta channel carries the same version as stable; consider bumping")
  await writeFile(path.join(outDir, "manifest.json"), JSON.stringify(merged, null, 2) + "\n")
  await writeFile(path.join(apiDir, "npm"), JSON.stringify(buildCliApi(plan, cfg), null, 2) + "\n")

  await writeFile(
    path.join(outDir, "release.json"),
    JSON.stringify({ plan, binaryOrigin: cfg.binaryOrigin, releases: files.map(({ name, source }) => ({ name, dir: path.dirname(source) })) }, null, 2) + "\n",
  )
  console.log(`feed: ${files.length} installers, ${built.matched} manifest assets, channel=${plan.channel} version=${plan.version}`)
}

// -------------------------------------------------------------------- npm

/** The package name recorded inside a tarball's package/package.json. Relative to `dir`:
 * GNU tar reads a Windows `D:\path` as remote host "D:" (and `--force-local` is not a bsdtar option). */
function tarballName(dir: string, tarball: string): string {
  const proc = Bun.spawnSync(["tar", "-xOzf", tarball, "package/package.json"], { cwd: dir })
  if (proc.exitCode !== 0) die(`cannot read package/package.json from ${tarball}`)
  return JSON.parse(proc.stdout.toString()).name
}

async function npm(args: Args) {
  const plan = planRelease(required(args.flags, "tag"))
  if (!plan.publishNpm) return console.log(`npm: channel ${plan.channel} skips npm publishing`)
  const dist = path.join(repoRoot, "dist/npm") // pack.ts (npmDir) writes tarballs to the repo root, not the package dir
  const registry = process.env.NPM_REGISTRY ?? "https://registry.npmjs.org"
  const dry = args.flags.get("publish") !== true
  const tarballs = (await readdir(dist).catch(() => die(`missing ${dist}; pack the CLI first`))).filter((name) => name.endsWith(".tgz"))
  if (tarballs.length === 0) die(`no tarballs in ${dist}`)

  const names = tarballs.map((tarball) => ({ tarball, name: tarballName(dist, tarball) }))
  const isWrapper = (name: string) => name === CLI_PACKAGE || name === `${CLI_PACKAGE}-node`
  const leafs = names.filter((entry) => !isWrapper(entry.name))
  const wrappers = names.filter((entry) => isWrapper(entry.name))
  if (wrappers.length === 0) die(`no ${CLI_PACKAGE} wrapper tarball in ${dist}`)

  const publish = async (entry: { tarball: string; name: string }) => {
    const command = [
      "npm",
      "publish",
      ...(dry ? ["--dry-run"] : []),
      "--tag",
      plan.npmTag,
      "--access",
      "public",
      "--registry",
      registry,
      path.join(dist, entry.tarball),
    ]
    console.log(`npm: ${dry ? "[dry] " : ""}${entry.name} <- ${entry.tarball}`)
    if (dry) return
    if ((await Bun.spawn(command, { stdout: "inherit", stderr: "inherit" }).exited) !== 0) die(`npm publish failed for ${entry.name}`)
  }

  // Wrappers resolve their platform packages at install time, so they must land last (upstream
  // publish-npm.sh protocol). Skipped in dry mode because --dry-run never mutates the registry.
  for (const leaf of leafs) await publish(leaf)
  if (!dry) await waitForRegistry(registry, leafs.map((entry) => entry.name))
  for (const wrapper of wrappers) await publish(wrapper)
  console.log(`npm: ${dry ? "[dry] planned" : "published"} ${names.length} packages via ${registry} (dist-tag ${plan.npmTag})`)
}

/** Poll the registry until every leaf package answers, so wrapper postinstalls cannot ETARGET. */
async function waitForRegistry(registry: string, packages: string[]) {
  const deadline = Date.now() + 10 * 60_000
  const pending = new Set(packages)
  while (pending.size) {
    if (Date.now() > deadline) die(`packages never became visible: ${[...pending].join(", ")}`)
    for (const name of [...pending]) {
      const response = await fetch(`${registry.replace(/\/+$/, "")}/${encodeURIComponent(name)}/latest`).catch(() => undefined)
      if (response?.ok) pending.delete(name)
    }
    if (pending.size) await Bun.sleep(5_000)
  }
}

// ----------------------------------------------------------------- oss plumbing

/** ossutil invoker bound to the bucket/endpoint/region and optional credentials. dry prints instead of running. */
function makeOss(dry: boolean) {
  const ossutil = process.env.MB_OSSUTIL ?? "ossutil"
  const credentials =
    process.env.OSS_AK_ID && process.env.OSS_AK_SECRET ? ["-i", process.env.OSS_AK_ID, "-k", process.env.OSS_AK_SECRET] : []
  const base = [ossutil, "-e", ENDPOINT, "--region", REGION, ...credentials]
  const key = (object: string) => `${BUCKET}/${object}`
  const run = async (argv: string[], capture = false) => {
    if (dry) {
      const secrets = new Set(["-i", "-k"])
      console.log(`[dry] ${argv.map((token, index) => (index > 0 && secrets.has(argv[index - 1]!) ? "***" : token)).join(" ")}`)
      return ""
    }
    const proc = Bun.spawnSync(argv, { stdout: capture ? "pipe" : "inherit" })
    if (proc.exitCode !== 0) die(`${argv[0]} failed (exit ${proc.exitCode})`)
    return capture ? (proc.stdout?.toString() ?? "") : ""
  }
  return { base, key, run }
}

// Object-level cache header for the bucket (no CDN in front of it today; any future edge may
// extend but never shrink this): versioned installer bytes are immutable forever. Feeds are no
// longer OSS objects — their no-cache lives in the site server's nginx rules (两源设计 §5).
const immutable = ["--cache-control", "public,max-age=31536000,immutable"]

// ---------------------------------------------------------- npm visibility gate (after local publish)

/**
 * Poll a read-only registry mirror (default npmmirror) until the published version resolves — a
 * visibility aid after the local `npm --publish` landed, checked without needing npmjs egress
 * from wherever it runs.
 */
async function npmVisible(args: Args) {
  const plan = planRelease(required(args.flags, "tag"))
  const registry = (process.env.NPM_REGISTRY ?? "https://registry.npmmirror.com").replace(/\/+$/, "")
  const packages = ((args.flags.get("package") as string) ?? CLI_PACKAGE).split(",").map((s) => s.trim()).filter(Boolean)
  const deadline = Date.now() + 15 * 60_000
  const pending = new Set(packages)
  while (pending.size) {
    if (Date.now() > deadline) die(`npm-visible: timed out on ${registry} for ${[...pending].join(", ")}`)
    for (const name of [...pending]) {
      const response = await fetch(`${registry}/${encodeURIComponent(name)}/${encodeURIComponent(plan.version)}`, { cache: "no-store" }).catch(() => undefined)
      if (response?.ok) {
        pending.delete(name)
        console.log(`npm-visible: ${name}@${plan.version} on ${registry}`)
      }
    }
    if (pending.size) await Bun.sleep(15_000)
  }
}

// ----------------------------------------------------------------- upload

async function upload(args: Args) {
  const outDir = path.resolve(required(args.flags, "out"))
  const release = JSON.parse(await readFile(path.join(outDir, "release.json"), "utf8")) as {
    plan: { version: string }
    releases: Array<{ name: string; dir: string }>
  }
  const dry = args.flags.get("publish") !== true
  const { base, key, run } = makeOss(dry)

  // The immutable version directory (两源设计 §2): installer bytes only — feeds are no longer OSS
  // objects, they ship inside the site deploy. The guard is the .published marker rather than the
  // directory's existence: the release RAM key has no delete permission, so a retry after a
  // *partial* upload failure must be allowed to re-copy the identical bytes instead of forcing a
  // version bump. A finished release still refuses to move.
  const dir = `releases/${release.plan.version}`
  const probe = async (object: string) => {
    if (dry) return false
    const proc = Bun.spawnSync(base.concat("stat", key(object)), { stdout: "pipe", stderr: "pipe" })
    return proc.exitCode === 0
  }
  if (await probe(`${dir}/.published`)) die(`${dir}/.published exists: ${release.plan.version} is already published — bump the version or redeploy the site with an older feed`)
  for (const file of release.releases) {
    const source = path.join(file.dir, file.name)
    await run(base.concat("cp", "-f", ...immutable, source, key(`${dir}/${file.name}`)))
    if (await exists(`${source}.blockmap`)) await run(base.concat("cp", "-f", ...immutable, `${source}.blockmap`, key(`${dir}/${file.name}.blockmap`)))
  }
  // Completion marker last: its presence is what makes this version "published" to the guard above.
  const marker = path.join(outDir, ".published")
  if (!dry) await writeFile(marker, `${release.plan.version} ${new Date().toISOString()}\n`)
  await run(base.concat("cp", "-f", ...immutable, marker, key(`${dir}/.published`)))
  console.log(`upload: ${dry ? "[dry] planned" : "done"} against ${BUCKET} (${ENDPOINT}, region ${REGION})`)
  if (!dry) console.log(`upload: next copy the feed dir ${outDir} into the site repo public/ (manifest.json, changelog.json, update/), build and deploy the site, then verify`)
}

// ----------------------------------------------------------------- verify

async function verify(args: Args) {
  const plan = planRelease(required(args.flags, "tag"))
  const outDir = path.resolve(required(args.flags, "out"))
  const release = JSON.parse(await readFile(path.join(outDir, "release.json"), "utf8")) as {
    releases: Array<{ name: string }>
    binaryOrigin?: string
  }
  const binaryOrigin = (((args.flags.get("binary-origin") as string) || release.binaryOrigin || BINARY_ORIGIN) as string).replace(/\/+$/, "")
  const api = plan.channel === "stable" ? "latest" : plan.channel
  // Feed files are static artifacts that ship inside the site deploy (两源设计 §5): their hard gate
  // is local existence; the remote GET is opt-in once the self-hosted server actually carries them.
  const feedFiles = ["manifest.json", "changelog.json", `update/api/${api}/cli/npm`].concat(
    ["latest.yml", "latest-mac.yml", "latest-linux.yml", "latest-linux-arm64.yml"]
      .filter((name) => existsSync(path.join(outDir, "update/desktop", plan.feed, name)))
      .map((name) => `update/desktop/${plan.feed}/${name}`),
  )
  for (const file of feedFiles) if (!existsSync(path.join(outDir, file))) die(`verify: feed file missing: ${file}`)
  const urls = [`${binaryOrigin}${releaseDir(plan)}/${release.releases[0]?.name ?? die("release.json lists no installers")}`]
  const site = args.flags.get("site-origin")
  if (typeof site === "string") urls.push(...feedFiles.map((file) => `${site.replace(/\/+$/, "")}/${file}`))
  for (const url of urls) {
    const response = await fetch(url, { cache: "no-store" }).catch((error: Error) => die(`verify: GET ${url} -> ${error.message}`))
    if (!response.ok) die(`verify: GET ${url} -> ${response.status}`)
    console.log(`verify: GET ${url} -> ${response.status}`)
  }
  console.log(`verify: ${feedFiles.length} feed files present in ${outDir}; installers served from ${binaryOrigin}${typeof site === "string" ? "; site feed GETs green" : " (pass --site-origin to check the deployed site)"}`)
}

// ------------------------------------------------------------------- main

const [, , command, ...rest] = process.argv
const args = parseArgs(rest)
if (command === "plan") console.log(JSON.stringify(planRelease(args.positions[0] ?? die("plan needs a tag argument")), null, 2))
else if (command === "feed") await feed(args)
else if (command === "npm") await npm(args)
else if (command === "npm-visible") await npmVisible(args)
else if (command === "upload") await upload(args)
else if (command === "verify") await verify(args)
else die(`unknown command ${command ?? "(none)"}: expected plan|feed|npm|npm-visible|upload|verify`)
