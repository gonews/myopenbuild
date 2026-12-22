#!/usr/bin/env bun
// Fork release pipeline entry (两源分发设计 §2, 单机一条龙). Turns build output into the feed
// directory (deployed with the site repo) plus the immutable OSS installer tree. Subcommands:
//
//   plan   <tag>                       print the release plan JSON
//   feed   --tag <tag> --out <dir> --desktop <dir>... [--sequence <n>] [--prev-manifest <file>]
//          [--key-file <path> | --key-env <VAR>] [--binary-origin <url>] [--manifest-base <file>]
//                                     hash artifacts, sign via rune-update-sign, write the unified
//                                     desktop manifest, site manifest, changelog.json, CLI api JSON
//                                     and release.json under <dir>
//   npm    --tag <tag> [--publish]     (unchanged)
//   npm-visible --tag <tag> [--package <name>]  (unchanged)
//   upload --out <dir> [--publish]     ossutil upload of releases/<version>/ + engines/ (dry default)
//   verify --tag <tag> --out <dir> [--binary-origin <url>] [--site-origin <url>]
//   engine-mirror --out <dir> [--channel latest|dev] [--artifact browser-engine|office-engine|both]
//          [--platforms windows-x64,...] [--binary-origin <url>]
//                                     mirror upstream engine archives + feeds (script/mb/engine.ts)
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
  buildManifestChannel,
  classifyDesktopAsset,
  cliApiPath,
  desktopFeedPath,
  nextSequence,
  releaseDir,
  toUnifiedEnvelope,
  wireChannel,
  type FeedConfig,
  type ReleaseFile,
  type UnifiedManifest,
} from "./feed"
import { engineMirror } from "./engine"
import { planRelease } from "./plan"

const repoRoot = path.resolve(import.meta.dir, "../..")
const CLI_PACKAGE = "myopenbuild"
const BUCKET = process.env.MB_OSS_BUCKET ?? "oss://myopenbuild"
const ENDPOINT = process.env.MB_OSS_ENDPOINT ?? "oss-cn-beijing.aliyuncs.com"
const REGION = process.env.MB_OSS_REGION ?? ENDPOINT.replace(/^oss-/, "").replace(/\.aliyuncs\.com$/, "")
/** Public host of the installer blobs (两源设计 §2). Derived from the bucket so switching buckets
 *  needs no edit; MB_BINARY_ORIGIN overrides (e.g. a CDN custom domain after ICP filing). */
const BINARY_ORIGIN = process.env.MB_BINARY_ORIGIN ?? `https://${BUCKET.replace(/^oss:\/\//, "")}.${ENDPOINT}`
/** The pinned rune-update-sign binary (built inside the pinned rune checkout, contract §5).
 *  MB_RUNE_UPDATE_SIGN overrides; default resolves on PATH. Never hardcode machine paths. */
const SIGN_BIN = process.env.MB_RUNE_UPDATE_SIGN ?? "rune-update-sign"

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
    if (["--tag", "--out", "--site-origin", "--binary-origin", "--manifest-base", "--package", "--sequence", "--prev-manifest", "--key-file", "--key-env", "--channel", "--artifact", "--platforms"].includes(token)) flags.set(token.slice(2), value())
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

async function hashFile(file: string): Promise<{ sha256: string }> {
  const digest = createHash("sha256")
  await new Promise<void>((resolve, reject) => {
    createReadStream(file)
      .on("data", (chunk) => digest.update(chunk))
      .on("end", resolve)
      .on("error", reject)
  })
  return { sha256: digest.digest("hex") }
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

/** Resolves the signing key arguments: explicit flags win, then env defaults. The seed never
 *  lives in the repo (contract §5). */
function signingKeyArgs(flags: Map<string, string | true>): string[] {
  const file = flags.get("key-file") as string | undefined
  const env = flags.get("key-env") as string | undefined
  if (file && env) die("--key-file and --key-env are mutually exclusive")
  if (file) return ["--key-file", path.resolve(file)]
  if (env) return ["--key-env", env]
  if (process.env.MB_UPDATE_KEY_FILE) return ["--key-file", process.env.MB_UPDATE_KEY_FILE]
  if (process.env.MB_UPDATE_KEY) return ["--key-env", "MB_UPDATE_KEY"]
  return die("feed needs a signing key: --key-file <path> or --key-env <VAR> (or MB_UPDATE_KEY_FILE / MB_UPDATE_KEY)")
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
      if (!classifyDesktopAsset(name)) continue
      if (!name.startsWith(`myopenbuild-${plan.version}-`)) die(`${name} does not carry the plan version ${plan.version}`)
      const source = path.join(dir, name)
      const [info, digests] = await Promise.all([stat(source), hashFile(source)])
      files.push({ name, source, size: info.size, sha256: digests.sha256 })
    }
  }
  if (files.length === 0) die(`no release artifacts found under ${desktopDirs.join(", ")}`)

  // Sequence: explicit flag > published manifest + 1 > 1 (contract §6). The published feed file
  // from the site repo (or a prior feed run) is the counter.
  const prevFile = args.flags.get("prev-manifest") as string | undefined
  const previous = prevFile ? (JSON.parse(await readFile(path.resolve(prevFile), "utf8")) as UnifiedManifest) : undefined
  const sequence = nextSequence(previous, args.flags.get("sequence") !== undefined ? Number(args.flags.get("sequence")) : undefined)

  // Sign via the pinned rune-update-sign tool (contract §5): it hashes each artifact, fills
  // size/sha256 and signs the 10-field payload. url is not signed, so the final binary-origin
  // URL is baked in here. --channel is the wire value and enters the signing payload.
  const wire = wireChannel(plan.channel)
  const signArgs = [
    "manifest",
    "--app", "myopenbuild",
    "--artifact", "desktop",
    "--channel", wire,
    "--version", plan.version,
    "--sequence", String(sequence),
    ...files.flatMap((file) => ["--target", `${classifyDesktopAsset(file.name)!.targetKey}=${file.source}@${cfg.binaryOrigin}${releaseDir(plan)}/${file.name}`]),
    ...signingKeyArgs(args.flags),
    "--notes", `myopenbuild ${plan.version}`,
  ]
  const signed = Bun.spawnSync([SIGN_BIN, ...signArgs], { stdout: "pipe", stderr: "inherit" })
  if (signed.exitCode !== 0) die(`rune-update-sign failed (exit ${signed.exitCode})`)
  const envelope = toUnifiedEnvelope(JSON.parse(signed.stdout.toString()) as Parameters<typeof toUnifiedEnvelope>[0], wire)

  const releasedAt = new Date().toISOString()
  const feedFile = path.join(outDir, desktopFeedPath(plan))
  const apiFile = path.join(outDir, cliApiPath(plan))
  await Promise.all([mkdir(path.dirname(feedFile), { recursive: true }), mkdir(path.dirname(apiFile), { recursive: true })])
  await writeFile(feedFile, JSON.stringify(envelope, null, 2) + "\n")
  console.log(`feed: ${path.relative(outDir, feedFile)} (${files.length} targets, sequence=${sequence}, channel=${wire})`)

  const changelogFile = path.join(repoRoot, "docs/fork/CHANGELOG-my.md")
  const changelog = buildChangelog(parseForkChangelog(await readFile(changelogFile, "utf8").catch(() => die(`missing ${changelogFile}`))))
  if (!changelog.releases.some((entry) => entry.tag === `v${plan.version}` || entry.tag === plan.version))
    die(`${changelogFile} has no section for ${plan.tag}`)
  await writeFile(path.join(outDir, "changelog.json"), JSON.stringify(changelog, null, 2) + "\n")

  const built = buildManifestChannel(plan, cfg, releasedAt, releasedAt, files)
  if (built.matched === 0) die("no artifact matched the manifest classifier")
  const baseFile = args.flags.get("manifest-base") as string | undefined
  const base = baseFile ? JSON.parse(await readFile(path.resolve(baseFile), "utf8")) : undefined
  const merged = base ? { ...built.manifest, channels: { ...base.channels, ...built.manifest.channels } } : built.manifest
  await writeFile(path.join(outDir, "manifest.json"), JSON.stringify(merged, null, 2) + "\n")
  await writeFile(apiFile, JSON.stringify(buildCliApi(plan, cfg), null, 2) + "\n")

  await writeFile(
    path.join(outDir, "release.json"),
    JSON.stringify({ plan, sequence, binaryOrigin: cfg.binaryOrigin, releases: files.map(({ name, source }) => ({ name, dir: path.dirname(source) })) }, null, 2) + "\n",
  )
  console.log(`feed: ${files.length} artifacts, ${built.matched} manifest assets, channel=${plan.channel} version=${plan.version}`)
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
  }
  // Engine mirrors are shared across app versions (design §5): idempotent -f re-copy of identical
  // bytes is safe; the .published guard above still protects the app release directory.
  const enginesDir = path.join(outDir, "engines")
  if (await exists(enginesDir)) {
    for (const artifact of await readdir(enginesDir)) {
      for (const version of await readdir(path.join(enginesDir, artifact))) {
        for (const name of await readdir(path.join(enginesDir, artifact, version))) {
          const source = path.join(enginesDir, artifact, version, name)
          await run(base.concat("cp", "-f", ...immutable, source, key(`engines/${artifact}/${version}/${name}`)))
        }
      }
    }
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
  // Feed files are static artifacts that ship inside the site deploy (两源设计 §5): their hard gate
  // is local existence; the remote GET is opt-in once the self-hosted server actually carries them.
  const wire = wireChannel(plan.channel)
  const feedFiles = ["manifest.json", "changelog.json", cliApiPath(plan), desktopFeedPath(plan)]
  for (const artifact of ["browser-engine", "office-engine"]) {
    const engineFeed = `update/api/${wire}/${artifact}/opencode`
    if (existsSync(path.join(outDir, engineFeed))) feedFiles.push(engineFeed)
  }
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
else if (command === "engine-mirror") {
  const outDir = path.resolve(required(args.flags, "out"))
  const channel = ((args.flags.get("channel") as string) ?? "latest") as "latest" | "dev"
  if (channel !== "latest" && channel !== "dev") die(`engine-mirror channel must be latest or dev, got ${channel}`)
  const artifactFlag = (args.flags.get("artifact") as string) ?? "both"
  const artifacts = artifactFlag === "both" ? ["browser-engine", "office-engine"] : [artifactFlag]
  for (const artifact of artifacts) if (artifact !== "browser-engine" && artifact !== "office-engine") die(`unknown engine artifact ${artifact}`)
  const platforms = ((args.flags.get("platforms") as string) ?? "").split(",").map((s) => s.trim()).filter(Boolean)
  await engineMirror({
    channel,
    artifacts,
    platforms: platforms.length ? platforms : ["windows-x64", "windows-arm64", "macos-arm64", "macos-x64", "linux-x64", "linux-arm64"],
    outDir,
    binaryOrigin: ((args.flags.get("binary-origin") as string) || BINARY_ORIGIN).replace(/\/+$/, ""),
  }).catch((error: Error) => die(error.message))
}
else die(`unknown command ${command ?? "(none)"}: expected plan|feed|npm|npm-visible|upload|verify|engine-mirror`)
