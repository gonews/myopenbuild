# Rune 升级 Phase 3 — 更新链 + 引擎镜像 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 fork 的桌面更新链从 electron-updater yml 换代到 rune_update unified API（Ed25519 签名信任锚），并把上游浏览器/Office 引擎镜像到自建源，本地测试站跑通更新 E2E。

**Architecture:** script/mb 纯函数重写（plan/feed/engine）+ release.ts 编排调用钉版 `rune-update-sign` 签名（零 TS 依赖原则）；Rust 侧唯一 TrustPolicy 构造点替换为 fork 公钥 + Required + 单调 sequence，OS 发布者钉 Disabled（证书位预留）；引擎 SOURCE 常量 8 处改指 myopenbuild.com（路径保留上游 app slug `opencode`），引擎信任钉不动（镜像字节不动 → 上游 Authenticode 照样验）。E2E 在 scratch root + loopback 测试站全隔离运行。

**Tech Stack:** Bun TypeScript（script/mb，bun:test TDD）、Rust（desktop workspace，无自动化测试——构建即验证）、钉版 rune-update-sign（Ed25519）、pwsh（E2E 编排）、bun:sqlite（状态断言）、UIA（浏览器面板驱动）。

---

## 执行协议（控制器与 subagent）

- 每任务 fresh implementer subagent：**任务文本完整内联进 prompt**（implementer 绝不读本计划文件）；只读 spec review subagent 复核；必要时修复轮（原 implementer 续会话）；小机械修复控制器 inline。
- 绝不并行 implementer。控制器记账：本计划勾选 + 执行记录 + `docs/fork/registry.md` 外科手术点 + docs commit。
- 用户已授权 Phase 3–5 连续执行，无每任务确认；仅在不可逆/公开动作（推真实 tag、发布 OSS/npm、`merge -s ours main`、force-push）前停下标记。
- 中文沟通。

## 权威源与关键事实

- **契约真源**：`docs/fork/rune-feed-contract.md`（钉版 rune rev `0e644dd` 提取）；设计 §4–6：`docs/superpowers/specs/2026-12-20-rune-upgrade-design.md` L105-226；交接简报：Phase 2 计划 L1606-1660。
- **钉版语义权威**：`C:\Users\Administrator\.cargo\git\checkouts\rune-c9b805e9ed8a3730\0e644dd\crates\rune-update\src\`。`rune-update-sign.exe` 已构建于该 checkout 的 `target\debug\`（**构建必须在 checkout 目录内**，desktop workspace 内构建报 features 错误——T7 修正契约 §5）。
- **Git**：branch `rune-upgrade`，HEAD `8bd6fb6509`（Phase 2 闭合），树洁净。main 取回基线 `origin/main`。
- **环境**：cargo 仅在 `C:\Users\Administrator\.rustup\toolchains\1.99.1-x86_64-pc-windows-msvc\bin`（PATH prepend）；bun prepend `D:\Application\nvm\v24.22.3\node_modules\bun\bin`；cargo 构建 `$env:TMP/TEMP="D:\tmp"`；cargo cwd=`packages/desktop`（rune-update-sign 构建例外 cwd=钉版 checkout）；测试仅从包目录（`cd script/mb; bun test`）；长构建 background+输出文件不 poll。
- **红线**：dev2（`D:\Application\myopenbuild\dev2`，2.5.1-my.3）CLI 常驻服务 pid 10136 绝不可杀；fork 数据目录绝不删；绝不启动非隔离 desktop GUI（隔离 = `RUNE_DIRS_ROOT` scratch + `OPENCODE_DESKTOP_ISOLATED_SERVER=1` + 限时杀）；`--version` headless 安全；生成物（crates/brand/lib.rs）绝不手改；**入库脚本/代码禁个人路径字面量**（private-strings 护栏匹配 `C:\Users\<name>` 含 Administrator；用 `$env:USERPROFILE`/`$env:TEMP` 派生）。本计划文档（.md）不受该护栏扫描，可写机器事实。
- **brand check 不扫 `script/`**（check.ts targets 仅 packages/dist）→ script/mb 取回的上游字符串安全。Rust 源码只扫字符串字面量（注释豁免）。
- **E2E 安全依据（已核验到行）**：
  - `win_install::refresh`（win_install/mod.rs L348-352）对**未注册 root 是 no-op** → fork `on_post_publish_refresh` 钩子（windows.rs L66-71）走该路径 → apply 零注册表写入。
  - `RUNE_DIRS_ROOT` 布局 `<root>/{config,data,cache,state,logs}/<id>`（rune-core dirs.rs L24-28）；rooted 时 id=`myopenbuild`（dirs.rs L36-47）；scheme 修复在 rooted 下跳过（win_install/mod.rs L401-409）。
  - debug + `OPENCODE_RUNE_UPDATE_FEED` → `policy::opt_in_active` → OptedIn（config.rs L64-94）；`force_owned = debug && is_loopback_http(service)`（config_os.rs L309）。
  - loopback http feed/payload 在 debug 下合法（feed/mod.rs L317-341 `allowed_update_url`）。
  - 引擎 source/trust 有 **debug 运行时 env 覆盖**（browser source.rs L160-165、office source.rs L131-133）；`Publisher` 信任对 https + local source 放行（net-trust sidecar/mod.rs L75-80）→ loopback 测试站上跑真实 Authenticode。
  - 无版本 env 的 debug 构建：version=`0.0.1`（CARGO_PKG_VERSION 兜底，surfaces/updater.rs L570-576）、channel=`local`（L563-568）→ feed channel 映射 dev（config.rs L201-207）。
  - apply 后重启的新 exe 是 **release 构建** → `debug_feed()` 返回 None → 回落真实站点（未部署，失败即止）→ **天然无更新循环**。
- **存储断言**：`<scratch>/data/myopenbuild/opencode.sqlite`，`state` 表 `name='plugin.updater'`（store.rs L21），keys：`ready`、`rune.lastSequence`（JSON `{last_sequence,last_digest?}`）、`rune.sequencesByChannel`、`rune.installedRelease`、`rune.stagedBundle`。updates 目录 `<scratch>/cache/myopenbuild/Updates`（dirs.rs L129-131）；引擎目录 sibling id `co.anomaly.opencode`（dirs.rs L158-160）。
- **产物命名**（package.ps1 L79/L263-285）：win `myopenbuild-<version>-windows-<arch>.{tar.zst,zip,-setup.exe}`；linux stem `myopenbuild-<version>-linux-<arch>`（AppImage/deb/rpm/tar.zst）。`--version` 横幅 `myopenbuild <version> (<channel>)`（package.ps1 L238）。
- **上游 desktop target keys**（真实抓盘确证）：`windows-x64-zst`（tar.zst）/`windows-x64`（zip）/`windows-x64-setup`（exe）、`linux-x64-zst/-appimage/-deb/-rpm`、`macos-*-zst/-dmg/裸(zip)`。
- **引擎版本闸门**：`Version::parse` 按 `['.', '-']` 四段 u32；accepted = revision == 钉（browser `ENGINE_REVISION=69`、office `OFFICE_ENGINE_REVISION=11`）；不匹配走 `metadata.history`。上游 browser top=158.0.7-76，兼容 -69 在 history；office top=0.5.1-15，兼容 -11 在 history。latest/dev 两 channel 的 CEF 字节不同 → 按 channel 分别忠实镜像。
- **现有 E2E 素材**：`D:\tmp\p2-t12-pkg\` my.0 三产物（setup.exe 215,139,328 B / tar.zst 214,172,752 B / zip 223,580,330 B，channel dev，横幅 `myopenbuild 2.6.5-my.0 (dev)`）；`target\debug\opencode-desktop.exe`（260,158,464 B，2026-12-22 9:23）；上游信封抓盘 `D:\tmp\p3-upstream-{browser-index,desktop-manifest,office-index}.json`。
- **rune-update-sign CLI**（bin/rune_update_sign.rs 确证）：`keygen [--out <seed>] [--force]` 输出 `seed_file:`/`secret_key_base64:`（--out 时不打印 secret）+ `public_key_hex:` + `public_key_base64:`；`manifest --app --artifact --channel --version --sequence --target key=file[@url]… --key-file|--key-env [--rollout 1..100] [--required] [--notes|--notes-file] [-o|--out]`，**无 --out 时 manifest JSON 走 stdout**；种子 = base64 解码 32 字节；输出 >256KiB 报错；`--channel` 入签名 payload 必须与信封 channel 逐字一致。
- **签名 payload 不含 url**（契约 §5）→ 签名时直接 bake 最终 OSS URL，信封变换不破坏签名。

## Phase 3 决策（已裁定，实施不再讨论）

1. **信任替换**：config.rs L337-345 唯一构造点 → `ed25519_public_keys: vec![opencode_brand::UPDATE_SIGNING_PUBLIC_KEY]` + `SignatureMode::Required` + `enforce_monotonic_sequence: true` + mac/windows 策略均 `Disabled`（注释留证书位）。`MAC_SIGNING_TEAM` 移除（grep 确证无其他消费点）；`windows.rs EXPECTED_PUBLISHER`/`ACCEPTED_PUBLISHERS` **保留**（release.yml L1118 正则读 EXPECTED_PUBLISHER + authenticode crate 引擎信任 load-bearing）——release.yml 适配归 Phase 4 residual。`TEAM_BUNDLE_ID` 等 beta 身份常量保留（共存守卫 load-bearing）。
2. **公钥生成链**：keygen 种子存 `%USERPROFILE%\.myopenbuild\update-signing-seed.b64`（repo 外，绝不入库）；公钥 base64 → Brand `updateSigningPublicKey` → rust.ts 新增字节数组机制 → `crates/brand/lib.rs` `UPDATE_SIGNING_PUBLIC_KEY: [u8; 32]`。
3. **信封变换**：ReleaseV1 `{schema,app,artifact,channel,sequence,release{...}}` → unified `{schema,channel,name,distribution,version,sequence,metadata{...}}`；channel 用 wire 值（stable→latest，dev→dev），签名 `--channel` 同值。
4. **sequence 政策**：显式 `--sequence` 覆盖（但不得 ≤ 已发布 sequence）> `--prev-manifest` 已发布 manifest.sequence+1 > 首发 1。**已发布 feed 文件本身即计数器**，无独立状态文件。T7 落盘契约 §6。
5. **引擎镜像（钉版镜像）**：以 fork 兼容版本为 top、URL 重写、`history: []`；`distribution` 保留上游 `opencode`；产物字节不动（sha256 校验；Authenticode 在客户端安装时验——镜像时 TS 零依赖无法验 archive 内文件签名）。`--platforms` 子集化（Phase 3 E2E 用 windows-x64；全平台镜像 = Phase 4 发版前置）。
6. **beta 退役**：仅 release 机械面（plan.ts/feed.ts SiteManifest/release.ts beta 分支）；Rust 侧不动。
7. **E2E 深度**：完整链 check→Ed25519 验签→sequence→下载→sha256→staging→ready→**auto-apply→重启到新版**（scratch 未注册 root，零注册表写入）。E2E tag `v2.6.5-mb1`（dev 实践版），payload 复用 T12 my.0 真实字节（**feed 标签 mb1 vs payload 内部横幅 my.0 是 intentional fixture 复用**，执行记录显式登记；Phase 5 用真 my.1→my.2 新构建）。runner = 无版本 env 的 debug 构建（0.0.1/local→dev feed）。
8. **卸载遮蔽**：选项 A 已裁定（上游自身语义，零改动，upstream-owned residual）——Phase 3 仅确认 registry 措辞。
9. **CLI 更新链 / is_unified_service**：已就绪零代码改动，T7 核验登记。

## 文件结构

| 文件 | 责任 | 任务 |
| --- | --- | --- |
| `script/mb/{plan,feed,release,changelog}.ts` + 3 测试 | 从 main 取回（T1），随后重写 | T1/T2/T4/T5 |
| `docs/fork/CHANGELOG-my.md` | 取回 + mb1 实践版小节 | T1/T5 |
| `packages/brand/src/index.ts` | `updateSigningPublicKey` 常量 | T3 |
| `script/brand/rust.ts` + `rust.test.ts` | 字节数组生成机制 + 锁步测试 | T3 |
| `packages/desktop/crates/brand/src/lib.rs` | 生成物（rust.ts 重生成，绝不手改） | T3 |
| `packages/desktop/features/updater/src/config.rs` | 信任替换唯一构造点 | T3 |
| `script/mb/engine.ts` + `engine.test.ts` | 引擎镜像纯函数 + 编排 | T6 |
| `packages/desktop/crates/browser-pane/src/source.rs` | RELEASE_SOURCE 4 处 URL | T6 |
| `packages/desktop/features/office/src/engine/source.rs` | RELEASE_SOURCE 4 处 URL | T6 |
| `docs/fork/rune-feed-contract.md` | §4/§5/§6/§8 修正落盘 | T7 |
| `packages/desktop/docs/trying-opencode-rune.md`、`releasing.md` | update-check URL 事实差对齐 | T7 |
| `script/mb/e2e/{serve.ts,assert-state.ts,run-update-e2e.ps1,run-engine-e2e.ps1}` | 本地 E2E harness（env 派生路径） | T8/T9 |
| `docs/fork/registry.md` | 处置/residual/交接记账 | 每任务控制器 |

---

### Task 1: 取回 script/mb + CHANGELOG-my.md

**Files:**
- Create（git 取回）: `script/mb/plan.ts`、`script/mb/plan.test.ts`、`script/mb/feed.ts`、`script/mb/feed.test.ts`、`script/mb/release.ts`、`script/mb/changelog.ts`、`script/mb/changelog.test.ts`、`docs/fork/CHANGELOG-my.md`

**背景**：这些文件在 rune-upgrade 分支重建时被移除（旧 fork 机械面），现从 `origin/main` 选择性取回作为重写基础。取回的是**旧 electron-updater 形态**，T2/T4/T5 随即重写；本任务只取回 + 验证原样可跑。

- [x] **Step 1: 取回 8 文件**

```pwsh
git checkout origin/main -- script/mb/plan.ts script/mb/plan.test.ts script/mb/feed.ts script/mb/feed.test.ts script/mb/release.ts script/mb/changelog.ts script/mb/changelog.test.ts docs/fork/CHANGELOG-my.md
```

- [x] **Step 2: 验证取回测试原样全绿**

```pwsh
cd script/mb
bun test
```

预期：全绿即可。实际：17 pass / 0 fail（plan.test 5 + feed.test 9 + changelog.test 3；撰写时估算 18，以实际为准）。这些是纯函数测试，零依赖。

- [x] **Step 3: 核验 CHANGELOG-my.md 内容**

读 `docs/fork/CHANGELOG-my.md`：应含 `## v2.5.1-my.3 — 2026-12-19`、`## v2.5.1-my.2`、`## v2.5.1-my.1` 三小节（newest first），格式 `### Highlights` + `- **标题**: 描述`。实际确证：my.3/my.2 = 2026-12-19、my.1 = 2026-12-18。

- [x] **Step 4: Commit**

```pwsh
git add script/mb docs/fork/CHANGELOG-my.md
git commit -m "chore(mb): retrieve fork release scripts from main"
```

**控制器记账**：✅ commit `b8b0ed348d`（8 files, 948 insertions，与 origin/main 逐字节一致）；spec review 合规；执行记录见文末。

---

### Task 2: plan.ts beta 退役（TDD）

**Files:**
- Modify: `script/mb/plan.ts`
- Test: `script/mb/plan.test.ts`

**背景**：上游已退役 beta；fork tag 形态保留 `v<up>-my.N`→stable 与 `v<up>-mbN`→dev，beta 形态退役（设计 §4）。Rust 侧 beta 身份常量不动。

- [x] **Step 1: 改测试——beta 从"接受"变为"拒绝"**

`script/mb/plan.test.ts` 中把 beta 测试：

```ts
  test("beta tag publishes under the beta dist-tag", () => {
    const plan = planRelease("v2.6.0-beta-my.3")
    expect(plan.channel).toBe("beta")
    expect(plan.npmTag).toBe("beta")
    expect(plan.upstreamVersion).toBe("2.6.0")
  })
```

替换为：

```ts
  test("beta tags are retired and rejected", () => {
    expect(() => planRelease("v2.6.0-beta-my.3")).toThrow(/Unsupported release tag/)
  })
```

- [x] **Step 2: 跑测试确认失败**

```pwsh
cd script/mb
bun test plan.test.ts
```

预期：FAIL——`beta tags are retired and rejected`（当前 planRelease 仍接受 beta）。实际红证据：4 pass / 1 fail，唯一失败即新测试（Received value channel:"beta"）。

- [x] **Step 3: 改 plan.ts**

`script/mb/plan.ts` 五处修改：

① Channel 类型、npmTag 类型与 feed 注释：

```ts
export type Channel = "stable" | "dev"
```

```ts
  /** npm dist-tag the CLI wrapper is published under. */
  npmTag: "latest" | "dev"
```

`ReleasePlan.feed` 字段注释改为：

```ts
  /** Desktop feed directory (stable|dev); the wire channel maps stable→latest in feed.ts. */
  feed: Channel
```

② TAGS 表删除 beta 行：

```ts
const TAGS: Array<{ pattern: RegExp; channel: Channel; npmTag: ReleasePlan["npmTag"] }> = [
  { pattern: new RegExp(`^v${BASE}-my\\.([0-9]+)$`), channel: "stable", npmTag: "latest" },
  // Practice tags (v2.5.1-mb3 and friends) map to the dev feed and never touch npm.
  { pattern: new RegExp(`^v${BASE}-mb[0-9]+$`), channel: "dev", npmTag: "dev" },
]
```

③ 错误消息：

```ts
  throw new Error(
    `Unsupported release tag ${JSON.stringify(tag)}: expected v<upstream>-my.<N> or v<upstream>-mb<N>`,
  )
```

- [x] **Step 4: 跑测试确认全绿**

```pwsh
cd script/mb
bun test
```

预期：17 pass / 0 fail（beta 拒绝测试转绿，其余不变）。实际：17 pass / 0 fail，47 expect()。

- [x] **Step 5: Commit**

```pwsh
git add script/mb/plan.ts script/mb/plan.test.ts
git commit -m "feat(mb): retire beta channel from release plans"
```

**控制器记账**：✅ commit `4693ec37f1`（2 files, +6/-10）；spec review SPEC COMPLIANT（行为抽查 my.1→stable/mb1→dev/beta 抛错全确证）；执行记录见文末。

---

### Task 3: Ed25519 身份链（keygen → Brand → rust.ts → config.rs 信任替换）

**Files:**
- Modify: `packages/brand/src/index.ts`（加常量）
- Modify: `script/brand/rust.ts`（字节数组机制）
- Test: `script/brand/rust.test.ts`（锁步）
- Regenerate: `packages/desktop/crates/brand/src/lib.rs`（跑 rust.ts，绝不手改）
- Modify: `packages/desktop/features/updater/src/config.rs`（L12 import、L27、L265、L301-345）

**背景**：信任锚从 OS 发布者钉换成 fork Ed25519 manifest 签名（设计 D3 未签名模式首发）。公钥经 Brand 单一真源生成进 Rust。种子存 repo 外。`rune-update-sign.exe` 已在钉版 checkout `target\debug\` 构建好。

- [x] **Step 1: 生成 fork 密钥对（种子存 repo 外）**

```pwsh
$sign = "C:\Users\Administrator\.cargo\git\checkouts\rune-c9b805e9ed8a3730\0e644dd\target\debug\rune-update-sign.exe"
New-Item -ItemType Directory -Force "$env:USERPROFILE\.myopenbuild" | Out-Null
& $sign keygen --out "$env:USERPROFILE\.myopenbuild\update-signing-seed.b64"
```

预期输出含 `seed_file: …\.myopenbuild\update-signing-seed.b64`、`public_key_hex: <64 hex>`、`public_key_base64: <44 字符 base64>`（--out 模式不打印 secret）。**记录 `public_key_base64` 值**（下一步嵌入）。若 exe 不存在：cwd=钉版 checkout 目录，`cargo build -p rune-update --bin rune-update-sign --features manifest-sign --offline`（PATH prepend cargo；约 16s）。

**红线**：种子文件绝不入库、绝不写进任何 repo 文件；公钥可以入库。

- [x] **Step 2: Brand 加公钥常量**

`packages/brand/src/index.ts` 在 `changelogURL` 行后（`}` 前）加：

```ts
  /** Ed25519 public key (standard base64, 32 bytes) that verifies fork release manifests.
   *  The signing seed lives on the release machine (%USERPROFILE%\.myopenbuild\), never in the
   *  repo; generated once via rune-update-sign keygen (docs/fork/rune-feed-contract.md §5). */
  updateSigningPublicKey: "<Step 1 捕获的 public_key_base64>",
```

（`<…>` 处填 Step 1 实际输出的 base64 字符串——这是运行时生成的密钥派生值，不是占位符。）

- [x] **Step 3: rust.test.ts 加字节数组锁步测试（先失败）**

`script/brand/rust.test.ts`：顶部 import 区加 `import { Buffer } from "node:buffer"`；在 `"emits every constant with its Brand-derived value, and nothing else"` 测试后加：

```ts
  test("emits the signing public key as a [u8; 32] array matching Brand", () => {
    const text = generate()
    const match = text.match(/pub const UPDATE_SIGNING_PUBLIC_KEY: \[u8; 32\] = \[([\s\S]*?)\];/)
    expect(match).not.toBeNull()
    const bytes = [...match![1]!.matchAll(/0x([0-9a-f]{2})/g)].map((m) => parseInt(m[1]!, 16))
    expect(bytes).toEqual([...Buffer.from(Brand.updateSigningPublicKey, "base64")])
    expect(bytes).toHaveLength(32)
  })
```

跑：`cd script/brand; bun test rust.test.ts` → 预期 FAIL（generate() 尚无字节数组）。

- [x] **Step 4: rust.ts 加字节数组机制**

`script/brand/rust.ts`：

① 顶部加 import：

```ts
import { Buffer } from "node:buffer"
```

② CONSTANTS 表后加：

```ts
// Byte-array constants: base64 in Brand, [u8; 32] in Rust. Ed25519 public keys are identity
// material the updater trust policy embeds (features/updater/src/config.rs).
const BYTE_CONSTANTS: ReadonlyArray<readonly [string, string]> = [
  ["UPDATE_SIGNING_PUBLIC_KEY", Brand.updateSigningPublicKey],
]

/** Renders one 32-byte base64 value as a Rust byte-array constant (8 bytes per row). */
function byteArray(name: string, base64: string): string {
  const bytes = Buffer.from(base64, "base64")
  if (bytes.length !== 32) throw new Error(`${name} must decode to 32 bytes, got ${bytes.length}`)
  const rows = [0, 8, 16, 24].map((i) => "    " + [...bytes.subarray(i, i + 8)].map((b) => `0x${b.toString(16).padStart(2, "0")},`).join(" "))
  return `pub const ${name}: [u8; 32] = [\n${rows.join("\n")}\n];`
}
```

③ generate() 的 return 数组在 `...CONSTANTS.map(...)` 之后、末尾 `""` 之前插入：

```ts
    "",
    ...BYTE_CONSTANTS.map(([name, value]) => byteArray(name, value)),
```

④ `--check` 成功消息改为：

```ts
    console.log(`brand rust constants in sync (${CONSTANTS.length} strings + ${BYTE_CONSTANTS.length} byte arrays)`)
```

⑤ 写入成功消息改为：

```ts
  console.log(`brand: ${CONSTANTS.length} strings + ${BYTE_CONSTANTS.length} byte arrays`)
```

- [x] **Step 5: 重生成 lib.rs + 测试全绿**

```pwsh
bun script/brand/rust.ts
cd script/brand
bun test
```

预期：rust.test 全绿（含新字节数组测试；既有 "regeneration matches committed lib.rs byte for byte" 与 "--check exits 0" 测试验证生成物同步）；script/brand 全部测试 pass（基线 117 + 新增 1）。`crates/brand/src/lib.rs` 末尾出现 `pub const UPDATE_SIGNING_PUBLIC_KEY: [u8; 32] = [ … ];`（生成物，绝不手改）。

- [x] **Step 6: config.rs 信任替换**

`packages/desktop/features/updater/src/config.rs` 四处修改：

① L12 import 去掉 `is_loopback_http`（替换后无消费点）：

```rust
use rune_update::feed::{AnomalyFeed, AnomalyProtocol, Feed, allowed_update_url};
```

② 删除 L27：

```rust
const MAC_SIGNING_TEAM: &str = "5NZ4Q7NXJ4";
```

③ 删除 L265 的 `let loopback_debug = cfg!(debug_assertions) && is_loopback_http(&service);`（其全部消费点在下一步删除的块内）。

④ 删除 L301-335 的 `let mac_team = { … };` 与 `let windows_publisher = { … };` 两个完整块，并把 L337-345 的 TrustPolicy 构造替换为：

```rust
    // Fork trust anchor (design D3, unsigned mode): every desktop manifest must carry a valid
    // Ed25519 signature from the fork key and sequences advance monotonically. OS publisher
    // pins stay disabled until the fork ships its own certificate (certificate slot reserved:
    // mac_team TeamId / windows_publisher AnyOf). Engine mirrors keep upstream's Authenticode
    // signatures; their publisher pins live in the engine source crates, not here.
    cfg.trust = TrustPolicy {
        ed25519_public_keys: vec![opencode_brand::UPDATE_SIGNING_PUBLIC_KEY],
        signature_mode: SignatureMode::Required,
        enforce_monotonic_sequence: true,
        mac_team: MacTeamPolicy::Disabled,
        windows_publisher: WindowsPublisherPolicy::Disabled,
    };
```

**保留不动**：`TEAM_BUNDLE_ID`（L21-25，共存守卫）、`debug_skip_gatekeeper`（config_os.rs mac 分支仍用）、`windows.rs` 的 `EXPECTED_PUBLISHER`/`ACCEPTED_PUBLISHERS`（release.yml 正则 + authenticode 引擎信任消费）。

- [x] **Step 7: 构建验证（Rust 无测试，构建即验证）**

```pwsh
# cwd = packages/desktop；PATH prepend cargo；TMP/TEMP=D:\tmp
cargo build -p opencode-feature-updater 2>&1 | Tee-Object D:\tmp\p3-t3-build.log
```

预期：exit 0，零新警告（`MacTeamPolicy`/`WindowsPublisherPolicy` import 仍被 Disabled 构造消费）。background 运行，完成后读日志尾部确认。

- [x] **Step 8: 同步门**

```pwsh
bun script/brand/rust.ts --check
bun script/brand/check.ts
```

预期：`30 strings + 1 byte arrays` 同步；brand check exit 0（公钥 base64/hex 无 OpenCode token；lib.rs 字节数组无字符串字面量）。

- [x] **Step 9: Commit**

```pwsh
git add packages/brand/src/index.ts script/brand/rust.ts script/brand/rust.test.ts packages/desktop/crates/brand/src/lib.rs packages/desktop/features/updater/src/config.rs
git commit -m "feat(updater): anchor trust on fork ed25519 signing key"
```

**控制器记账**：✅ commit `8e2420dae1`（5 files, +51/-48）；spec review 8/8 SPEC COMPLIANT（公钥链逐字节确证 hex f15924a8…2252、config.rs 恰四处、种子隔离、构建零警告、118 测试绿）；执行记录见文末。residual 登记：release.yml EXPECTED_PUBLISHER 正则 Phase 4 适配（registry residual 段）。

---

### Task 4: feed.ts 重写为 rune_update unified 契约（TDD）

**Files:**
- Rewrite: `script/mb/feed.ts`
- Rewrite: `script/mb/feed.test.ts`

**背景**：electron-updater yml 退役（干净断裂）；新 feed = rune-update-sign 签名的 ReleaseV1 → unified 信封变换 + 新产物命名分类 + sequence 分配。纯函数，签名由 release.ts 调工具（T5）。契约真源 `docs/fork/rune-feed-contract.md` §1-6。

- [x] **Step 1: 重写 feed.test.ts（先失败）**

`script/mb/feed.test.ts` 完整替换为：

```ts
import { describe, expect, test } from "bun:test"
import {
  buildCliApi,
  buildManifestChannel,
  classifyDesktopAsset,
  cliApiPath,
  desktopFeedPath,
  nextSequence,
  toUnifiedEnvelope,
  wireChannel,
  type ReleaseFile,
  type SignedReleaseV1,
} from "./feed"
import { planRelease } from "./plan"

const plan = planRelease("v2.6.5-my.1")
const devPlan = planRelease("v2.6.5-mb1")
const config = { binaryOrigin: "https://myopenbuild.oss-cn-beijing.aliyuncs.com", cliPackage: "myopenbuild" }
const file = (name: string, extra: Partial<ReleaseFile> = {}): ReleaseFile => ({
  name,
  size: 100,
  sha256: "a".repeat(64),
  ...extra,
})

const signed = (overrides: Partial<SignedReleaseV1> = {}): SignedReleaseV1 => ({
  schema: 1,
  app: "myopenbuild",
  artifact: "desktop",
  channel: "latest",
  sequence: 7,
  release: {
    version: "2.6.5-my.1",
    rollout_percent: 100,
    targets: {
      "windows-x64-zst": {
        url: "https://myopenbuild.oss-cn-beijing.aliyuncs.com/releases/2.6.5-my.1/myopenbuild-2.6.5-my.1-windows-x64.tar.zst",
        size: 100,
        sha256: "a".repeat(64),
        signature: "c2lnbmF0dXJl",
      },
    },
  },
  ...overrides,
})

describe("wireChannel / feed paths", () => {
  test("stable publishes on the latest wire channel, dev stays dev", () => {
    expect(wireChannel("stable")).toBe("latest")
    expect(wireChannel("dev")).toBe("dev")
    expect(desktopFeedPath(plan)).toBe("update/api/latest/desktop/myopenbuild")
    expect(desktopFeedPath(devPlan)).toBe("update/api/dev/desktop/myopenbuild")
    expect(cliApiPath(plan)).toBe("update/api/latest/cli/npm")
  })
})

describe("classifyDesktopAsset", () => {
  test("windows artifacts map to rune_update target keys", () => {
    expect(classifyDesktopAsset("myopenbuild-2.6.5-my.1-windows-x64.tar.zst")).toEqual({ targetKey: "windows-x64-zst", platform: "win-x64", kind: "zst" })
    expect(classifyDesktopAsset("myopenbuild-2.6.5-my.1-windows-x64.zip")).toEqual({ targetKey: "windows-x64", platform: "win-x64", kind: "zip" })
    expect(classifyDesktopAsset("myopenbuild-2.6.5-my.1-windows-x64-setup.exe")).toEqual({ targetKey: "windows-x64-setup", platform: "win-x64", kind: "exe" })
    expect(classifyDesktopAsset("myopenbuild-2.6.5-my.1-windows-arm64.tar.zst")).toEqual({ targetKey: "windows-arm64-zst", platform: "win-arm64", kind: "zst" })
  })

  test("linux artifacts map all four formats", () => {
    expect(classifyDesktopAsset("myopenbuild-2.6.5-my.1-linux-x64.tar.zst")).toEqual({ targetKey: "linux-x64-zst", platform: "linux-x64", kind: "zst" })
    expect(classifyDesktopAsset("myopenbuild-2.6.5-my.1-linux-x64.AppImage")).toEqual({ targetKey: "linux-x64-appimage", platform: "linux-x64", kind: "appimage" })
    expect(classifyDesktopAsset("myopenbuild-2.6.5-my.1-linux-arm64.deb")).toEqual({ targetKey: "linux-arm64-deb", platform: "linux-arm64", kind: "deb" })
    expect(classifyDesktopAsset("myopenbuild-2.6.5-my.1-linux-arm64.rpm")).toEqual({ targetKey: "linux-arm64-rpm", platform: "linux-arm64", kind: "rpm" })
  })

  test("macos patterns are ready for the deferred mac builds", () => {
    expect(classifyDesktopAsset("myopenbuild-2.6.5-my.1-macos-arm64.tar.zst")).toEqual({ targetKey: "macos-arm64-zst", platform: "mac-arm64", kind: "zst" })
    expect(classifyDesktopAsset("myopenbuild-2.6.5-my.1-macos-arm64.zip")).toEqual({ targetKey: "macos-arm64", platform: "mac-arm64", kind: "zip" })
    expect(classifyDesktopAsset("myopenbuild-2.6.5-my.1-macos-x64.dmg")).toEqual({ targetKey: "macos-x64-dmg", platform: "mac-x64", kind: "dmg" })
  })

  test("non-artifacts and bare exe are skipped", () => {
    expect(classifyDesktopAsset("myopenbuild-2.6.5-my.1-windows-x64.exe")).toBeUndefined()
    expect(classifyDesktopAsset("myopenbuild-2.6.5-my.1-windows-x64.tar.zst.blockmap")).toBeUndefined()
    expect(classifyDesktopAsset("opencode-desktop-win-x64.tar.zst")).toBeUndefined()
    expect(classifyDesktopAsset("stage")).toBeUndefined()
  })
})

describe("toUnifiedEnvelope", () => {
  test("carries signing-payload fields verbatim into the unified shape", () => {
    const envelope = toUnifiedEnvelope(signed(), "latest")
    expect(envelope).toEqual({
      schema: 1,
      channel: "latest",
      name: "desktop",
      distribution: "myopenbuild",
      version: "2.6.5-my.1",
      sequence: 7,
      metadata: {
        rollout_percent: 100,
        targets: signed().release.targets,
      },
    })
  })

  test("required and notes pass through only when present", () => {
    const doc = signed()
    doc.release.required = true
    doc.release.notes = "myopenbuild 2.6.5-my.1"
    const envelope = toUnifiedEnvelope(doc, "latest")
    expect(envelope.metadata.required).toBe(true)
    expect(envelope.metadata.notes).toBe("myopenbuild 2.6.5-my.1")
  })

  test("a channel mismatch between signature and feed fails loudly", () => {
    expect(() => toUnifiedEnvelope(signed(), "dev")).toThrow(/does not match/)
  })
})

describe("nextSequence", () => {
  test("first release is 1, published manifest advances by 1", () => {
    expect(nextSequence(undefined)).toBe(1)
    expect(nextSequence(toUnifiedEnvelope(signed(), "latest"))).toBe(8)
  })

  test("explicit sequence wins but never rolls back", () => {
    const prev = toUnifiedEnvelope(signed(), "latest")
    expect(nextSequence(prev, 42)).toBe(42)
    expect(nextSequence(undefined, 5)).toBe(5)
    expect(() => nextSequence(prev, 7)).toThrow(/does not advance/)
    expect(() => nextSequence(prev, 6)).toThrow(/does not advance/)
    expect(() => nextSequence(undefined, 0)).toThrow(/positive integer/)
    expect(() => nextSequence(undefined, 1.5)).toThrow(/positive integer/)
  })
})

describe("buildManifestChannel", () => {
  test("classifies the new artifact names into unique absolute asset urls", () => {
    const { manifest, matched } = buildManifestChannel(plan, config, "2026-12-22", "2026-12-22", [
      file("myopenbuild-2.6.5-my.1-windows-x64.tar.zst"),
      file("myopenbuild-2.6.5-my.1-windows-x64-setup.exe"),
      file("myopenbuild-2.6.5-my.1-linux-x64.AppImage"),
      file("stage"),
    ])
    expect(matched).toBe(3)
    expect(manifest.schemaVersion).toBe(1)
    const stable = manifest.channels.stable!
    expect(stable.upstreamVersion).toBe("2.6.5")
    expect(stable.cli).toEqual({ npm: "myopenbuild", version: "2.6.5-my.1" })
    expect(stable.assets.map((asset) => asset.platform).sort()).toEqual(["linux-x64", "win-x64", "win-x64"])
    expect(stable.assets[0]!.url).toStartWith("https://myopenbuild.oss-cn-beijing.aliyuncs.com/releases/2.6.5-my.1/")
    expect(Object.keys(manifest.channels)).toEqual(["stable"])
  })

  test("the dev channel lands under channels.dev", () => {
    const { manifest } = buildManifestChannel(devPlan, config, "now", "now", [file("myopenbuild-2.6.5-mb1-windows-x64.tar.zst")])
    expect(manifest.channels.dev!.version).toBe("2.6.5-mb1")
    expect(manifest.channels.stable).toBeUndefined()
  })
})

describe("buildCliApi", () => {
  test("carries exactly the fields both CLI consumers read", () => {
    expect(buildCliApi(plan, config)).toEqual({ version: "2.6.5-my.1", metadata: { package: "myopenbuild" } })
  })
})
```

- [x] **Step 2: 跑测试确认失败**

```pwsh
cd script/mb
bun test feed.test.ts
```

预期：FAIL——导入解析错误（`cliApiPath`/`desktopFeedPath`/`nextSequence`/`toUnifiedEnvelope`/`wireChannel`/`SignedReleaseV1` 尚不存在）。

- [x] **Step 3: 重写 feed.ts**

`script/mb/feed.ts` 完整替换为：

```ts
#!/usr/bin/env bun
// Feed artifacts for a fork release (rune_update unified API contract, docs/fork/rune-feed-contract.md).
// Pure functions over already-hashed files; release.ts collects the inputs from the build output
// and calls rune-update-sign for the Ed25519 signatures (script/mb stays zero-dependency).
// The electron-updater latest*.yml compatibility feed is retired (clean break, design §4).

import type { ReleasePlan } from "./plan"

/** One release artifact as found in the desktop build output, hashed by the collect step. */
export interface ReleaseFile {
  /** File name, e.g. myopenbuild-2.6.5-my.1-windows-x64.tar.zst (package.ps1 stem). */
  name: string
  /** Bytes of the file. */
  size: number
  /** Lowercase hex sha256 — the rune_update target checksum. */
  sha256: string
}

export interface FeedConfig {
  /** Origin the release blobs are served from: the OSS bucket domain (or a loopback test site). */
  binaryOrigin: string
  /** The site CLI package name, e.g. myopenbuild. */
  cliPackage: string
}

/** The immutable per-version directory every release artifact is served from. */
export function releaseDir(plan: ReleasePlan) {
  return `/releases/${plan.version}`
}

/** stable publishes on the wire channel "latest"; dev stays "dev" (contract §1). */
export function wireChannel(channel: ReleasePlan["channel"]): "latest" | "dev" {
  return channel === "stable" ? "latest" : "dev"
}

/** The desktop manifest's path inside the feed tree (unified API layout, contract §1). */
export function desktopFeedPath(plan: ReleasePlan) {
  return `update/api/${wireChannel(plan.channel)}/desktop/myopenbuild`
}

/** The CLI version-check document's path inside the feed tree (contract unchanged). */
export function cliApiPath(plan: ReleasePlan) {
  return `update/api/${wireChannel(plan.channel)}/cli/npm`
}

/** One target artifact inside a signed manifest. `url` is not part of the signing payload. */
export interface TargetArtifact {
  url: string
  size: number
  sha256?: string
  sha512?: string
  signature?: string
  patches?: unknown[]
}

/** The signed schema:1 document rune-update-sign emits (ReleaseV1 shape, contract §5). */
export interface SignedReleaseV1 {
  schema: 1
  app: string
  artifact: string
  channel: string
  sequence: number
  release: {
    version: string
    rollout_percent: number
    required?: boolean
    notes?: string
    targets: Record<string, TargetArtifact>
  }
}

/** The unified API envelope the desktop's AnomalyFeed parses (contract §2). */
export interface UnifiedManifest {
  schema: 1
  channel: string
  name: string
  distribution: string
  version: string
  sequence: number
  metadata: {
    required?: boolean
    rollout_percent: number
    notes?: string
    targets: Record<string, TargetArtifact>
  }
}

/**
 * Reshapes a signed ReleaseV1 document into the unified envelope. Every field that enters the
 * signing payload (app/artifact/channel/sequence/version/target keys/size/checksum) is carried
 * over verbatim; url is not signed, so the OSS URL baked in at signing time stays valid.
 */
export function toUnifiedEnvelope(doc: SignedReleaseV1, channel: string): UnifiedManifest {
  if (doc.channel !== channel)
    throw new Error(`signed channel ${JSON.stringify(doc.channel)} does not match feed channel ${JSON.stringify(channel)}`)
  return {
    schema: 1,
    channel: doc.channel,
    name: doc.artifact,
    distribution: doc.app,
    version: doc.release.version,
    sequence: doc.sequence,
    metadata: {
      ...(doc.release.required ? { required: true } : {}),
      rollout_percent: doc.release.rollout_percent,
      ...(doc.release.notes !== undefined ? { notes: doc.release.notes } : {}),
      targets: doc.release.targets,
    },
  }
}

/**
 * Sequence allocation (contract §6 fork policy): an explicit value wins but never rolls back
 * below the published manifest; otherwise the published manifest's sequence + 1; first release
 * is 1. The published feed file itself is the counter — no separate state file.
 */
export function nextSequence(previous: UnifiedManifest | undefined, explicit?: number): number {
  if (explicit !== undefined) {
    if (!Number.isInteger(explicit) || explicit < 1) throw new Error(`--sequence must be a positive integer, got ${explicit}`)
    if (previous && explicit <= previous.sequence)
      throw new Error(`--sequence ${explicit} does not advance the published sequence ${previous.sequence}`)
    return explicit
  }
  return previous ? previous.sequence + 1 : 1
}

/**
 * Maps a release artifact name to its rune_update target key (preferred_targets order, contract
 * §3) plus the site manifest's platform/kind identity. Undefined = not a listed release artifact.
 */
export function classifyDesktopAsset(name: string): { targetKey: string; platform: string; kind: string } | undefined {
  const win = name.match(/^myopenbuild-.+-windows-(x64|arm64)(-setup)?\.(tar\.zst|zip|exe)$/)
  if (win) {
    const [, arch, setup, ext] = win
    if (ext === "exe" && !setup) return undefined
    if (ext !== "exe" && setup) return undefined
    const suffix = ext === "tar.zst" ? "-zst" : setup ? "-setup" : ""
    return { targetKey: `windows-${arch}${suffix}`, platform: `win-${arch}`, kind: ext === "tar.zst" ? "zst" : setup ? "exe" : "zip" }
  }
  const linux = name.match(/^myopenbuild-.+-linux-(x64|arm64)\.(tar\.zst|AppImage|deb|rpm)$/)
  if (linux) {
    const [, arch, ext] = linux
    const suffix = { "tar.zst": "-zst", AppImage: "-appimage", deb: "-deb", rpm: "-rpm" }[ext!]!
    return { targetKey: `linux-${arch}${suffix}`, platform: `linux-${arch}`, kind: ext === "tar.zst" ? "zst" : ext!.toLowerCase() }
  }
  const mac = name.match(/^myopenbuild-.+-macos-(x64|arm64)\.(tar\.zst|zip|dmg)$/)
  if (mac) {
    const [, arch, ext] = mac
    const suffix = ext === "tar.zst" ? "-zst" : ext === "dmg" ? "-dmg" : ""
    return { targetKey: `macos-${arch}${suffix}`, platform: `mac-${arch}`, kind: ext === "tar.zst" ? "zst" : ext! }
  }
  return undefined
}

export interface ManifestAsset {
  platform: string
  kind: string
  url: string
  size: number
  sha256: string
}

export interface SiteManifest {
  schemaVersion: 1
  generatedAt: string
  channels: {
    stable?: ManifestChannel
    dev?: ManifestChannel
  }
}

export interface ManifestChannel {
  version: string
  upstreamVersion: string
  releasedAt: string
  assets: ManifestAsset[]
  cli: { npm: string; version: string }
}

/**
 * The site manifest channel for one release (download island). Asset URLs are absolute on the
 * binary origin and unique. beta is retired from the site contract (design §4).
 */
export function buildManifestChannel(
  plan: ReleasePlan,
  config: FeedConfig,
  releasedAt: string,
  generatedAt: string,
  files: ReleaseFile[],
): { manifest: SiteManifest; matched: number } {
  const assets: ManifestAsset[] = []
  for (const file of files) {
    const found = classifyDesktopAsset(file.name)
    if (!found) continue
    assets.push({
      platform: found.platform,
      kind: found.kind,
      url: `${config.binaryOrigin}${releaseDir(plan)}/${file.name}`,
      size: file.size,
      sha256: file.sha256,
    })
  }
  const urls = new Set(assets.map((asset) => asset.url))
  if (urls.size !== assets.length) throw new Error(`Manifest asset URLs must be unique: ${assets.map((a) => a.url).join(", ")}`)
  const channel: ManifestChannel = {
    version: plan.version,
    upstreamVersion: plan.upstreamVersion,
    releasedAt,
    assets,
    cli: { npm: config.cliPackage, version: plan.version },
  }
  return {
    manifest: { schemaVersion: 1, generatedAt, channels: { [plan.channel]: channel } as SiteManifest["channels"] },
    matched: assets.length,
  }
}

/**
 * The CLI version-check document served at /update/api/<channel>/cli/npm. Both consumers only
 * read these fields: the root install script extracts version, and updater.ts requires version
 * plus metadata.package. Contract unchanged by the Rune migration.
 */
export function buildCliApi(plan: ReleasePlan, config: FeedConfig): { version: string; metadata: { package: string } } {
  return { version: plan.version, metadata: { package: config.cliPackage } }
}
```

- [x] **Step 4: 跑测试确认全绿**

```pwsh
cd script/mb
bun test
```

预期：全绿（feed.test 新套件 + plan.test + changelog.test；release.ts 仍引用旧 feed 导出会编译错——**release.ts 是 CLI 入口不被 bun test 导入**，若 bun test 报 release.ts 解析错则属预期，T5 修复；以 feed/plan/changelog 三测试文件全绿为本任务门）。

- [x] **Step 5: Commit**

```pwsh
git add script/mb/feed.ts script/mb/feed.test.ts
git commit -m "feat(mb): rewrite feed for rune_update unified api"
```

**控制器记账**：✅ commit `75ee8d9059`（2 files, +250/-178）；spec review SPEC COMPLIANT（导出面 8 接口 + 9 函数精确、旧 yml 导出零残留、语义行为抽查确证、21 pass）；执行记录见文末。release.ts 旧导出引用 = 预期残留（T5 修复）。

---

### Task 5: release.ts 重写（签名编排 + engine-mirror 挂接 + beta 清理）

**Files:**
- Modify: `script/mb/release.ts`
- Modify: `docs/fork/CHANGELOG-my.md`（加 mb1 实践版小节）

**背景**：release.ts 保持单机一条龙编排；feed 子命令改为调 `rune-update-sign` 签名 + 信封变换；新增 engine-mirror 分发（编排在 T6 engine.ts）；upload/verify 覆盖引擎对象；npm/npm-visible 不变。签名工具路径经 `MB_RUNE_UPDATE_SIGN` env（默认 PATH 查找 `rune-update-sign`），密钥经 `--key-file`/`--key-env`（或 `MB_UPDATE_KEY_FILE`/`MB_UPDATE_KEY` env）——**代码绝不写个人路径**。

- [x] **Step 1: CHANGELOG-my.md 加 mb1 小节（feed  changelog 门需要）**

在 `## v2.5.1-my.3 — 2026-12-19` 小节**之前**（newest first）插入：

```md
## v2.6.5-mb1 — 2026-12-22

### Highlights

- **Rune 更新链落地**: 桌面自动更新换代到 rune_update 统一协议，Ed25519 签名验证 + 单调 sequence 防回滚；浏览器/Office 引擎改从自建镜像源拉取。（开发实践版，更新链 E2E 测试用）
```

- [x] **Step 2: release.ts 头部与 imports 改造**

① 头部注释子命令列表更新为：

```ts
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
```

② imports：feed 导入块替换为：

```ts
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
```

（`engineMirror` 在 T6 落地；本任务结束时 release.ts 引用它——T5/T6 同一执行批次内 T6 紧随，**本任务 Step 6 的干跑在 T6 完成后跑**，见 Step 6 注记。若需先行验证 feed，可临时注释 engine-mirror 分发行，T6 恢复——不推荐，按顺序执行即可。）

③ 常量区加：

```ts
/** The pinned rune-update-sign binary (built inside the pinned rune checkout, contract §5).
 *  MB_RUNE_UPDATE_SIGN overrides; default resolves on PATH. Never hardcode machine paths. */
const SIGN_BIN = process.env.MB_RUNE_UPDATE_SIGN ?? "rune-update-sign"
```

④ parseArgs 值 flag 列表扩充：

```ts
    if (["--tag", "--out", "--site-origin", "--binary-origin", "--manifest-base", "--package", "--sequence", "--prev-manifest", "--key-file", "--key-env", "--channel", "--artifact", "--platforms"].includes(token)) flags.set(token.slice(2), value())
```

⑤ hashFile 只留 sha256（sha512 随 yml 退役）：

```ts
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
```

- [x] **Step 3: feed() 完整替换**

```ts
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
```

注意：`Collected` interface 保持（extends ReleaseFile + source）；ReleaseFile 已无 sha512/blockmap，Collected 定义不变。

- [x] **Step 4: upload() 加引擎对象 + 退役 blockmap + verify() 新 feed 路径**

① upload()：installer 循环内的 blockmap 上传行删除（electron-builder 产物，随 yml 退役）：

```ts
    if (await exists(`${source}.blockmap`)) await run(base.concat("cp", "-f", ...immutable, `${source}.blockmap`, key(`${dir}/${file.name}.blockmap`)))
```

并在 `.published` marker 写入**之前**（installer 循环之后）插入引擎树上传：

```ts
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
```

② verify()：feedFiles 计算替换为：

```ts
  const wire = wireChannel(plan.channel)
  const feedFiles = ["manifest.json", "changelog.json", cliApiPath(plan), desktopFeedPath(plan)]
  for (const artifact of ["browser-engine", "office-engine"]) {
    const engineFeed = `update/api/${wire}/${artifact}/opencode`
    if (existsSync(path.join(outDir, engineFeed))) feedFiles.push(engineFeed)
  }
```

（删除旧 `update/desktop/<feed>/latest*.yml` 枚举与 `const api = …` 行。）verify 其余逻辑（本地存在门 + binaryOrigin 首个 installer GET + --site-origin 全量 GET）不变。

- [x] **Step 5: main 分发加 engine-mirror + beta 注释清理**

① main 分发链在 verify 后加：

```ts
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
```

② 末尾 die 消息更新：`expected plan|feed|npm|npm-visible|upload|verify|engine-mirror`。

③ 头部注释中 beta 相关描述（如有）删除；`plan.feed` 相关旧 electron-builder 措辞删除。

- [x] **Step 6: 干跑验证（T6 engine.ts 落地后执行）**

> 注：本步骤依赖 T6 的 engine.ts（import 解析）。执行顺序上 T5 代码完成后先 commit，T6 完成后回到本步骤跑干跑；或 T5/T6 由同一 implementer 批次连续完成后再跑。控制器在 T6 记账时确认本步骤证据。

```pwsh
# 签名工具与密钥经 env 传入（机器路径只在命令行，不入代码）
$env:MB_RUNE_UPDATE_SIGN = "<钉版 checkout>\target\debug\rune-update-sign.exe"
$env:MB_UPDATE_KEY_FILE = "$env:USERPROFILE\.myopenbuild\update-signing-seed.b64"
# fixture staging：my.0 产物名经硬链接重标为 mb1（字节不动），满足 feed 的版本守卫
New-Item -ItemType Directory -Force D:\tmp\p3-t5-stage | Out-Null
Get-ChildItem D:\tmp\p2-t12-pkg -Filter "myopenbuild-2.6.5-my.0-windows-x64*" | ForEach-Object {
  New-Item -ItemType HardLink -Path (Join-Path "D:\tmp\p3-t5-stage" ($_.Name -replace '2\.6\.5-my\.0', '2.6.5-mb1')) -Target $_.FullName | Out-Null
}
bun script/mb/release.ts plan v2.6.5-mb1
bun script/mb/release.ts feed --tag v2.6.5-mb1 --out D:\tmp\p3-t5-feed --desktop D:\tmp\p3-t5-stage --binary-origin https://myopenbuild.oss-cn-beijing.aliyuncs.com
```

预期：
- plan 输出 JSON：channel dev、npmTag dev、publishNpm false、version 2.6.5-mb1。
- feed 输出 `feed: update/api/dev/desktop/myopenbuild (3 targets, sequence=1, channel=dev)`（tar.zst + zip + setup.exe）+ `feed: 3 artifacts, 3 manifest assets…`。
- 读 `D:\tmp\p3-t5-feed\update\api\dev\desktop\myopenbuild`：JSON 含 `channel:"dev"`、`name:"desktop"`、`distribution:"myopenbuild"`、`version:"2.6.5-mb1"`、`sequence:1`、`metadata.targets` 各 key 带 `signature`（base64）+ OSS URL。
- **签名自证**：用同一公钥验签一个 target（可选加强：把 manifest 喂给钉版 rune-update 的验证路径——E2E T8 会真实验证，此处略）。
- 重跑 feed 带 `--prev-manifest D:\tmp\p3-t5-feed\update\api\dev\desktop\myopenbuild` → sequence=2；带 `--sequence 1 --prev-manifest <同一文件>` → die `does not advance`（回滚守卫只对比 --prev-manifest 传入的已发布 manifest；无该 flag 时显式 sequence 按设计被接受）。
- `bun script/mb/release.ts upload --out D:\tmp\p3-t5-feed`（dry）→ 打印 [dry] ossutil 计划，含 releases/2.6.5-mb1/ 各产物。
- `bun script/mb/release.ts verify --tag v2.6.5-mb1 --out D:\tmp\p3-t5-feed --binary-origin http://127.0.0.1:1`（预期 GET 失败 die——证明 verify 真发 GET；本地存在门先过）。

- [x] **Step 7: Commit**

```pwsh
git add script/mb/release.ts docs/fork/CHANGELOG-my.md
git commit -m "feat(mb): sign releases and wire engine-mirror pipeline"
```

**控制器记账**：✅ commit `1de72824b3`（2 files, +121/-67）；spec review 12/12 SPEC COMPLIANT（签名编排/信封/sequence/upload 引擎树/verify 新路径/engine-mirror 分发逐项确证，beta/yml/blockmap/sha512 零残留，21 pass）；执行记录见文末。**Step 6 干跑待 T6 落地后回跑**（控制器执行，证据记 T6）。

---

### Task 6: engine.ts 镜像 + Rust SOURCE 常量改指

**Files:**
- Create: `script/mb/engine.ts`
- Create: `script/mb/engine.test.ts`
- Modify: `packages/desktop/crates/browser-pane/src/source.rs`（L55/58/63/70 四处 URL + 头部注释）
- Modify: `packages/desktop/features/office/src/engine/source.rs`（L48/51/56/63 四处 URL + 头部注释）

**背景**：引擎镜像（设计 §4/§5）：拉上游 index → 选 fork 兼容 revision 版本 → 下载选中平台产物 → sha256 验证 → URL 重写到 fork origin → 出镜像 index（top=兼容版、history=[]、distribution 保留 `opencode`）。产物字节不动 → 客户端 Authenticode 钉照样验。Rust 侧 RELEASE_SOURCE 8 处 URL 换 host，**路径与 app slug 不动**（契约 §7）。engine-revision guardrail 输入集从 apps/browser-engine 依赖图派生，source.rs 属 app 侧不在其中 → 不触发 revision bump（出口门 --list 验证）。

- [x] **Step 1: 写 engine.test.ts（先失败）**

`script/mb/engine.test.ts`：

```ts
import { describe, expect, test } from "bun:test"
import { compatibleVersion, mirrorIndex, platformKeys, revisionOf, selectTargets, type EngineIndex } from "./engine"

const target = (file: string) => ({ url: `https://opencode.ai/files/bin/latest-158.0.7-69-1/${file}`, size: 100, sha256: "b".repeat(64) })

const index = (overrides: Partial<EngineIndex> = {}): EngineIndex => ({
  channel: "latest",
  name: "browser-engine",
  distribution: "opencode",
  version: "158.0.7-76",
  metadata: {
    notes_url: "https://github.com/anomalyco/opencode",
    targets: {
      "windows-x64": target("OpenCode-Browser-Engine-158.0.7.76-windows-x64.tar.zst"),
      "windows-x64-cef": target("OpenCode-Browser-Engine-CEF-158.0.7.76-windows-x64.tar.zst"),
      "windows-x64-wrapper": target("OpenCode-Browser-Engine-Wrapper-158.0.7.76-windows-x64.tar.zst"),
      "linux-x64": target("OpenCode-Browser-Engine-158.0.7.76-linux-x64.tar.zst"),
    },
    history: [
      { version: "158.0.7-71", targets: { "windows-x64": target("old-71.tar.zst") } },
      {
        version: "158.0.7-69",
        targets: {
          "windows-x64": target("OpenCode-Browser-Engine-158.0.7.69-windows-x64.tar.zst"),
          "windows-x64-cef": target("OpenCode-Browser-Engine-CEF-158.0.7.69-windows-x64.tar.zst"),
          "windows-x64-wrapper": target("OpenCode-Browser-Engine-Wrapper-158.0.7.69-windows-x64.tar.zst"),
        },
      },
    ],
    revoked_versions: [],
  },
  ...overrides,
})

describe("revisionOf", () => {
  test("the revision is the fourth dot/dash segment", () => {
    expect(revisionOf("158.0.7-69")).toBe(69)
    expect(revisionOf("0.5.1-11")).toBe(11)
    expect(revisionOf("158.0.7")).toBeUndefined()
    expect(revisionOf("158.0.7-x")).toBeUndefined()
  })
})

describe("compatibleVersion", () => {
  test("a compatible top version wins without history", () => {
    const found = compatibleVersion(index({ version: "158.0.7-69" }), 69)
    expect(found.version).toBe("158.0.7-69")
  })

  test("an incompatible top falls back to the first compatible history entry", () => {
    const found = compatibleVersion(index(), 69)
    expect(found.version).toBe("158.0.7-69")
    expect(found.targets["windows-x64-cef"]).toBeDefined()
  })

  test("no compatible version anywhere fails loudly", () => {
    expect(() => compatibleVersion(index(), 99)).toThrow(/no browser-engine version with revision 99/)
  })
})

describe("platformKeys / selectTargets", () => {
  test("browser splits into cef + wrapper + combined, office is single", () => {
    expect(platformKeys("browser-engine", "windows-x64")).toEqual(["windows-x64-cef", "windows-x64-wrapper", "windows-x64"])
    expect(platformKeys("office-engine", "windows-x64")).toEqual(["windows-x64"])
  })

  test("selection keeps only the requested platforms and fails on empty", () => {
    const selected = selectTargets("browser-engine", index().metadata.history![1]!.targets, ["windows-x64"])
    expect(Object.keys(selected).sort()).toEqual(["windows-x64", "windows-x64-cef", "windows-x64-wrapper"])
    expect(() => selectTargets("browser-engine", index().metadata.history![1]!.targets, ["macos-arm64"])).toThrow(/no targets/)
  })
})

describe("mirrorIndex", () => {
  test("rewrites urls to the fork origin, pins the compatible top, empties history", () => {
    const compatible = compatibleVersion(index(), 69)
    const selected = selectTargets("browser-engine", compatible.targets, ["windows-x64"])
    const mirror = mirrorIndex(index(), { version: compatible.version, targets: selected }, "https://myopenbuild.oss-cn-beijing.aliyuncs.com")
    expect(mirror.version).toBe("158.0.7-69")
    expect(mirror.distribution).toBe("opencode")
    expect(mirror.name).toBe("browser-engine")
    expect(mirror.channel).toBe("latest")
    expect(mirror.metadata.history).toEqual([])
    expect(mirror.metadata.targets["windows-x64-cef"]!.url).toBe(
      "https://myopenbuild.oss-cn-beijing.aliyuncs.com/engines/browser-engine/158.0.7-69/OpenCode-Browser-Engine-CEF-158.0.7.69-windows-x64.tar.zst",
    )
    expect(mirror.metadata.targets["windows-x64-cef"]!.sha256).toBe("b".repeat(64))
    expect(mirror.metadata.targets["windows-x64-cef"]!.size).toBe(100)
  })
})
```

跑：`cd script/mb; bun test engine.test.ts` → 预期 FAIL（engine.ts 不存在）。

- [x] **Step 2: 写 engine.ts**

`script/mb/engine.ts`：

```ts
#!/usr/bin/env bun
// Engine mirror (design §4/§5, docs/fork/rune-feed-contract.md §7): pulls the upstream engine
// index, picks the version compatible with this fork's ENGINE_REVISION pins, downloads the
// selected platform archives, verifies sha256, and emits a mirror index whose URLs point at the
// fork binary origin. Archive bytes are untouched, so upstream's Authenticode signatures still
// verify client-side at install time (url is not in any signing payload). The mirror-time check
// is sha256 transport integrity — script/mb stays zero-dependency and cannot inspect signatures
// inside the archives; the client's publisher pin does that (E2E proves it on a loopback site).

import { createHash } from "node:crypto"
import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

/** The fork's pinned engine revisions (crates/browser-pane ENGINE_REVISION, office installer). */
export const ENGINE_REVISIONS: Record<string, number> = { "browser-engine": 69, "office-engine": 11 }
export const UPSTREAM_API = "https://opencode.ai/update/api"

export interface EngineTarget {
  url: string
  size: number
  sha256: string
}

export interface EngineIndex {
  channel: string
  name: string
  distribution: string
  version: string
  metadata: {
    targets: Record<string, EngineTarget>
    history?: Array<{ version: string; targets: Record<string, EngineTarget> }>
    revoked_versions?: string[]
    notes_url?: string
    github?: unknown
  }
}

/** `<base>-<revision>`: the revision is the fourth segment after '.' / '-' splits. */
export function revisionOf(version: string): number | undefined {
  const parts = version.split(/[.-]/)
  if (parts.length !== 4) return undefined
  const revision = Number(parts[3])
  return Number.isInteger(revision) && revision >= 0 ? revision : undefined
}

/** The newest index version whose revision matches the pin: the top, else the first history entry. */
export function compatibleVersion(index: EngineIndex, revision: number): { version: string; targets: Record<string, EngineTarget> } {
  if (revisionOf(index.version) === revision) return { version: index.version, targets: index.metadata.targets }
  for (const entry of index.metadata.history ?? []) {
    if (revisionOf(entry.version) === revision) return { version: entry.version, targets: entry.targets }
  }
  throw new Error(`no ${index.name} version with revision ${revision} in the upstream index (top ${index.version})`)
}

/** Target keys for one platform: browser splits into cef + wrapper (+ combined fallback). */
export function platformKeys(artifact: string, platform: string): string[] {
  return artifact === "browser-engine" ? [`${platform}-cef`, `${platform}-wrapper`, platform] : [platform]
}

export function selectTargets(artifact: string, targets: Record<string, EngineTarget>, platforms: string[]): Record<string, EngineTarget> {
  const selected: Record<string, EngineTarget> = {}
  for (const key of platforms.flatMap((platform) => platformKeys(artifact, platform))) {
    const target = targets[key]
    if (target) selected[key] = target
  }
  if (Object.keys(selected).length === 0) throw new Error(`no targets for platforms ${platforms.join(", ")} in the index`)
  return selected
}

/** The mirror envelope: pinned-compatible version on top, URLs rewritten, history emptied. */
export function mirrorIndex(
  index: EngineIndex,
  compatible: { version: string; targets: Record<string, EngineTarget> },
  binaryOrigin: string,
): EngineIndex {
  const targets: Record<string, EngineTarget> = {}
  for (const [key, target] of Object.entries(compatible.targets)) {
    const file = target.url.split("/").pop()!
    targets[key] = { ...target, url: `${binaryOrigin}/engines/${index.name}/${compatible.version}/${file}` }
  }
  return {
    channel: index.channel,
    name: index.name,
    distribution: index.distribution,
    version: compatible.version,
    metadata: {
      ...(index.metadata.notes_url ? { notes_url: index.metadata.notes_url } : {}),
      targets,
      history: [],
      revoked_versions: index.metadata.revoked_versions ?? [],
    },
  }
}

/** Downloads one archive and verifies its sha256 against the upstream index entry. */
async function fetchVerified(url: string, expectedSha256: string, dest: string): Promise<void> {
  const response = await fetch(url, { cache: "no-store" })
  if (!response.ok) throw new Error(`engine download GET ${url} -> ${response.status}`)
  const bytes = new Uint8Array(await response.arrayBuffer())
  const actual = createHash("sha256").update(bytes).digest("hex")
  if (actual !== expectedSha256) throw new Error(`engine sha256 mismatch for ${url}: expected ${expectedSha256}, got ${actual}`)
  await mkdir(path.dirname(dest), { recursive: true })
  await writeFile(dest, bytes)
}

/** The engine-mirror orchestration (release.ts dispatches here). */
export async function engineMirror(opts: {
  channel: "latest" | "dev"
  artifacts: string[]
  platforms: string[]
  outDir: string
  binaryOrigin: string
}): Promise<void> {
  for (const artifact of opts.artifacts) {
    const revision = ENGINE_REVISIONS[artifact]
    if (revision === undefined) throw new Error(`unknown engine artifact ${artifact}`)
    const response = await fetch(`${UPSTREAM_API}/${opts.channel}/${artifact}/opencode`, { cache: "no-store" })
    if (!response.ok) throw new Error(`upstream index GET ${artifact} (${opts.channel}) -> ${response.status}`)
    const index = (await response.json()) as EngineIndex
    const compatible = compatibleVersion(index, revision)
    const selected = selectTargets(artifact, compatible.targets, opts.platforms)
    const mirror = mirrorIndex(index, { version: compatible.version, targets: selected }, opts.binaryOrigin)
    for (const [key, target] of Object.entries(mirror.metadata.targets)) {
      const upstream = selected[key]!
      const file = upstream.url.split("/").pop()!
      const dest = path.join(opts.outDir, "engines", artifact, compatible.version, file)
      await fetchVerified(upstream.url, upstream.sha256, dest)
      console.log(`engine-mirror: ${artifact} ${key} ${file} (${target.size} bytes) sha256 ok`)
    }
    const feedFile = path.join(opts.outDir, "update", "api", opts.channel, artifact, "opencode")
    await mkdir(path.dirname(feedFile), { recursive: true })
    await writeFile(feedFile, JSON.stringify(mirror, null, 2) + "\n")
    console.log(`engine-mirror: ${path.relative(opts.outDir, feedFile)} (version ${compatible.version}, ${Object.keys(selected).length} targets)`)
  }
}
```

- [x] **Step 3: 测试全绿**

```pwsh
cd script/mb
bun test
```

预期：engine.test 全套件 pass + 既有全绿。

- [x] **Step 4: Rust SOURCE 常量 8 处改指**

`packages/desktop/crates/browser-pane/src/source.rs`：四处 `"https://opencode.ai/update/api/{latest|dev}/browser-engine/opencode"` → `"https://myopenbuild.com/update/api/{latest|dev}/browser-engine/opencode"`（L55 stable/latest、L58 dev、L63 None-debug、L70 local-debug；**路径段与 app slug `opencode` 保留**——契约 §7）。头部注释 L4 `opencode.ai/update` 措辞改为 `myopenbuild.com/update`（描述信封来源；注释不受 brand check 扫描，但保持事实准确）。

`packages/desktop/features/office/src/engine/source.rs`：同样四处（L48/51/56/63）`office-engine/opencode` URL host 替换 + 头部注释 L3 同步。

**不动**：DEV_TRUST 各平台钉（`publisher:Anomaly Innovations, Inc https://anoma.ly/`、`publisher:5NZ4Q7NXJ4`）、TARGET 常量、CEF_TRUST 机制、debug env 覆盖机制。

- [x] **Step 5: 构建验证 + guardrail 输入集核验**

```pwsh
# cwd = packages/desktop
# 注：裸 -p browser-pane 不含 engine 特性（source.rs 被 cfg 排除且 office 缺 Win32_Security
# 特性统一——上游自带潜在缺陷，residual 登记），用等价特性集才真正编译 source.rs：
cargo build -p browser-pane --features browser-pane/engine -p opencode-feature-office 2>&1 | Tee-Object D:\tmp\p3-t6-build-engine.log
bun scripts/guardrails/engine-revision.mjs --list
bun scripts/guardrails/office-engine-revision.mjs --list
```

预期：构建 exit 0 零新警告；两个 `--list` 输出均**不含** browser-pane/src/source.rs 与 office engine/source.rs（app 侧不在引擎输入集）→ 无需 revision bump。若 --list 参数不存在，读脚本头部用法后以正确参数列输入集。

- [x] **Step 6: 真实镜像干跑（windows-x64 子集，dev channel）**

```pwsh
bun script/mb/release.ts engine-mirror --out D:\tmp\p3-t6-mirror --channel dev --platforms windows-x64 --binary-origin https://myopenbuild.oss-cn-beijing.aliyuncs.com
```

预期：下载 browser cef+wrapper+combined（~400MB）与 office（~15MB）产物，逐条 `sha256 ok`；出 `update/api/dev/{browser,office}-engine/opencode` 两 feed；读 feed 确认 version=158.0.7-69 / 0.5.1-11、history=[]、URL 指 OSS engines/ 路径。网络受阻则 --offline 不适用（需真下载）——登记 BLOCKED 升级。

- [x] **Step 7: 回跑 T5 Step 6 干跑（若尚未跑）+ Commit**

```pwsh
git add script/mb/engine.ts script/mb/engine.test.ts packages/desktop/crates/browser-pane/src/source.rs packages/desktop/features/office/src/engine/source.rs
git commit -m "feat(mb): mirror upstream engine feeds to fork origin"
```

**控制器记账**：✅ commit `a7dcf090a2`（4 files, +235/-10）；spec review 1–7 SPEC COMPLIANT + 镜像字节独立复核 4/4 一致；项 8 证据追认：成功构建日志 = `D:\tmp\p3-t6-build-engine.log`（等价特性集，Finished 27.49s 零警告），`p3-t6-build.log` = 裸 -p 失败日志（上游缺陷证明链），`p3-t6-baseline.log` = stash 复现。T5 Step 6 干跑证据齐全（sequence 1→2→回滚 die、upload dry、verify GET die）已勾选。执行记录见文末。residual：office Cargo.toml 缺 Win32_Security（上游自带）+ 全平台镜像 Phase 4 前置。

---

### Task 7: docs 对齐 + residual 登记

**Files:**
- Modify: `docs/fork/rune-feed-contract.md`（§4/§5/§6/§8）
- Modify: `packages/desktop/docs/trying-opencode-rune.md`（L16 update-check URL + 引擎源）
- Modify: `packages/desktop/docs/releasing.md`（L9 feed URL + 显示名）
- Modify: `docs/fork/registry.md`（residual/核验登记）

**背景**：把 Phase 3 实施中确证的事实落盘契约真源；对齐 Phase 2 遗留的 docs↔brand 事实差（交接简报第 8 项）；登记 residual。

- [x] **Step 1: 契约 §5 构建命令修正**

`docs/fork/rune-feed-contract.md` §5 工具段（L130-134）替换为：

```md
工具（`crates/rune-update/src/bin/rune_update_sign.rs`，二进制名
`rune-update-sign`，Cargo.toml `required-features = ["manifest-sign"]`）。
**构建必须在钉版 rune checkout 目录内**（desktop workspace 内构建报
`cannot specify features for packages outside of workspace`）：

```
cd <钉版 rune checkout>
cargo build -p rune-update --bin rune-update-sign --features manifest-sign --offline
```

产物 `<checkout>/target/debug/rune-update-sign.exe`；release.ts 经
`MB_RUNE_UPDATE_SIGN` env 指向它（默认 PATH 查找）。
```

- [x] **Step 2: 契约 §6 sequence 政策落盘**

§6 末尾"sequence 生命周期（fork 政策缺口，显式后置）"段替换为：

```md
**sequence 生命周期（fork 政策，Phase 3 落地）**：显式 `--sequence` 覆盖
（必须为正整数且 > 已发布 sequence，防回滚）> `--prev-manifest` 指向的已发布
manifest.sequence + 1 > 首发 1。**已发布 feed 文件本身即计数器**（站点仓
public/ 内的上一版 manifest，或上次 feed 输出），无独立状态文件。
`enforce_monotonic_sequence: true` 在客户端持久化比较（SequenceState）。
```

- [x] **Step 3: 契约 §4 公钥集合措辞澄清 + §8 表更新**

§4 "公钥集合"条替换为：

```md
- **公钥集合**：desktop feed 的 Ed25519 信任锚 = fork 自生成钥
  （`TrustPolicy.ed25519_public_keys`，Required）。引擎镜像 feed **不带 Ed25519
  签名**（上游引擎 index 无 signature 字段）——其信任锚是产物内文件的 OS 代码签名，
  上游发布者/team 钉保留在引擎 source crate 的 DEV_TRUST（镜像字节不动照样验）。
  "两把钥"指 fork Ed25519 公钥（updater config.rs）+ 上游 OS 发布者钉（引擎 source.rs），
  分属两个信任层，不在同一 TrustPolicy 内。
```

§8 表 sequence 行改为：`| sequence | 上游单调 | fork 每 channel 独立单调递增（显式 --sequence > 已发布 manifest+1 > 首发 1，第 6 节） |`

§8 表 Ed25519 公钥集合行改为：`| Ed25519 公钥集合 | 上游钥 | fork 自生成钥（desktop feed，Required）；引擎镜像 feed 无 Ed25519 签名（信任 = 上游 OS 发布者钉） |`

- [x] **Step 4: trying/releasing docs 事实差对齐**

`packages/desktop/docs/trying-opencode-rune.md` L16：
- `https://opencode.ai/update/api/dev/desktop/opencode` → `https://myopenbuild.com/update/api/dev/desktop/myopenbuild`
- `https://anoma.ly/release`（浏览器引擎源描述）→ `https://myopenbuild.com/update/api/dev/browser-engine/opencode`（fork 镜像源）
- 其余行为描述（Ctrl+Alt+B、后台下载、Settings 开关）保留。

`packages/desktop/docs/releasing.md` L9：
- `https://opencode.ai/update` → `https://myopenbuild.com/update`
- `OpenCode Dev` → `myopenbuild Dev`、`OpenCode` → `myopenbuild`（仅该句显示名；releasing.md 全文重写归 Phase 4 runbook）。

- [x] **Step 5: registry 登记（控制器执行）**

- Phase 3 处置表：T1–T6 逐条 commit 对应。
- residual 追加：①release.yml L1118 EXPECTED_PUBLISHER 正则 + verify-windows job 适配未签名模式（Phase 4）；②全平台引擎镜像（win-arm64/linux/mac 后补）= Phase 4 发版前置；③浏览器面板 GUI 渲染断言若 T9 回退则 Phase 5 §6.5 必验；④站点资产部署（/update/api/*、changelog.json、manifest.json）Phase 4/5；⑤ocpatch 差分/staged rollout 后续优化；⑥卸载遮蔽 upstream-owned（确认 Phase 2 措辞）。
- 核验登记：is_unified_service（config.rs L165+ active_service_url / build_feed L349-360）与 CLI updater.ts 端点契约零改动确证。
- merge-surface pin：Phase 3 闭合时重算（T10）。

- [x] **Step 6: Commit**

```pwsh
git add docs/fork/rune-feed-contract.md packages/desktop/docs/trying-opencode-rune.md packages/desktop/docs/releasing.md
git commit -m "docs: align feed contract and update docs with phase 3"
```

（registry 改动随控制器记账 commit。）

**控制器记账**：✅ commit `9ec3bf0ad1`（3 files, +27/-14）；spec review 1–6 逐字 SPEC COMPLIANT（唯一标记项 = commit 后 31 秒出现的无关 CI 改动，外部会话已自行提交为 `79173bce25`，树洁净，非 T7 缺口）。registry 同步：T7 处置条 + 零改动核验登记（is_unified_service/build_feed + CLI updater.ts 端点）+ residual ⑥卸载遮蔽 Option A 裁定（Phase 2 T13 措辞更新 + Phase 3 residuals 登记）。residual ①–⑤已随 T6 记账在位。执行记录见文末。

---

### Task 8: 更新链 E2E（harness + 实跑）

**Files:**
- Create: `script/mb/e2e/serve.ts`
- Create: `script/mb/e2e/assert-state.ts`
- Create: `script/mb/e2e/run-update-e2e.ps1`

**背景**：完整更新链在 loopback 测试站 + scratch root 跑通：check→Ed25519 验签（Required，fork 公钥）→sequence 单调→target 选择（windows-x64-zst 优先）→下载→sha256→staging→ready→auto-apply→重启到新版。安全依据见"权威源与关键事实"（未注册 root refresh no-op → 零注册表写入；RUNE_DIRS_ROOT 全隔离；release 新 exe 忽略 debug feed → 无循环）。**fixture 复用声明**：feed 标签 v2.6.5-mb1，payload = T12 my.0 真实字节（内部横幅 `myopenbuild 2.6.5-my.0 (dev)`）——intentional，执行记录登记；外层产物名经硬链接重标为 mb1（字节不动，满足 feed 版本守卫）；Phase 5 真 my.1→my.2。

**前置修复（第一轮 NEEDS_CONTEXT 裁定，控制器已落地）**：①根因 A（T3 接线遗漏，fork-owned）：features/updater/Cargo.toml 的 rune-update features 缺 `ed25519`（workspace default-features=false，全 workspace 无 crate 启用）→ 钉版 trust.rs 编译为 unavailable 分支，Required fail-closed 报 "Ed25519 signature verification is unavailable on this build/target"；一行补齐。②根因 B（上游设计语义，不改产品代码）：opencode-storage WAL + `locking_mode=EXCLUSIVE` 明示外部读者须等进程退出 → assert-state.ts 改快照副本读（db + -wal 复制到临时目录，活库绝不打开），轮询容忍 torn copy，post-exit 回退读数（auto-apply 可能抢在轮询前退出；ready 持久化至新 exe reconcile，helper 换文件需数秒）。③根因 C（第二轮，harness/fixture 设计）：钉版 windows stage.rs L77 以**当前运行 exe 文件名**为 exe_name，bundle.rs locate() 要求归档含同名文件；payload 只含 myopenbuild-desktop.exe → runner 复制名改 `myopenbuild-desktop.exe`（单实例键=数据文件夹 scratch 隔离、Windows helper 只等父进程 pid、gui_exe_names 兄弟检测仅 macOS——与真实客户端无冲突，控制器已核）；apply 完成信号改 **payload dll 落盘**（debug 单体无 dll；改名后 newExe 路径恒在，原判据失效）。

- [x] **Step 1: serve.ts（静态测试站 + 请求日志）**

`script/mb/e2e/serve.ts`：

```ts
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
```

- [x] **Step 2: assert-state.ts（只读存储断言）**

`script/mb/e2e/assert-state.ts`：

```ts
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
```

- [x] **Step 3: run-update-e2e.ps1（编排器）**

`script/mb/e2e/run-update-e2e.ps1`：

```pwsh
# Local update-chain E2E on a loopback test site, fully isolated under a scratch RUNE_DIRS_ROOT.
# The scratch install root is NOT registered, so win_install::refresh is a no-op and the apply
# writes zero registry entries (pinned rune semantics). Never touches dev2 or real user data.
# All paths derive from parameters/env — no personal path literals (private-strings guardrail).
param(
  [Parameter(Mandatory)] [string]$Artifacts,   # dir with the real T12 payload artifacts (tar.zst/zip/setup.exe)
  [Parameter(Mandatory)] [string]$SignBin,     # rune-update-sign.exe (pinned checkout build)
  [Parameter(Mandatory)] [string]$Runner,      # debug opencode-desktop.exe (no version env: 0.0.1/local)
  [string]$Tag = "v2.6.5-mb1",
  [int]$Port = 47990,
  [switch]$Keep
)
$ErrorActionPreference = "Stop"
$repo = (Resolve-Path (Join-Path $PSScriptRoot "../../..")).Path
$scratch = Join-Path $env:TEMP ("mb-update-e2e-" + [guid]::NewGuid().ToString("N"))
$feed = Join-Path $scratch "feed"
$app = Join-Path $scratch "app"
$root = Join-Path $scratch "root"
New-Item -ItemType Directory -Force $feed, $app, $root | Out-Null
$version = $Tag.Substring(1)
$payloadVersion = (Get-ChildItem $Artifacts -Filter "myopenbuild-*-windows-x64.tar.zst" | Select-Object -First 1).Name -replace '^myopenbuild-(.+)-windows-x64\.tar\.zst$', '$1'
if (-not $payloadVersion) { throw "no windows-x64 tar.zst payload in $Artifacts" }

# 1. Fixture staging: hard-link the real payload bytes under the feed tag's artifact names.
#    Bytes untouched; the inner banner stays $payloadVersion (registered fixture reuse). The
#    release tool's version guard requires artifact names to carry the plan version.
$stage = Join-Path $scratch "payload"
New-Item -ItemType Directory -Force $stage | Out-Null
Get-ChildItem $Artifacts -Filter "myopenbuild-$payloadVersion-windows-x64*" | ForEach-Object {
  New-Item -ItemType HardLink -Path (Join-Path $stage ($_.Name -replace [regex]::Escape($payloadVersion), $version)) -Target $_.FullName | Out-Null
}

# 2. Signed feed via the real pipeline (sequence=1 first release).
$env:MB_RUNE_UPDATE_SIGN = $SignBin
$env:MB_UPDATE_KEY_FILE = Join-Path $env:USERPROFILE ".myopenbuild\update-signing-seed.b64"
bun (Join-Path $repo "script/mb/release.ts") feed --tag $Tag --out $feed --desktop $stage --binary-origin "http://127.0.0.1:$Port"
if ($LASTEXITCODE -ne 0) { throw "feed failed" }

# 3. Payload bytes into the feed tree (hard links, same volume; bytes untouched).
$rel = Join-Path $feed "releases\$version"
New-Item -ItemType Directory -Force $rel | Out-Null
Get-ChildItem $stage | ForEach-Object { New-Item -ItemType HardLink -Path (Join-Path $rel $_.Name) -Target $_.FullName | Out-Null }

# 4. Test site.
$siteLog = Join-Path $scratch "site.log"
$site = Start-Process bun -ArgumentList (Join-Path $repo "script/mb/e2e/serve.ts"), $feed, $Port -RedirectStandardOutput $siteLog -RedirectStandardError (Join-Path $scratch "site.err.log") -PassThru -WindowStyle Hidden
Start-Sleep -Seconds 2

# 5. Runner: copy the debug exe into the scratch install root UNDER THE PAYLOAD EXE NAME (pinned
#    windows staging requires the archive to contain the running exe's file name; apply swaps
#    THIS root, never cargo's). The debug single-file build still reads the debug feed env; the
#    post-apply release thin exe+dll ignores it, so there is no update loop.
Copy-Item $Runner (Join-Path $app "myopenbuild-desktop.exe")
$i18n = Join-Path (Split-Path $Runner) "i18n"
if (Test-Path $i18n) { Copy-Item $i18n (Join-Path $app "i18n") -Recurse }
$env:RUNE_DIRS_ROOT = $root
$env:OPENCODE_RUNE_UPDATE_FEED = "http://127.0.0.1:$Port/update"
$env:OPENCODE_RUNE_AUTO_INSTALL_ON_READY = "1"
$env:OPENCODE_RUNE_UPDATE_INITIAL_DELAY_MS = "2000"
$env:OPENCODE_DESKTOP_ISOLATED_SERVER = "1"
$errLog = Join-Path $scratch "runner.stderr.log"
$outLog = Join-Path $scratch "runner.stdout.log"
$proc = Start-Process (Join-Path $app "myopenbuild-desktop.exe") -RedirectStandardError $errLog -RedirectStandardOutput $outLog -PassThru
Write-Host "runner pid=$($proc.Id) scratch=$scratch payload=$payloadVersion feed=$version"

# 6. Wait for ready state, snapshot, then wait for the apply swap (old exits, new exe runs).
#    State reads go through snapshot copies (the app holds an EXCLUSIVE sqlite lock until exit);
#    torn copies fail and the next poll retries. Auto-apply may quit the app before a poll sees
#    ready, so re-read once after exit (the helper's file swap takes seconds; ready persists).
$sqlite = Join-Path $root "data\myopenbuild\opencode.sqlite"
$deadline = (Get-Date).AddSeconds(180)
$ready = $false
while ((Get-Date) -lt $deadline) {
  Start-Sleep -Seconds 3
  if (Test-Path $sqlite) {
    $raw = bun (Join-Path $repo "script/mb/e2e/assert-state.ts") $sqlite 2>$null
    if ($LASTEXITCODE -eq 0 -and $raw) {
      $state = $raw | ConvertFrom-Json
      if ($state.ready -eq $version) { $ready = $true; break }
    }
  }
  if ($proc.HasExited) { break }
}
if (-not $ready -and (Test-Path $sqlite)) {
  $raw = bun (Join-Path $repo "script/mb/e2e/assert-state.ts") $sqlite 2>$null
  if ($LASTEXITCODE -eq 0 -and $raw) {
    $state = $raw | ConvertFrom-Json
    if ($state.ready -eq $version) { $ready = $true }
  }
}
if (-not $ready) { Get-Content $errLog -Tail 40; Get-Content $siteLog -Tail 20; throw "ready state never reached" }
$state | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $scratch "state-ready.json")
Write-Host "ready=$version sequence state captured"

# If the old process lingers (no auto-quit), close it so the helper can publish.
Start-Sleep -Seconds 20
if (-not $proc.HasExited) { Stop-Process -Id $proc.Id -Force; Write-Host "closed lingering runner to let the helper publish" }
# The runner already carries the payload exe name, so apply completion is the thin payload's
# dll landing beside it (the debug single-file runner has no dll).
$newExe = Join-Path $app "myopenbuild-desktop.exe"
$dll = Join-Path $app "myopenbuild-desktop.dll"
$deadline = (Get-Date).AddSeconds(120)
while ((Get-Date) -lt $deadline -and -not (Test-Path $dll)) { Start-Sleep -Seconds 2 }
if (-not (Test-Path $dll)) { Get-Content $errLog -Tail 40; throw "apply never published the payload dll" }
Start-Sleep -Seconds 5
Get-Process -Name "myopenbuild-desktop","opencode-desktop" -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$app*" } | ForEach-Object { Write-Host "post-apply process: $($_.Name) pid=$($_.Id)"; Stop-Process -Id $_.Id -Force }

# 7. Assertions.
$banner = (& $newExe --version | Out-String).Trim()
$expected = "myopenbuild $payloadVersion (dev)"
if ($banner -ne $expected) { throw "new exe banner '$banner' != '$expected'" }
$siteText = Get-Content $siteLog -Raw
if ($siteText -notmatch "GET /update/api/dev/desktop/myopenbuild\?current=") { throw "no manifest GET with current= in site log" }
if ($siteText -notmatch "GET /releases/$version/myopenbuild-$version-windows-x64\.tar\.zst") { throw "no tar.zst payload GET in site log" }
$errText = Get-Content $errLog -Raw
if ($errText -match "untrusted|verification failed|invalid signature") { throw "trust errors in runner stderr: $errText" }
$final = bun (Join-Path $repo "script/mb/e2e/assert-state.ts") $sqlite | ConvertFrom-Json
$final | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $scratch "state-final.json")
Write-Host "E2E PASS: banner='$banner'; sequence state:"
Write-Host ($final.'rune.lastSequence' | ConvertTo-Json -Compress)
Write-Host "evidence: $scratch (site.log, runner.stderr.log, state-ready.json, state-final.json)"

# 8. Cleanup.
$site | Stop-Process -Force -ErrorAction SilentlyContinue
if (-not $Keep) { Remove-Item -Recurse -Force $scratch -ErrorAction SilentlyContinue }
```

- [x] **Step 4: runner 重建 + 版本确证（headless 安全）**

> **必须重建**：现有 target/debug/opencode-desktop.exe 构建于 T3 之前（9:23 < T3 commit 21:40），不含 fork Ed25519 信任锚与 T6 SOURCE 改指——直接跑 E2E 会用旧信任策略验签失败。无论横幅如何都先重建：

```pwsh
# cwd = packages/desktop；PATH prepend cargo；TMP/TEMP=D:\tmp
Remove-Item Env:OPENCODE_RUNE_VERSION -ErrorAction SilentlyContinue
Remove-Item Env:OPENCODE_RUNE_BUILD_CHANNEL -ErrorAction SilentlyContinue
cargo build -p opencode-desktop 2>&1 | Tee-Object D:\tmp\p3-t8-runner-build.log
```

（background；T3/T6 的 Rust 改动在此构建中一并验证。构建后确证横幅：）

```pwsh
& packages\desktop\target\debug\opencode-desktop.exe --version
```

预期：`myopenbuild 0.0.1 (local)`（无版本 env → dev feed）。若横幅显示其他版本（构建残留 env），清 env 重跑构建。

- [x] **Step 5: 实跑 E2E**

跑前后注册表只读快照（零写入核验，证据归档）：

```pwsh
New-Item -ItemType Directory -Force D:\tmp\p3-t8-evidence | Out-Null
reg query "HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall" /s | Out-File D:\tmp\p3-t8-evidence\reg-uninstall-before.txt -Encoding utf8
reg query "HKCU\Software\Classes\myopenbuild" /s | Out-File D:\tmp\p3-t8-evidence\reg-scheme-before.txt -Encoding utf8
# （键不存在时 reg query 报 "unable to find" —— 记录为 absent，跑后同样 absent 即零差异）
```

```pwsh
$env:TEMP = "D:\tmp"; $env:TMP = "D:\tmp"   # scratch 必须与 payload 同卷（硬链接）
pwsh script/mb/e2e/run-update-e2e.ps1 -Artifacts D:\tmp\p2-t12-pkg -SignBin "<钉版 checkout>\target\debug\rune-update-sign.exe" -Runner packages\desktop\target\debug\opencode-desktop.exe -Keep
```

跑后同命令快照 `-after.txt`，`Compare-Object (Get-Content before) (Get-Content after)` 差异必须为零（任何差异如实报告并归因，绝不掩盖）。

预期输出序列：feed 3 targets sequence=1 → runner pid → `ready=2.6.5-mb1` → （可能 close lingering）→ post-apply process myopenbuild-desktop → `E2E PASS: banner='myopenbuild 2.6.5-my.0 (dev)'` + lastSequence JSON `{"last_sequence":1,…}`。

**失败处置**：读 scratch 三日志定位。预期 transient：①GUI 启动慢（180s 预算充足）；②auto-quit 不发生 → 脚本 20s 后强杀旧进程（helper 继续 publish，设计内）；③storage 尚未建表 → 轮询容忍。若 Ed25519 验签失败 → 检查公钥链（T3）与 --channel wire 值；若 apply 失败 → 读 failed-apply.json（updates 目录）与 stderr，**绝不**改为触真实注册表。限时杀所有 scratch 进程；scratch 数据绝不与 dev2 共享。

- [x] **Step 6: 证据归档 + Commit**

证据（site.log/state-ready.json/state-final.json/runner.stderr.log 摘要）复制到 `D:\tmp\p3-t8-evidence\`（执行记录引用路径）。

```pwsh
git add script/mb/e2e/serve.ts script/mb/e2e/assert-state.ts script/mb/e2e/run-update-e2e.ps1
git commit -m "test(mb): add local update-chain e2e harness"
```

**控制器记账**：✅ 四轮实跑最终 PASS（R4 证据 D:\tmp\p3-t8-evidence\round4\）；spec review 6/6 SPEC COMPLIANT（site GET 恰两条/apply transacted+refresh no-op/注册表 Compare-Object 独立复跑 0 差异/fixture hash 复算一致/28 pass/Cargo.toml+lock 一致）。harness commits `eef5d3f79a`+`03f8f8f7e0`+`05e7738869`+`1668edb260`；产品修复 `4daf6e6dab`（ed25519 feature，T3 接线遗漏）+`9c73152b83`（Cargo.lock）。fixture 复用声明 + 注册表四轮零写入核验登记见执行记录。registry T8 条目已同步。

---

### Task 9: 引擎镜像 E2E（office headless + 浏览器 GUI）

**Files:**
- Create: `script/mb/e2e/run-engine-e2e.ps1`

**背景**：引擎镜像在 loopback 测试站验签跑通。Office 有 headless 钩子 `--office-check <file.docx>`（surfaces/office.rs L83-154：check_ready → 懒下载 → sha256 → Authenticode publisher 验签 → sidecar 渲染 → exit 0）。浏览器无 headless 钩子 → UIA 发 `Ctrl+Alt+B`（trying docs 确证的 Windows 键bind）开面板触发引擎安装。debug 运行时 env 覆盖 source/trust（source.rs inputs()）；`Publisher` 信任对 loopback 放行 → 真实 Authenticode 在测试站跑。**CEF 共享包 contingency**：若 CEF 内文件 publisher 验不过，`OPENCODE_BROWSER_CEF_TRUST=sha256:<cef archive hash>` 钉（Linux 先例，source.rs cef_trust()）。

- [x] **Step 1: run-engine-e2e.ps1**

`script/mb/e2e/run-engine-e2e.ps1`：

```pwsh
# Engine-mirror E2E on a loopback test site: office headless (--office-check) + browser pane
# (UIA Ctrl+Alt+B). Debug env overrides point the engine sources at the test site; the upstream
# publisher pin stays, so real Authenticode verification runs against the mirrored bytes.
param(
  [Parameter(Mandatory)] [string]$Runner,     # debug opencode-desktop.exe
  [int]$Port = 47991,
  [string]$Channel = "dev",
  [string]$Platforms = "windows-x64",
  [switch]$Keep
)
$ErrorActionPreference = "Stop"
$repo = (Resolve-Path (Join-Path $PSScriptRoot "../../..")).Path
$scratch = Join-Path $env:TEMP ("mb-engine-e2e-" + [guid]::NewGuid().ToString("N"))
$feed = Join-Path $scratch "feed"
$root = Join-Path $scratch "root"
New-Item -ItemType Directory -Force $feed, $root | Out-Null
$publisher = "publisher:Anomaly Innovations, Inc https://anoma.ly/"

# 1. Mirror the upstream engines (real download + sha256 verify) into the feed tree.
bun (Join-Path $repo "script/mb/release.ts") engine-mirror --out $feed --channel $Channel --platforms $Platforms --binary-origin "http://127.0.0.1:$Port"
if ($LASTEXITCODE -ne 0) { throw "engine-mirror failed" }
$siteLog = Join-Path $scratch "site.log"
$site = Start-Process bun -ArgumentList (Join-Path $repo "script/mb/e2e/serve.ts"), $feed, $Port -RedirectStandardOutput $siteLog -RedirectStandardError (Join-Path $scratch "site.err.log") -PassThru -WindowStyle Hidden
Start-Sleep -Seconds 2

# 2. Minimal OOXML docx fixture (reproducible; no repo fixture exists).
$docx = Join-Path $scratch "fixture.docx"
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($docx, "Create")
function Add-Entry($zip, $name, $text) {
  $entry = $zip.CreateEntry($name)
  $writer = New-Object System.IO.StreamWriter($entry.Open())
  $writer.Write($text)
  $writer.Dispose()
}
Add-Entry $zip "[Content_Types].xml" '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
Add-Entry $zip "_rels/.rels" '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
Add-Entry $zip "word/document.xml" '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>myopenbuild engine e2e</w:t></w:r></w:p></w:body></w:document>'
$zip.Dispose()

# 3. Office headless: download -> sha256 -> Authenticode -> render -> exit 0.
$env:RUNE_DIRS_ROOT = $root
$env:OPENCODE_DESKTOP_ISOLATED_SERVER = "1"
$env:OPENCODE_OFFICE_ENGINE_SOURCE = "http://127.0.0.1:$Port/update/api/$Channel/office-engine/opencode"
$env:OPENCODE_OFFICE_ENGINE_TRUST = $publisher
$officeOut = Join-Path $scratch "office.stdout.log"
$office = Start-Process $Runner -ArgumentList "--office-check", $docx -RedirectStandardOutput $officeOut -RedirectStandardError (Join-Path $scratch "office.stderr.log") -PassThru -WindowStyle Hidden
if (-not $office.WaitForExit(300000)) { Stop-Process -Id $office.Id -Force; throw "office-check timed out" }
$officeText = Get-Content $officeOut -Raw
Write-Host $officeText
if ($office.ExitCode -ne 0 -or $officeText -notmatch "opened:") { Get-Content (Join-Path $scratch "office.stderr.log") -Tail 30; throw "office-check failed (exit $($office.ExitCode))" }
Write-Host "OFFICE E2E PASS"

# 4. Browser pane via UIA: Ctrl+Alt+B opens the pane, triggering the engine install.
$env:OPENCODE_BROWSER_ENGINE_SOURCE = "http://127.0.0.1:$Port/update/api/$Channel/browser-engine/opencode"
$env:OPENCODE_BROWSER_ENGINE_TRUST = $publisher
$browserErr = Join-Path $scratch "browser.stderr.log"
$browser = Start-Process $Runner -RedirectStandardError $browserErr -RedirectStandardOutput (Join-Path $scratch "browser.stdout.log") -PassThru
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName WindowsBase
$deadline = (Get-Date).AddSeconds(60)
$window = $null
while ((Get-Date) -lt $deadline -and -not $window) {
  Start-Sleep -Seconds 2
  $rootEl = [System.Windows.Automation.AutomationElement]::RootElement
  $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty, $browser.Id)
  # FindAll + largest area: the process also owns tiny IME status windows that FindFirst
  # returns first; the real app window is by far the largest.
  $candidates = $rootEl.FindAll([System.Windows.Automation.TreeScope]::Children, $cond)
  $best = $null; $bestArea = 0
  foreach ($c in $candidates) {
    $r = $c.Current.BoundingRectangle
    $area = $r.Width * $r.Height
    if ($area -gt $bestArea) { $bestArea = $area; $best = $c }
  }
  if ($best -and $bestArea -gt 100000) { $window = $best }
}
if (-not $window) { Stop-Process -Id $browser.Id -Force; throw "browser window never appeared" }
# SetFocus can fail on Rune windows; fall back to Win32 SetForegroundWindow.
try { $window.SetFocus() } catch {
  Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class Fg {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
}
"@
  [Fg]::SetForegroundWindow([IntPtr]$window.Current.NativeWindowHandle) | Out-Null
}
Start-Sleep -Seconds 2
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.SendKeys]::SendWait("^%b")   # Ctrl+Alt+B
# Engine install budget: ~200MB loopback download + per-file Authenticode.
$engineDeadline = (Get-Date).AddSeconds(300)
$installed = $false
while ((Get-Date) -lt $engineDeadline) {
  Start-Sleep -Seconds 5
  $engineDirs = Get-ChildItem $root -Recurse -Directory -Filter "browser-engine" -ErrorAction SilentlyContinue
  foreach ($dir in $engineDirs) {
    if (Get-ChildItem $dir.FullName -Recurse -Filter "*.exe" -ErrorAction SilentlyContinue) { $installed = $true; break }
  }
  if ($installed) { break }
  $err = Get-Content $browserErr -Raw -ErrorAction SilentlyContinue
  if ($err -match "distrust|untrusted") { break }
}
$errText = Get-Content $browserErr -Raw -ErrorAction SilentlyContinue
if ($errText -match "distrust|untrusted") {
  Write-Host "publisher distrust detected; CEF sha256 contingency applies (see plan T9)"
  Write-Host $errText
}
# Screenshot evidence before kill.
Add-Type -AssemblyName System.Drawing
$bounds = $window.Current.BoundingRectangle
$bmp = New-Object System.Drawing.Bitmap ([int]$bounds.Width), ([int]$bounds.Height)
$gfx = [System.Drawing.Graphics]::FromImage($bmp)
$gfx.CopyFromScreen([int]$bounds.X, [int]$bounds.Y, 0, 0, $bmp.Size)
$bmp.Save((Join-Path $scratch "browser-pane.png"))
$gfx.Dispose(); $bmp.Dispose()
Stop-Process -Id $browser.Id -Force
Get-Process -Name "opencode-desktop","myopenbuild-desktop","*browser-engine*" -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$root*" -or $_.Name -like "*browser-engine*" } | Stop-Process -Force -ErrorAction SilentlyContinue
if (-not $installed) { throw "browser engine never installed (see browser.stderr.log; UIA fallback rule in plan)" }
Write-Host "BROWSER E2E PASS (engine installed + pane screenshot)"
Write-Host "evidence: $scratch"

# 5. Cleanup.
$site | Stop-Process -Force -ErrorAction SilentlyContinue
if (-not $Keep) { Remove-Item -Recurse -Force $scratch -ErrorAction SilentlyContinue }
```

（注：`SendKeys` 需要 `System.Windows.Forms` assembly——脚本中 Add-Type 顺序已含；若 UIA SetFocus 失败，用 `$window.Current.NativeWindowHandle` + Win32 SetForegroundWindow 兜底，T13 UIA 助手同款。）

- [x] **Step 2: 实跑**

```pwsh
$env:TEMP = "D:\tmp"; $env:TMP = "D:\tmp"   # scratch 落 D 盘（引擎下载+安装 ~1GB，避免 C 盘容量）
pwsh script/mb/e2e/run-engine-e2e.ps1 -Runner packages\desktop\target\debug\opencode-desktop.exe -Keep
```

预期：engine-mirror 下载 sha256 ok → `OFFICE E2E PASS`（stdout `office: … opened: 1 pages, 0 sheets`）→ 浏览器窗口 → Ctrl+Alt+B → 引擎安装 → `BROWSER E2E PASS` + 截图。

**失败处置与回退裁定**：
- office 最小 docx 解析失败 → 换更完整 OOXML（加 word/_rels/document.xml.rels + styles.xml 空壳）重试一次；仍失败 → 登记 BLOCKED 细节升级。
- CEF publisher distrust → 从镜像 index 取 cef archive sha256，设 `$env:OPENCODE_BROWSER_CEF_TRUST="sha256:<hash>"` 重跑浏览器段（Linux 先例，信任仍 fail-closed）。
- **UIA 回退规则**：Ctrl+Alt+B 两次尝试后面板仍不开 → 断言降级为"引擎下载+验签+安装目录证据"（scratch browser-engine 目录 + stderr 无 distrust + 站点日志 cef/wrapper GET），渲染断言显式登记 Phase 5 §6.5 必验；控制器裁定后 Phase 3 门仍可以 OFFICE PASS + BROWSER 安装证据闭合。
- 限时杀所有 scratch 进程（含 browser-engine sidecar）；绝不触 dev2。

- [x] **Step 3: 证据归档 + Commit**

证据复制 `D:\tmp\p3-t9-evidence\`（office stdout、browser-pane.png、site.log、镜像 feed）。

```pwsh
git add script/mb/e2e/run-engine-e2e.ps1
git commit -m "test(mb): add engine mirror e2e harness"
```

**控制器记账**：✅ 两轮实跑 + IME 安全加固，入库 harness 可复现跑通（OFFICE PASS + BROWSER 安装证据）；spec review 6/7 → 唯一 minor（注释 IME 专名）控制器 inline 修复后全合规。harness commits `3d98449150`+`6c9dfe18c4`+`19d8f3d894`。**渲染断言降级**（预授权 UIA 回退）：chord Session 作用域 + 端口 3084 被 dev2 占用 → 安装证据闭合，**渲染登记 Phase 5 §6.5 必验**。CEF contingency 未触发（零 distrust）。执行记录 + registry T9 条目 + residuals 渲染延期已同步。

---

### Task 10: 出口门 + 闭合记账

**Files:**
- Modify: `docs/fork/registry.md`（处置表闭合、merge-surface pin 重算、Phase 4 交接）
- Modify: 本计划（全勾选 + 执行记录 + 交接简报）

**出口判据（设计 §Phase 骨架 Phase 3 行）**：本地 feed 契约校验过；引擎镜像验签过；更新 E2E 在测试站点跑通。

- [x] **Step 1: 测试门**

```pwsh
cd script/mb
bun test
cd ../brand
bun test
```

预期：script/mb 全绿（plan/feed/engine/changelog）；script/brand 全绿（117+1 基线）。

- [x] **Step 2: 同步门 + brand check**

```pwsh
# repo root
bun script/brand/rust.ts --check
bun script/brand/check.ts
```

预期：`30 strings + 1 byte arrays`；brand check exit 0（文件数与 Phase 2 基线相当，零泄漏）。

- [x] **Step 3: guardrails 全量（仅出口跑）**

```pwsh
# cwd = packages/desktop
pwsh scripts/guardrails.ps1
```

预期：14/14 绿。关注：engine-revision/office-engine-revision（source.rs 不在输入集，T6 已证）、private-strings（e2e 脚本 env 派生路径）、Rule 8 ≤800 行（config.rs 删减后更短）。

- [x] **Step 4: 根门**

```pwsh
# repo root
bun run check
```

预期：35/35 任务绿（警告全存量）。

- [x] **Step 5: 最终构建确证**

T8 runner 构建已含 T3/T6 全部 Rust 改动且 E2E 实跑通过 → 构建门已由实跑覆盖；若 T8 后无 Rust 改动则无需重复构建（登记即可）。

- [x] **Step 6: registry 闭合 + merge-surface pin 重算**

- Phase 3 pending 段 → 处置表（T1–T9 逐条 commit）。
- merge-surface pin：`git diff v2.6.5..HEAD --stat` 路径数/commit 数重算（Phase 2 基线 1315 文件/93 commits；注意闭合 commit 前数值会略增，以最终 HEAD 为准）。
- Phase 4 交接简报：出口结果表 + Phase 4 范围（设计 §5：CI/Flow/runbook/发版管线；script/mb 已就绪；.aliyun/runbook 取回；release.yml verify-windows 适配；全平台引擎镜像；win-arm64 MSVC ARM64 组件 + WSL sudo 前置）+ 公开动作清单（OSS 上传/npm/真 tag 须确认）。

- [x] **Step 7: 计划闭合 commit**

```pwsh
git add docs/superpowers/plans/2026-12-22-rune-upgrade-phase3.md docs/fork/registry.md
git commit -m "docs: close phase 3 plan and registry"
```

---

## Self-Review 记录（撰写时已执行）

1. **Spec 覆盖**：设计 §4 七项（feed 重写/Ed25519 双模式/引擎镜像/beta 退役/ocpatch 不做/CLI 不变/两源保留）→ T2–T6；交接简报 9 项 → T1(取回)/T4(feed)/T3(信任)/T7(is_unified 核验)/T6(镜像)/T7(ocpatch residual)/T2(beta)/T7(卸载遮蔽措辞)/T7(trying 对齐)/T7(CLI 核验)；§6 验收第 5 项桌面+引擎部分 → T8/T9（npm/站点/真 tag 归 Phase 4/5）。
2. **占位符扫描**：无 TBD/TODO；唯一运行时生成值 = T3 公钥 base64（keygen 实际输出填入，指令精确）。
3. **类型一致性**：feed.ts 导出（wireChannel/desktopFeedPath/cliApiPath/toUnifiedEnvelope/nextSequence/classifyDesktopAsset/buildManifestChannel/buildCliApi/ReleaseFile/SignedReleaseV1/UnifiedManifest/TargetArtifact）与 T5 imports、T4 测试、T6 engine.ts 独立接口逐一对应；engine.ts `engineMirror` 签名与 T5 分发调用一致；e2e 脚本参数与 T8/T9 实跑命令一致。

---

## 执行记录

### T1 — 取回 script/mb + CHANGELOG-my.md（闭合）

- implementer DONE；spec review 合规（唯一标记 = 控制器计划修订未提交，非任务越界，随本记账入库）。
- commit `b8b0ed348d`（8 files, 948 insertions）；`git diff origin/main HEAD -- script/mb docs/fork/CHANGELOG-my.md` 为空（逐字节一致）。
- 测试：17 pass / 0 fail（plan 5 + feed 9 + changelog 3；撰写时估算 18，以实际为准）。
- CHANGELOG-my.md 三小节确证：v2.5.1-my.3/my.2（2026-12-19）、my.1（2026-12-18）。
- 计划落盘后自审修正 6 处：assert-state.ts 值 JSON 解析（storage set_json 写 value.to_string()，ready 列带引号）；T8 fixture 硬链接重命名 staging（feed 版本守卫拒绝 my.0 产物名 under mb1 tag）；T5 upload blockmap 行退役；T2 npmTag 类型去 beta；T9 Add-Type 顺序（SendKeys 前置 assembly）；T5 干跑 staging 命令。
- T2/T3/T5 锚点预核验（行级）：plan.ts L5/L15/L18/L24-29/L47-49；config.rs L265/L301-315/L317-335/L337-345（MAC_SIGNING_TEAM 仅 L307/313 消费，debug_skip_gatekeeper 定义留用 config_os.rs L338）；rust.ts generate() L44-51 与 --check 消息 L80/L84；rust.test.ts &str 正则不受字节数组影响；release.ts upload L303-335（.published marker L330-332）/verify L339-364（api 行 + latest*.yml 枚举）；changelog.ts parseForkChangelog/buildChangelog 契约。

### T2 — plan.ts beta 退役（闭合）

- implementer DONE_WITH_CONCERNS（唯一 concern = 控制器计划修正未提交，非任务越界；先行提交 `f37d1fddb2` 后树洁净）；spec review SPEC COMPLIANT。
- TDD 红：4 pass / 1 fail（恰为新拒绝测试，Received channel:"beta"）；绿：17 pass / 0 fail，47 expect()。
- commit `4693ec37f1`（plan.ts + plan.test.ts，+6/-10）；行为抽查：my.1→stable/latest/publishNpm true、mb1→dev/dev/false、beta-my.3 抛 Unsupported release tag。
- 范围外残留（设计内）：release.ts beta 注释/notes 逻辑 → T5 整体重写；Rust beta 身份常量保留（共存守卫 load-bearing）。
- T6 前置核验：browser-pane crate 实名 `browser-pane`（计划 T6 构建命令已修正）；office = `opencode-feature-office`；desktop = `opencode-desktop`；两处 source.rs RELEASE_SOURCE 各 4 URL（L55/58/63/70、L48/51/56/63）行级确证；engine-revision.mjs --list 存在（L298）。

### T3 — Ed25519 身份链（闭合）

- implementer DONE；spec review 8/8 SPEC COMPLIANT（安全关键从严：公钥链逐字节、config.rs 恰四处、种子隔离、生成物锁步）。
- 密钥：public_key_base64 `8VkkqPE7aUlCuaLbaGTiQVZzTZIeI7/uVo+Z6nJ1IlI=`（hex f15924a8f13b694942b9a2db6864e24156734d921e23bfee568f99ea72752252）；种子 `C:\Users\Administrator\.myopenbuild\update-signing-seed.b64`（repo 外，45 字节，从未打印/入库；keygen 前确证不存在，无覆盖）。
- TDD 红：新字节数组测试 match=null（3 pass / 2 fail；--check 测试首跑 5000ms 超时为 Windows 子进程首启环境性延迟，非代码问题）；绿：script/brand 118 pass / 0 fail（412 expect，含 byte-for-byte 重生成一致与 --check 自证）。
- 构建：`cargo build -p opencode-feature-updater` exit 0（3m57s，D:\tmp\p3-t3-build.log），零真实警告（warning|error 匹配仅 thiserror crate 名）。
- 同步门：`30 strings + 1 byte arrays`；brand check 3123 文件零泄漏。script/mb 17 pass 不受影响。
- commit `8e2420dae1`（5 files, +51/-48）；保留项消费点核验：debug_skip_gatekeeper→config_os.rs L338、EXPECTED_PUBLISHER→release.yml verify-windows（Phase 4 适配前保留）、TEAM_BUNDLE_ID→共存守卫。
- residual：release.yml EXPECTED_PUBLISHER 正则 + verify-windows 适配 = Phase 4（registry Phase 3 段已登记）。

### T4 — feed.ts 重写为 unified 契约（闭合）

- implementer DONE（零偏离，逐字照抄）；spec review SPEC COMPLIANT（导出面精确、旧 yml 契约干净断裂、语义行为抽查确证）。
- TDD 红：`SyntaxError: Export named 'cliApiPath' not found`（0 pass / 1 fail / 1 error，预期缺失导出）；绿：21 pass / 0 fail（feed 13 + plan 5 + changelog 3，60 expect）。
- commit `75ee8d9059`（feed.ts + feed.test.ts，+250/-178）；旧导出 buildDesktopYml/stringifyDesktopYml/desktopFeedFile + sha512/blockmap 字段全删（git grep 零匹配）。
- 行为抽查：nextSequence(undefined)=1、nextSequence({sequence:7},7) 抛 does not advance、setup.exe→windows-x64-setup。
- 非阻塞观察（审查登记）：arm64 zip/-setup 分类由共享正则支持但测试仅断言 arm64 zst；required 真值判断（false 省略）符合契约语义；两新文件末尾无换行（纯风格）。
- 预期残留：release.ts L35/38/40 import + L125/150/155 旧导出引用 → T5 整体重写修复。
- T5/T6 前置核验：release.ts 全锚点行级吻合（parseArgs L69/hashFile L87/Collected L107/blockmap L328/marker L330/verify L348-355/main L372-378）；CHANGELOG-my.md mb1 插入点 L10 确证；dev 频道上游索引实时确证含兼容版（browser -69 history[4]、office -11 history[3]）；三份上游信封素材在位。

### T5 — release.ts 签名编排重写（代码闭合，干跑待 T6）

- implementer DONE（零偏离，逐字照抄；从未运行 release.ts）；spec review 12/12 SPEC COMPLIANT。
- commit `1de72824b3`（release.ts + CHANGELOG-my.md，+121/-67）；beta/yml/blockmap/sha512/electron-builder grep 零匹配；npm/npm-visible/makeOss 整段未动。
- 测试门：21 pass / 0 fail（release.ts 不被 bun test 导入；./engine import 悬空属预期，T6 落地）。
- CHANGELOG-my.md 新增 `## v2.6.5-mb1 — 2026-12-22`（newest first，my.3 之前）。
- **Step 6 干跑未跑**（依赖 T6 engine.ts）：staging D:\tmp\p3-t5-stage（my.0 硬链接重标 mb1）、feed 3 targets sequence=1、--prev-manifest→2、--sequence 1→die、upload dry、verify GET die 证据——T6 记账时补齐。
- T8 前置核验与修正：runner exe（target/debug/opencode-desktop.exe，9:23 构建）**早于 T3 信任替换（21:40）**——计划 T8 Step 4 改为无条件重建（否则 E2E 用旧信任策略必验签失败）；存储断言依据确证：state 表 schema name/key/value（opencode-storage schema.rs L74）、NAMESPACE plugin.updater（store.rs L21）、keys ready/rune.lastSequence/rune.sequencesByChannel/rune.stagedBundle/rune.installedRelease（store.rs L23-29）。
- T6 补充核验：office-engine-revision.mjs 同样支持 --list（L10/L62），计划 T6 Step 5 已含两个 guardrail 输入集核验。

### T6 — engine.ts 镜像 + SOURCE 改指（闭合，含 T5 Step 6 干跑）

- implementer DONE_WITH_CONCERNS（两项均裁定为非任务缺口）；spec review 1–7 SPEC COMPLIANT，项 8 证据位置偏差由控制器追认。
- TDD 红：Cannot find module './engine'（0 pass / 1 fail / 1 error）；绿：28 pass / 0 fail（21 + engine 7，80 expect）。
- commit `a7dcf090a2`（4 files, +235/-10）；两 source.rs 各恰 5 行（4 URL + 1 注释）；opencode.ai/update/api 零残留；DEV_TRUST/CEF_TRUST/debug env/beta 分支未动。另有 4 处 doc 注释提及信封格式名（browser L240/367、office L153/307）按规格保留。
- **concern ①裁定（upstream-owned residual）**：裸 `cargo build -p browser-pane -p opencode-feature-office` 失败 E0432 CreateJobObjectW（office process.rs:274）——office Cargo.toml 缺 Win32_Security 特性，文件与 v2.6.5 逐字节一致（git diff 为空），完整 app 构建经 browser-pane/engine 特性统一掩盖。stash 重建复现证明预先存在（p3-t6-baseline.log）。零代码改动，registry residual 登记。等价验证 `--features browser-pane/engine` → p3-t6-build-engine.log Finished 27.49s 零警告（追认为项 8 证据；p3-t6-build.log 保留为失败证明链）。
- **concern ②裁定（计划命令偏差，非 bug）**：回滚守卫只对比 --prev-manifest 传入的已发布 manifest；`--sequence 1` 无该 flag 按设计被接受。implementer 用 --prev-manifest 重建 seq=2 后带 flag 复现 die，证据有效；计划命令已修正。
- guardrail 输入集：engine-revision --list 6 项、office-engine-revision --list 39 项，均不含两 source.rs → 无需 revision bump。
- 镜像干跑（dev/windows-x64）：4 条 sha256 ok，总 353,474,565 B（cef 146,740,824 / wrapper 5,321,725 / combined 185,774,285 / office 15,634,731）；feed version 158.0.7-69 / 0.5.1-11、history=[]、distribution=opencode、URL 指 OSS engines/；**审查独立 Get-FileHash 复核 4/4 一致**。上游 CEF basename 本无 -69（OpenCode-Browser-CEF-158.0.7-windows-x64.tar.zst），镜像按设计保留。
- T5 Step 6 干跑证据（D:\tmp\p3-t5-feed）：plan dev/dev/false；feed seq=1（3 targets 各带 base64 signature + OSS URL）→ --prev-manifest seq=2 → --sequence 1 --prev-manifest die does not advance（exit 1，不写文件）；upload dry 3 产物 + .published → oss://myopenbuild/releases/2.6.5-mb1/；verify 真 GET http://127.0.0.1:1 → ECONNREFUSED die（本地存在门先过）。种子从未打印。
- 非阻塞观察：revisionOf 对空第四段（"158.0.7-"）Number("")=0 返回 0；pin 69/11 无实际影响。
- T7 锚点预核验：契约 §4 L107-108 / §5 L130-138 / §6 L158-160 / §8 表 L178（公钥行）L181（sequence 行）；trying L16 两处 URL、releasing L9 host+显示名确证。

### T7 — docs 对齐 + residual 登记（闭合）

- implementer DONE（零偏离，锚点逐字吻合）；spec review 1–6 SPEC COMPLIANT。
- commit `9ec3bf0ad1`（契约 + trying + releasing，+27/-14）；契约 §5 钉版 checkout 构建 + MB_RUNE_UPDATE_SIGN env、§6 sequence 政策落盘、§4/§8 双信任层澄清、trying L16 两 URL、releasing L9 host+显示名；usage 代码块与周边段落完好；releasing 其余 opencode.ai 引用（L15 等）按规格保留归 Phase 4 runbook。
- **审查标记项消解**：commit 后 31 秒出现 `.github/workflows/build-installers.yml` 未提交改动（Git usr/bin PATH 提供 unzip 的 Windows CI 修复）——外部并行会话已提交为 `79173bce25`（22:08:18），树复归洁净；Phase 4 CI territory，与 Phase 3 无冲突，非 T7 缺口。
- registry 控制器执行：T7 处置条（含零改动核验登记）+ residual ⑥卸载遮蔽（Phase 2 T13 条目追加 Option A 裁定 + Phase 3 residuals 列表登记）；①–⑤已随 T6 在位。
- **零改动核验（控制器行级确证）**：config.rs active_service_url L164（debug_feed 覆盖 → DEFAULT_SERVICE_URL = opencode_brand::UPDATE_BASE_URL）、is_unified_service L168-187（path 以 /update 结尾 → myopenbuild.com/update 判 unified）、build_feed L314 unified 分支、wire_channel_for L208-214（stable→latest 仅 unified）——unified feed 路径零代码改动就绪；CLI updater.ts L325 unified 端点（Brand.updateAPIBaseURL + ?current=）、L543-544 siteURL/install curl 法——端点契约零改动。
- 观察项（非缺口）：契约 §7 "保留上游签名"措辞按新 §4 口径 = OS 代码签名层，语义相容；§9 构建注记与新 §5 一致；CRLF→LF warning 属既有行尾常规 autocrlf。
- T8 前置：payload 三产物确证在位（setup.exe 215,139,328 / tar.zst 214,172,752 / zip 223,580,330 B）；runner 无条件重建已入计划（现有 exe 9:23 构建早于 T3）；硬链接要求 scratch 与 payload 同卷（D:），实跑前 TEMP/TMP=D:\tmp。

### T8 第一轮 — NEEDS_CONTEXT 与控制器修复（重跑待第二轮）

- implementer NEEDS_CONTEXT（未伪造证据，按失败处置报告）；harness 三文件逐字交付 commit `eef5d3f79a`（148 行）。
- runner 重建：干净 env，Finished 8m54s，警告全存量；横幅 `myopenbuild 0.0.1 (local)` ✓。
- 实跑：feed 3 targets sequence=1 ✓；manifest GET current=0.0.1 → 200 ✓；**stderr `updater: check failed: Ed25519 signature verification is unavailable on this build/target`** → 无 payload GET、无 staging、ready 从未到达；180s 轮询全 SQLITE_BUSY。
- **根因 A（控制器独立确证）**：features/updater/Cargo.toml L23/L29 rune-update features 无 ed25519；workspace Cargo.toml L152 default-features=false；全 desktop 无 Cargo.toml 启用 "ed25519"（grep 零匹配）；钉版 rune-update Cargo.toml L29 ed25519 feature 存在、trust.rs L484-490 unavailable 分支。T3 接线遗漏（fork-owned）→ 一行补齐（fix commit）。
- **根因 B（控制器独立确证）**：opencode-storage native/boot/sqlite.rs L355-370 WAL + locking_mode=EXCLUSIVE，注释明示 "an outside reader waits until it quits"——上游设计，不改产品代码；assert-state.ts 改快照副本读 + 轮询容忍 + post-exit 回退（test commit）。
- **公钥链离线全量核验通过**（implementer，node:crypto 从种子派生，种子从未打印）：派生公钥 = brand 锚逐字节一致；canonical 10-field payload 重建，feed 三 target 签名对 brand 锚全部验签通过 → 排除密钥问题，唯一阻塞 = 根因 A。
- **注册表零写入核验通过（第一轮即成立）**：Uninstall + scheme 四份快照 Compare-Object 差异 0 行（scheme 键指向 dev2 真实安装，跑后未动）；dev2 pid 10136 与真实客户端 pid 12116 全程未触。
- 证据：D:\tmp\p3-t8-evidence\（site.log/runner.stderr.log 全文/feed-envelope.json/state-postkill.json/keychain-check.txt/reg 四快照+reg-diff.txt/build-log-tail.txt/runner-banner.txt/scratch-path.txt）；scratch D:\tmp\mb-update-e2e-3d8c4691e8614645be82cf87e79d2a08（-Keep，残留进程已手动杀停复查）。
- 附带观察（非阻塞）：隔离 runner 有 managed-service 端口 3084 冲突与 browser-engine 47981 拒连——ISOLATED_SERVER 未阻止 managed service 尝试，但 updater 进程内 manifest GET 正常，不影响本链；debug --version 首启 >60s 属预期。
- 时序核验（控制器）：auto_install_on_ready 在 Ready 即 dispatch InstallRequested（钉版 service/mod.rs L476-487）；ready 键持久化（store.rs save_unlocked）至新 exe reconcile → post-exit 回退读数可行。

### T8 第二轮 — 验签/sequence 跑通，根因 C 定位（重跑待第三轮）

- implementer NEEDS_CONTEXT（根因 C，代码级定位）；无新 commit，树洁净。
- **根因 A/B 修复确证生效**：构建日志 `Compiling rune-update` + `Adding/Compiling rune-base64`（ed25519 的 dep 拉入）Finished 1m37s；横幅 0.0.1 (local)；**Ed25519 验签通过**（零 trust 错误）；manifest GET + **zst payload GET 200**（preferred target 生效）；`rune.lastSequence`/`sequencesByChannel.dev` 持久化 {last_sequence:1, last_digest:sha256:e1690cac…}——钉版语义 sequence 仅验签成功后持久化 = 验签+单调检查通过硬证据；**快照副本读运行中成功**（SQLITE_BUSY 消失）。
- **根因 C**：stderr `primary .tar.zst staging failed (the update archive has no opencode-desktop.exe); retrying verified fallback target windows-x64` → zip fallback 同样失败（归档只含 myopenbuild-desktop.exe/dll/cli，tar -tf 核实）。钉版 stage.rs L77 exe_name=运行 exe 文件名、bundle.rs L708-730 locate() 要求同名；staging-<pid>-<seq> 失败即 DirCleanupGuard 清除。zip fallback 错误不上 stderr（LocalizedPlatform::stage 只转发——可诊断性缺口，upstream-owned 观察）。
- **控制器裁定**：runner 复制名改 myopenbuild-desktop.exe；安全核验：单实例键=数据文件夹（boot.rs L138，scratch 隔离）、Windows helper 只等父进程 pid（warm.rs WaitOldExit / timing.rs wait_pid）、gui_exe_names 兄弟检测仅 macOS——与真实客户端 pid 12116 无冲突。apply 完成信号改 payload dll 落盘（debug 单体无 dll）。
- **Cargo.lock 构建副作用**：fix commit 未含 lockfile；构建自动追加 6 行（rune-base64）；implementer 归档 diff 后 git checkout 恢复——控制器补交入库。
- 注册表零写入第二轮再次确证（after2 vs before 双键 0 差异）；dev2/真实客户端未触。
- 证据：D:\tmp\p3-t8-evidence\round2\（含 diagnosis.txt 完整根因分析）+ round2-cargo-lock-build-sideeffect.diff；scratch D:\tmp\mb-update-e2e-7dd9b74e8be843ff9625aeb2628d6f3d（-Keep，残留已杀停复查）。

### T8 第三轮 — 控制器改名遗漏（一行补正）

- implementer NEEDS_CONTEXT：根因 C 修复只改 Copy-Item 目标名，漏改 Start-Process 路径（L63 仍 opencode-desktop.exe）→ runner 启动即"找不到文件"。审计其余旧名引用均良性（L8 源文件注释、L106 双名扫描带路径过滤）。
- 控制器补正 commit `1668edb260`（恰 2 行：ps1 + 计划镜像）。注册表第三轮零差异（runner 未运行）；round3 证据归档（diagnosis.txt + app-dir-listing.txt）。

### T8 第四轮 — 全链 PASS（闭合）

- implementer DONE，零偏离；spec review 6/6 SPEC COMPLIANT（含独立复核：Compare-Object 复跑、fixture SHA256 复算、bun test 复跑）。
- **完整链证据**：feed 3 targets sequence=1 → manifest GET current=0.0.1 + **zst payload GET 恰两条（无 zip fallback = zst staging 一次成功）** → Ed25519 验签零错误 → ready=2.6.5-mb1（**post-exit 回退路径实际行使**：旧进程 auto-apply 自动退出 exit_wait≈470ms，state-ready 写于最后 stderr 之后）→ stagedBundle thin 身份 exe_len=363520/dll_len=205587456+sha256 → apply.log `in place (transacted)` + **`host refresh hook reported no-op`**（未注册根零注册表写入的进程内直接证据）+ apply-timing.json ok=true/error=null/swapped_via=transacted → dll 落盘信号 → post-apply pid 10316 → **E2E PASS banner='myopenbuild 2.6.5-my.0 (dev)'** → state-final seen.version=2.6.5-my.0（新 exe reconcile；release 忽略 debug feed，site.log 无后续 GET = 无循环）。
- lastSequence {"last_sequence":1,"last_digest":"sha256:e1690cac…f1da3ff"}（digest = zst sha256，与源文件 Get-FileHash 一致）。
- **注册表四轮连续零写入**（after4 vs before 双键 0 差异，审查独立复跑确证）；dev2 pid 10136 与真实客户端 pid 12116 跑后存活确证。
- **fixture 字节不动确证**：源 tar.zst SHA256 E1690CAC… == envelope target sha256 == scratch 重标文件复算；三 artifact 尺寸与 envelope size 逐一吻合。
- 证据：D:\tmp\p3-t8-evidence\round4\（site.log/state-ready.json/state-final.json/runner.stderr.log 全文/apply.log/apply-timing.json/feed-envelope.json/app-dir-post-apply.txt/reg after4+diff4/scratch-path4.txt）；scratch D:\tmp\mb-update-e2e-0d79260b99bf4d5391b77a657f6aa1d3（-Keep，进程终态无残留）。
- **fixture 复用声明（intentional）**：feed 标签 v2.6.5-mb1，payload = T12 my.0 真实字节（内部横幅 my.0 dev）；外层硬链接重标 mb1 字节不动；Phase 5 真 my.1→my.2。
- 非阻塞观察：①zip fallback 错误不上 stderr（LocalizedPlatform::stage 只转发不打日志——upstream-owned 可诊断性缺口）；②隔离噪声 47981 拒连/后台服务重试（R4 未见 3084，属早轮次）；③dev2 pid 10136 现观测为 myopenbuild-cli（AppData\Roaming\myopenbuild\cli\2.6.5-my.0-x64 路径），与 dev2 服务路径表述略有出入，pid 全程未触如实记录；④runner.stdout.log 空（banner 断言由 harness --version 完成）。

### T9 — 引擎镜像 E2E（两轮 + IME 安全加固，闭合）

- **harness commits**：`3d98449150`（run-engine-e2e.ps1 逐字 108 行）+ `6c9dfe18c4`（IME 安全选窗 + SetFocus 兜底，21+/2-）+ `19d8f3d894`（注释 IME 专名泛称化，spec review 唯一 minor 控制器 inline 修复）。plan T9 代码镜像已同步加固版。
- **engine-mirror 4/4 sha256 ok**（两轮一致）：browser 158.0.7-69 三 target（cef 146740824B / wrapper 5321725B / engine 185774285B）+ office 0.5.1-11（15634731B）。
- **OFFICE headless 完整 PASS**（两轮）：exit 0，stdout `office: …fixture.docx opened: 1 pages, 0 sheets`；最小 OOXML docx 一次通过，fixture contingency 未触发。
- **BROWSER 安装+验签 PASS（降级断言）**：引擎经**启动 idle prefetch** 安装（不依赖 Ctrl+Alt+B 开面板）——`158.0.7.69\OpenCode Browser Engine\opencode-browser-engine.exe`(4150152B) + `158.0.7.69\trust` 与 `cef\158.0.7\trust` 均 `publisher:Anomaly Innovations, Inc https://anoma.ly/`（**真实 Authenticode 验签通过**）；stderr installed 行（R1 另含 warmed exit 0 peak 18MB）；**零 distrust/untrusted → CEF sha256 contingency 未触发**；site.log index+CEF+wrapper GET 全 200。
- **渲染降级根因（结构性，代码确证）**：`crates/opencode-ui/src/keymap/mod.rs:407-409` Browser launcher chord（BranchChoose/session.branch.choose，mod+alt+b）为 **Session 作用域**（注释 "which only a session has"）；隔离实例停在新建会话页 + managed-service 端口 3084 被受保护 dev2 占用无法建会话 → chord 无效、面板不开。**控制器裁定**：接受预授权 UIA 回退（安装证据闭合），**渲染断言显式登记 Phase 5 §6.5 必验**；不绕端口/不建会话/不触 dev2。
- **R1 IME bug + 加固**：入库脚本 `FindFirst(ProcessIdProperty)` 在本机误匹配搜狗输入法状态条（317x56）而非真实窗口 → SetFocus 抛异常中止（R1 浏览器段经授权会话助手完成，2 次 Ctrl+Alt+B + Win32 兜底，面板不开）。控制器批准加固：FindAll+最大面积选窗（阈值 100000 排除 IME 小窗）+ SetFocus try/catch Win32 SetForegroundWindow 兜底；断言不变（仍 `$installed`）。**R2 重跑加固后完整脚本一次通过**：真实窗口选中（不再中止）、截图为真实 app 窗口（home/新建会话页，myopenbuild 水印/composer/会话 tab，**无浏览器面板**——如实，Session 作用域预期）。
- **spec review**：6/7 → 唯一 minor = 加固注释含 IME 专名 `SoPY_Status`（违反"注释泛称 IME"）→ 控制器 inline 泛称化 `19d8f3d894` 后全合规。独立复核：site GET 全 200 / 引擎安装目录+trust 实存 / 截图独立读图确认真实窗口无面板 / keymap Session 根因 / hardening.diff 与 commit 一致 / 28 pass 基线不变。
- 证据：R1 `D:\tmp\p3-t9-evidence\`（browser-window-after-attempt1/2.png 真实窗口无面板、uia-attempts.txt、engine-install-evidence.txt 含 warmed、根 browser-pane.png 为 IME 条如实留证）；R2 `D:\tmp\p3-t9-evidence\hardened-run\`（office.stdout/browser.stderr/browser-pane.png 真实窗口/site.log/engine-install-evidence.txt/hardening.diff/scratch-path.txt）。scratch R1 `775b6682…`、R2 `143521134a…`（均 -Keep）。
- 红线核验：dev2 pid 10136 与真实客户端 pid 12116 两轮跑后存活确证、全程未触；杀进程仅限 scratch 路径确证归属；无注册表写入；GUI 仅本隔离 E2E；未绕端口/未建会话/未重建 runner。
- 非阻塞观察：①R2 stderr 无 warmed 行（脚本 installed 断言+截图后即 kill，warm 日志未及落盘；R1 warmed 证据保留）；②隔离噪声 3084 端口冲突/后台服务重试（dev2 占用，良性）；③`.bun-cache/` 未跟踪瞬态产物不入库；④外部 CI 改动由并行会话提交 `1619d4997a`，与本任务隔离。

### T10 — 出口门 + 闭合（Phase 3 闭合）

- **出口门全绿**（fresh implementer 实跑，控制器记账）：
  | 门 | 结果 |
  | --- | --- |
  | Step 1 测试门 | script/mb **28 pass**/0 fail（80 expect，4 files）；script/brand **118 pass**/0 fail（412 expect，5 files） |
  | Step 2 同步门 | `rust.ts --check` = `brand rust constants in sync (30 strings + 1 byte arrays)`；`check.ts` = `brand check passed (3123 files scanned)` exit 0 零泄漏 |
  | Step 3 guardrails | **14/14**（123.1s）；App fields 93/94、Rule 8 0 files>800、engine-revision 69 / office-engine-revision 11 输入集全匹配、private-strings 0 errors |
  | Step 4 根门 | `bun run check` **35/35**（oxlint 警告 100% 上游 packages/ui——`git diff v2.6.5..HEAD -- packages/ui` 为空，fork 从未触） |
  | Step 5 构建确证 | `git diff 9c73152b83..HEAD -- *.rs` 空 → 构建门由 T8 实跑覆盖，**无需重建**（未重建） |
- **merge-surface pin 重算**：`git diff v2.6.5..HEAD` = **1332 files（1258 M + 43 A + 30 D + 1 R）/ 24028 insertions / 20243 deletions / 128 commits**（gate HEAD `bacb9a5a69`）+ 1 docs 闭合 = **129**。vs Phase 2 基线 1315/93：**+17 文件 / +35 commits**（Phase 3 diff `8bd6fb6509..HEAD` = 29 files +3965/−81）。registry merge-surface 段已重算 + pin history 三代。
- **出口判据达成**：本地 feed 契约校验过（T4/T7）+ 引擎镜像验签过（T6/T9）+ 更新 E2E 测试站点跑通（T8）。浏览器面板渲染降级登记 Phase 5 §6.5（T9）。
- **非阻塞观察与控制器裁定**：①guardrails 首跑 12/14 = 纯环境缺 cargo（arch-check/tables-check 报 cargo not found），补工具链 PATH（rust-toolchain pin 1.99.1 一致）后 14/14——非产品红项，接受；②**private-strings 仅扫 packages/desktop 子树**（git ls-files cwd=desktop），script/mb/e2e 不在扫描集——implementer 补充核查 script/mb 零个人路径/tailnet/CGNAT/hostname，harness 全 env 派生；**裁定不扩 guardrail 范围**（桌面 guardrail，扩范围属 Phase 4 CI 加固范围蔓延）→ 登记 Phase 4 可选加固；③file-size 8 warn 均 <1500（上游存量 + 生成物），非失败；④arch-check cargo metadata 下载 registry crates 为解析副作用，Cargo.lock 零变化。
- 红线核验：implementer 未 commit/未改入库文件/未切分支/未 push/无 GUI/未触 pid 10136 与 12116/生成物未手改/种子未打印；结束时树与起始一致（仅存量 `.bun-cache/`）。

---

## Phase 4 交接简报（Phase 3 出口）

**Phase 3 已闭合**：更新链 + 引擎镜像全链在 loopback 测试站验签跑通；出口门全绿（见 T10）。Phase 4 = CI/Flow/runbook/发版管线（设计 §5），把 Phase 3 的本地能力落到真实发布基础设施。

**已就绪（Phase 3 交付，Phase 4 直接复用）**：
- `script/mb`：`release.ts`（sign/engine-mirror/upload/verify 编排）+ `feed.ts`（rune_update 统一 API）+ `engine.ts`（镜像）+ `plan.ts`（beta 退役）+ `changelog.ts`；28 测试基线。
- `script/mb/e2e/`：`run-update-e2e.ps1`（更新链）+ `run-engine-e2e.ps1`（引擎镜像，IME 安全）+ `serve.ts` + `assert-state.ts`。
- 信任链：种子 `%USERPROFILE%\.myopenbuild\update-signing-seed.b64`（**绝不入库/打印**）→ 公钥 `8VkkqPE7aUlCuaLbaGTiQVZzTZIeI7/uVo+Z6nJ1IlI=` → rust.ts → crates/brand/lib.rs。TrustPolicy = Required + enforce_monotonic_sequence；OS pin Disabled。
- feed 契约真源 `docs/fork/rune-feed-contract.md`（§4/§5/§6/§8 已对齐）；sequence 政策：显式 --sequence > --prev-manifest+1 > 首发 1；回滚守卫只对比 --prev-manifest。
- 引擎镜像：兼容版 top（browser 158.0.7-69 / office 0.5.1-11）、URL 重写、history=[]、字节不动；引擎信任 = 上游 OS 发布者钉（双信任层）。

**Phase 4 范围（设计 §5）**：
1. **CI/Flow 重建**：`.github/workflows/release.yml` 发版管线适配 unsigned Ed25519 模式；`verify-windows` job 适配（EXPECTED_PUBLISHER regex 消费点，Phase 3 保留至 Phase 4）；`.aliyun/runbook` 取回 + 适配。
2. **全平台引擎镜像**（win-arm64/linux/mac）= 发版前置（Phase 3 仅 windows-x64）。
3. **站点资产部署**：`/update/api/*`、changelog.json、manifest.json、install/trying 下载 feed（Phase 4/5）。
4. **构建前置**：win-arm64 需 VS Installer MSVC ARM64 组件；Linux 构建需 WSL sudo 密码（用户 paul）或 Docker daemon。
5. **可选 CI 加固**：private-strings guardrail 扩范围覆盖 script/mb（Phase 3 裁定不扩，harness 已独立核查洁净）。

**Phase 3 residuals 携带至 Phase 4/5**（registry 已登记）：office Win32_Security 上游缺陷（构建须 --features browser-pane/engine 等价特性集）；release.yml EXPECTED_PUBLISHER + verify-windows 适配；全平台引擎镜像；站点部署；**浏览器面板渲染 Phase 5 §6.5 必验**；ocpatch 后续优化；卸载遮蔽 upstream-owned（Option A）。

**公开/不可逆动作清单（每项执行前必须用户确认，Phase 4/5 控制器在此停）**：
- 推真实 tag（`v2.6.5-my.1` 等）到远端。
- OSS 上传 / npm 发布（真实发版）。
- `git merge -s ours main`（D6 history join）。
- 公开发版（GitHub Release / 站点上线）。
- force-push 分支（github/rune-upgrade 现 behind，`d84b6b41d2`）。

**Phase 5 预告**：真 my.1→my.2 更新链（真实产物，非 fixture 复用）+ 浏览器面板渲染必验（§6.5）+ history join + 公开发版。