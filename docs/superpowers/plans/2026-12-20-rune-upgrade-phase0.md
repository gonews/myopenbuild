# Rune 升级 Phase 0 实施计划（环境 + 契约 + 分支骨架）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在干净的上游 v2.6.5 基线上搭好 fork 迁移骨架：Electron 线归档、rune-upgrade 分支建立、Windows Rust 构建环境就绪、未品牌化 Rune 桌面本机跑通、rune_update feed 契约落盘。

**Architecture:** 方案 2「干净重 fork」的第一阶段。本阶段**不改任何产品源码**——树保持上游 v2.6.5 原样（品牌化是 Phase 1+ 的事），只新增文档与 git 引用。后续 Phase 1~5 各自成计划，以本阶段产出（契约文档、可运行构建、意图账本基线）为输入。

**Tech Stack:** Rust 1.99.1（rust-toolchain.toml 钉版）、cargo dev-fast profile、wasm32-unknown-unknown + wasm-bindgen-cli 0.2.129、Bun 1.4.4、PowerShell（本机 shell）、WSL2/Docker（Linux，可后置）。

**设计依据:** `docs/superpowers/specs/2026-12-20-rune-upgrade-design.md`（决策 D1~D6、第 1/5 节、Phase 0 出口判据）。

**关键事实（已验证）:**
- 上游 tag `v2.6.5` = `224ee6e2b793f63aec5e52a31f3a96ae7349a738`，已 fetch 到本地。
- rune git 依赖钉版 rev `0e644dd1010392233fd88222abcb7eefeab5882f`（`packages/desktop/Cargo.toml`）。
- Windows 开发循环：`packages/desktop/scripts/dev-fast.ps1`（cargo profile `dev-fast`，`-p opencode-desktop --no-default-features --features knobs`）。
- Web bundle：`packages/desktop/scripts/web.ps1 -NoServe`（wasm32 + wasm-bindgen + Bun）。
- 本机现状：无 Rust 工具链；有 WSL2 Ubuntu、Docker 29.9.3、Bun；MSVC 待验证（node-pty 曾构建成功，大概率已装）。

---

## 文件结构（本阶段产出）

| 路径 | 动作 | 职责 |
| --- | --- | --- |
| git tag `electron-line-archive` | 新建 | Electron 线冻结点（含 spec/plan 文档 commit） |
| git branch `rune-upgrade` | 新建（基于 v2.6.5） | 迁移工作分支，全部重放发生在此 |
| `docs/superpowers/specs/2026-12-20-rune-upgrade-design.md` | cherry-pick 到分支 | 设计真源 |
| `docs/superpowers/plans/2026-12-20-rune-upgrade-phase0.md` | cherry-pick 到分支 | 本计划 |
| `docs/fork/rune-feed-contract.md` | 新建（Task 7） | rune_update feed/信任契约，Phase 3/4 feed.ts 重写的输入 |
| 本机环境 | rustup + 1.99.1 + targets + wasm-bindgen-cli + MSVC 验证 | 构建能力 |

产品源码零改动。构建产物（`target/`、`node_modules/`）均被 gitignore。

---

## Phase 0 执行记录（2026-12-20 完成）

**出口判据：全部通过。** 分支 `rune-upgrade`（`git describe` = `v2.6.5-5-g7bbf4068d1`）；归档 tag `electron-line-archive` 已推送 origin（`d922980a3f`）；未品牌 desktop win-x64 `target/dev-fast/opencode-desktop.exe`（251,706,368 B）构建并 headless `--live --snap` 冒烟通过（连上 CLI server、会话 UI 渲染，控制器视觉确认）；web bundle `target/web/index.html` + 12 wasm，双门禁通过（raw 31.78 MiB ≤ 35；Brotli-11 9.65 MiB ≤ 10.75）；契约文档 `docs/fork/rune-feed-contract.md` 落盘（规格 + 质量 + 复审闭合）。

| Task | 状态 | 审查 |
| --- | --- | --- |
| 1–3 git/工具链/bun | ✅ | 规格 21 项 |
| 4 desktop 构建 | ✅ | 规格 |
| 5 运行时冒烟 | ✅ | 规格（snap 视觉）|
| 6 web bundle | ✅ | 规格 |
| 7 契约文档 | ✅ | 规格 + 质量 + 复审 |
| 8 win-arm64（stretch）| ⏸ defer → Phase 4 | MSVC ARM64 组件未装，需提权改 VS |
| 9 Linux（stretch）| ⏸ defer → Phase 4 前 | WSL 需密码 / Docker 未启动 |
| 10 出口收尾 | ✅ | 本记录 |

**环境偏差与修法（零产品源码改动）：**
- 本机原仅 Windows PowerShell 5.1，`web.ps1` 按 pwsh 7 编写。5.1 三处不兼容（`--config` 内嵌引号剥离致 TOML 失败、`$IsWindows` 自动变量缺失致 rune-cli 文件名误判、`ConvertFrom-Json` 不枚举数组致插件 index 校验误判）——安装 **pwsh 7.7.1** 后全部消除。
- **bun.cmd 批处理 shim 拆断多行 `-e` 内联脚本**，致 brotli 压缩与插件 bytecode 校验静默 no-op（budget 误判 FAIL）。修法：PATH 优选真 **bun.exe**（`Get-Command bun` 解析到 exe），多行 `-e` 正常，brotli 与校验真正执行。
- Rust 工具链已预装（核验 1.99.1 + clippy/rustfmt + targets，未重装）；`bun run dev --version` 输出 `vlocal` 为编译期 define，经 `--define` 核验实际 2.6.5。
- 用户自行提交 fork installer 工作流 `7bbf4068d1`（`.github/workflows/build-installers.yml`，Phase 4/5 素材），非本阶段计划 commit，保留。
- 审查发现被取消 subagent 残留的僵尸 web 构建（PID 19540）与 web7 争用 staging，已在 wasm-opt 处自行失败（`web.next` 被 swap 走），未覆盖已验证产物；复核 `target/web` 完好。

**下一步：** 以本阶段产出为输入，用 writing-plans 写 Phase 1（品牌基础设施 + 幸存包意图重放）。

---
### Task 1: git 骨架——归档 Electron 线、建立 rune-upgrade 分支

**Files:**
- 无文件改动（git 引用操作）；cherry-pick 带入 `docs/superpowers/**` 两个文档

- [x] **Step 1: 确认起点状态**

```powershell
git status
git log --oneline -1 main
```

预期：工作区干净；main 尖端是 `docs(fork): rune upgrade phase 0 plan and trust model refinement`（spec 修订 + 本计划的合并 commit）。若有未提交改动，先停下询问用户。

- [x] **Step 2: 打归档 tag 并推送**

```powershell
git tag -a electron-line-archive -m "Electron line frozen at 2.5.1-my.3 before Rune migration (design D2: clean break)"
git push origin electron-line-archive
```

预期：tag 创建成功；push 输出 `* [new tag] electron-line-archive -> electron-line-archive`。

- [x] **Step 3: 从 v2.6.5 建迁移分支**

```powershell
git switch -c rune-upgrade v2.6.5
```

预期：`Switched to a new branch 'rune-upgrade'`。工作树会大规模切换（11k+ 文件），耗时属正常。

- [x] **Step 4: 验证基线**

```powershell
git describe --tags
Test-Path packages/app
(Get-Content package.json | ConvertFrom-Json).version
```

预期：`v2.6.5`；`False`（Electron app 包已不存在）；`2.6.5`。

- [x] **Step 5: 把设计文档与本计划带入分支**

main 尖端两个 commit 都要带：`main~1` = spec 原文（`docs(fork): v2.6.5 Rune migration upgrade design`），`main` = spec 信任模型修订 + 本计划。只 pick 尖端会因 spec 原文缺失而冲突。

```powershell
git cherry-pick main~1 main
```

预期：两次 cherry-pick 均成功（v2.6.5 没有 `docs/superpowers/`，无冲突）。验证：

```powershell
Test-Path docs/superpowers/specs/2026-12-20-rune-upgrade-design.md
Test-Path docs/superpowers/plans/2026-12-20-rune-upgrade-phase0.md
git log --oneline -3
```

预期：两个 `True`；log 显示两个文档 commit + 上游 v2.6.5 release commit。

---

### Task 2: Windows Rust 工具链

**Files:**
- 本机环境（无仓库文件改动）

- [x] **Step 1: 安装 rustup**（rustup 已预装，核验版本后未重装）

```powershell
winget install --id Rustlang.Rustup -e --accept-source-agreements --accept-package-agreements
```

若 winget 不可用，备用：

```powershell
Invoke-WebRequest https://win.rustup.rs/x86_64 -OutFile $env:TEMP\rustup-init.exe
& $env:TEMP\rustup-init.exe -y
```

预期：安装成功。**开新终端**（PATH 刷新）后验证：

```powershell
rustup --version
```

预期：`rustup 1.x.x`。

- [x] **Step 2: 安装钉版工具链 + 组件**

```powershell
rustup toolchain install 1.99.1 -c clippy -c rustfmt
```

预期：`1.99.1-x86_64-pc-windows-msvc installed`。验证：

```powershell
rustup run 1.99.1 cargo --version
```

预期：`cargo 1.99.1 (...)"`。

- [x] **Step 3: 安装交叉与 wasm targets**

```powershell
rustup target add --toolchain 1.99.1 aarch64-pc-windows-msvc wasm32-unknown-unknown
```

预期：两个 target `installed`。验证：

```powershell
rustup target list --toolchain 1.99.1 --installed
```

预期：含 `aarch64-pc-windows-msvc`、`wasm32-unknown-unknown`、`x86_64-pc-windows-msvc`。

- [x] **Step 4: 验证 MSVC x64 构建工具**

```powershell
& "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property displayName
```

预期：返回一个 VS/BuildTools 实例名（node-pty 曾构建成功，大概率已装）。若为空：

```powershell
winget install Microsoft.VisualStudio.2022.BuildTools --override "--quiet --norestart --add Microsoft.VisualStudio.Workload.VCTools"
```

装完重开终端再验证。

- [x] **Step 5: 安装 wasm-bindgen-cli（钉版 0.2.129，与 Cargo.lock 一致）**

```powershell
cargo install wasm-bindgen-cli --version 0.2.129 --locked
```

预期：编译安装（数分钟，可后台）。验证：

```powershell
wasm-bindgen --version
```

预期：`wasm-bindgen 0.2.129`。

---

### Task 3: Bun 依赖与 CLI 冒烟

**Files:**
- 无仓库文件改动（`bun.lock` 若被重写须还原）

- [x] **Step 1: 安装依赖（新树的上游 lockfile）**

在仓库根：

```powershell
bun install
```

预期：解析上游 v2.6.5 lockfile 成功；postinstall `fix-node-pty` 跑完无错。

- [x] **Step 2: CLI 版本冒烟**（`bun run dev --version` 输出 `vlocal` 为编译期 define；经 `--define` 核验实际 2.6.5）

```powershell
bun run dev --version
```

预期：输出 `2.6.5`（干净上游树，未品牌化——本阶段预期如此）。

- [x] **Step 3: 确认 lockfile 未被重写**

```powershell
git status --porcelain
```

预期：空输出。若 `bun.lock` 被改动：`git checkout -- bun.lock`（runbook 既有口径）。

---

### Task 4: 桌面首次 cargo 构建（dev-fast profile）

**Files:**
- 构建产物 `packages/desktop/target/dev-fast/opencode-desktop.exe`（gitignored）

- [x] **Step 1: 启动构建（长任务，后台跑）**

```powershell
cd packages/desktop
cargo build --profile dev-fast -p opencode-desktop --no-default-features --features knobs
```

预期：首次构建拉取 rune git 依赖（rev `0e644dd1`）+ 全量编译，**30~90 分钟量级**。结束输出 `Finished dev-fast profile ...`。用后台执行 + 长超时，不要轮询。

故障对照：
| 症状 | 处置 |
| --- | --- |
| `link.exe not found` / MSVC 缺失 | 回 Task 2 Step 4 |
| git fetch EOF/ECONNRESET | 重跑命令（cargo 有缓存，续传） |
| 内存不足/编译被杀 | 关闭占内存应用后重跑；dev-fast 已用 64 codegen units |
| `toolchain 1.99.1 not installed` | 回 Task 2 Step 2 |

- [x] **Step 2: 验证产物**

```powershell
Test-Path target/dev-fast/opencode-desktop.exe
```

预期：`True`。

---

### Task 5: 运行时冒烟（Phase 0 出口判据）

**Files:**
- 无（人工验证）

- [x] **Step 1: 终端 A 启动上游 CLI server**

仓库根：

```powershell
bun run dev serve --port 4096
```

预期：server 监听 `http://127.0.0.1:4096`（日志出现 listening/server 字样）。保持运行。

- [x] **Step 2: 终端 B 启动桌面并连接**（改用 headless `--server … --live --snap` 出 PNG，控制器视觉确认会话 UI；共享 `OPENCODE_SERVER_PASSWORD`）

```powershell
cd packages/desktop
pwsh scripts/dev-fast.ps1 --server http://127.0.0.1:4096
```

预期：增量编译后窗口打开；连接屏幕显示本地 server；会话 UI 渲染出来。（模型提供商登录可选——冒烟判据是**窗口打开 + 连上 server + UI 渲染**。）

- [x] **Step 3: 记录结果并关闭**

人工确认上述三点；可选截图存 `docs/fork/` 之外的临时目录（不入库）。关闭桌面窗口与终端 A。若失败：记录报错，按 systematic-debugging 排查（常见：server 未起、端口占用、GPU 驱动——可试 `--renderer cpu`）。

---

### Task 6: Web WASM bundle 构建

**Files:**
- 构建产物 `packages/desktop/target/web/`（gitignored）

- [x] **Step 1: 构建 web bundle**（须 pwsh 7 + PATH 优选 bun.exe；见下方执行记录的环境偏差）

```powershell
cd packages/desktop
pwsh scripts/web.ps1 -NoServe
```

预期：cargo wasm32 构建 + wasm-bindgen + web-*.mjs 步骤完成；`target/web/` 生成页面。

- [x] **Step 2: 验证产物**

```powershell
Test-Path target/web/index.html
Get-ChildItem target/web -Filter *.wasm | Measure-Object | Select-Object Count
```

预期：`True`；wasm 文件数 ≥ 1。

- [ ] **Step 3:（可选）浏览器冒烟**（本阶段跳过——渲染已由 Task 5 headless `--snap` 验证；可选，不阻塞出口）

终端 A 重起 `bun run dev serve --port 4096`，然后：

```powershell
pwsh scripts/web.ps1 -NoBuild -Port 8790
```

浏览器打开 `http://127.0.0.1:8790?server=http://127.0.0.1:4096`（Chrome/Edge，WebGPU）。预期：Web 版 UI 渲染并连上 server。完成后关闭。

---

### Task 7: rune_update 契约验证与落盘

**Files:**
- Create: `docs/fork/rune-feed-contract.md`

契约内容已从钉版 rune 源码（GitHub raw @ rev `0e644dd1`）提取，如下。本任务是对照本地 cargo checkout **验证**并落盘，供 Phase 3/4 的 feed.ts 重写与信任策略改造使用。

- [x] **Step 1: 定位本地 checkout 源码**

```powershell
Get-ChildItem $env:USERPROFILE\.cargo\git\checkouts -Directory | Where-Object Name -match "^rune-"
```

预期：一个 `rune-<hash>` 目录；其下有 `0e644dd` 短 rev 子目录（Task 4 已 fetch）。设 `$rune = "$env:USERPROFILE\.cargo\git\checkouts\rune-<hash>\0e644dd"`，验证：

```powershell
Test-Path $rune\crates\rune-update\src\feed\anomaly.rs
```

预期：`True`。

- [x] **Step 2: 逐项核对契约关键点**

打开以下文件核对（行号为提取时参考，以实际为准）：

```powershell
code $rune\crates\rune-update\src\feed\anomaly.rs      # manifest_url_for / preferred_targets / parse_unified_body / unified_wire_channel
code $rune\crates\rune-update\src\feed\static_json.rs  # parse_target_payload_with / parse_target_checksum / is_up_to_date_for
code $rune\crates\rune-update\src\trust.rs             # SignatureMode / TrustPolicy / target_signing_message
code $rune\crates\rune-update\src\model.rs             # Payload / DeltaPatch / BuildChannel
code $rune\crates\rune-update\src\bin\rune_update_sign.rs  # keygen/manifest 用法、base64 种子
code $rune\crates\rune-update\Cargo.toml               # [[bin]] 确认二进制名 rune-update-sign
```

核对清单（任一不符即修订下方文档内容再落盘）：
1. `unified_wire_channel`: `"stable" => "latest"`，其余原样。
2. manifest URL = `{service_base}/api/{wire}/{artifact}/{app}?current=<v>`（service_base 末段为 `update`/`api` 时走 unified API）。
3. manifest 必需字段：`channel`（接受 self.channel 或 wire 值）、`name`（=artifact）、`distribution`（=app）、`version`、`metadata`（对象，必需）。
4. target 对象：`url`（必需）、`size`（非零 u64）、`sha256`/`sha512`/`checksum`（三选一）、`signature`（可选字符串）、`patches`（可选数组）。
5. 首选 target key：`<os>-<arch>-zst` 优先，`<os>-<arch>` 回退（win/mac/linux × x64/arm64 六组）。
6. `SignatureMode` 三态：`Required`（默认）/`WhenPresent`/`Disabled`；`TrustPolicy` 字段：`ed25519_public_keys`、`signature_mode`、`enforce_monotonic_sequence`、`mac_team`、`windows_publisher`。
7. 签名 payload 10 字段 NUL 分隔：`rune-update-v1\0target\0{app}\0{artifact}\0{channel}\0{sequence_dec}\0{version}\0{target_key}\0{size_dec}\0{alg}:{lower_hex}\0`。
8. `rune-update-sign` 子命令：`keygen [--out <seed-file>]`（base64 种子）、`manifest --app --artifact --channel --version --sequence --target <key>=<file>[@<url>] --key-file/--key-env [--rollout] [--required] [--notes]`；输出 `schema: 1` manifest；签名/种子编码 base64。
9. manifest 上限 256 KiB（`MAX_MANIFEST_BYTES`）；资产 URL 须 https（或 loopback http）；绝对 URL 允许（`parse_target_payload_with(manifest_url, true, …)`）。

- [x] **Step 3: 写入契约文档**

写入 `docs/fork/rune-feed-contract.md`，内容如下（Step 2 核对有出入则按实际修订）：

````markdown
# rune_update feed 契约（钉版提取）

来源：`anomalyco/rune` rev `0e644dd1010392233fd88222abcb7eefeab5882f`，
`crates/rune-update/`。提取日期 2026-12-20，对照本地 cargo checkout 核验。
本文件是 fork feed.ts 重写（Phase 3/4）与信任策略改造的契约真源；
上游 bump rune rev 时必须重新核验本文件。

## 1. 协议选择与 URL 布局

`AnomalyFeed` 双协议（`ReleaseV1`/`UnifiedApi`/`Auto`）。service base 末段为
`update` 或 `api` 时走 unified API：

- api_root = service base（末段已是 `api`）或 `{base}/api`
- manifest URL = `{api_root}/{wire_channel}/{artifact}/{app}?current=<running-version>`
- wire channel：`stable → latest`，`dev → dev`（`unified_wire_channel`）
- fork 取值：service base `https://myopenbuild.com/update`，artifact `desktop`，
  app `myopenbuild` → `https://myopenbuild.com/update/api/latest/desktop/myopenbuild?current=…`
- `current` 查询参数按 RFC 3986 unreserved 字符百分号编码

## 2. manifest schema（unified API）

必需：`channel`（字符串，等于 feed channel 或其 wire 值）、`name`（=artifact）、
`distribution`（=app）、`version`（字符串）、`metadata`（对象）。
可选：`minimum`（bool）、`metadata.required`（bool，二者任一 true = 强制更新，
绕过 rollout 延迟）、`sequence`（u64，顶层或 metadata）、
`metadata.rollout_percent` 或顶层（0..=100，缺省 100）、
`metadata.notes`/`notes_url` 或顶层、`metadata.targets` 或顶层 `targets`。
签名工具输出带 `schema: 1`。manifest 总大小 ≤ 256 KiB；支持 ETag 304 缓存。

fork 示例（stable channel，win 双架构 + linux）：

```json
{
  "schema": 1,
  "channel": "latest",
  "name": "desktop",
  "distribution": "myopenbuild",
  "version": "2.6.5-my.1",
  "sequence": 1,
  "metadata": {
    "required": false,
    "rollout_percent": 100,
    "notes": "myopenbuild 2.6.5-my.1",
    "targets": {
      "windows-x64-zst": {
        "url": "https://myopenbuild.oss-cn-beijing.aliyuncs.com/releases/2.6.5-my.1/myopenbuild-desktop-win-x64.tar.zst",
        "size": 96000000,
        "sha256": "<64位lowerhex>",
        "signature": "<base64 Ed25519>"
      },
      "windows-x64": {
        "url": "https://myopenbuild.oss-cn-beijing.aliyuncs.com/releases/2.6.5-my.1/myopenbuild-desktop-win-x64.zip",
        "size": 97000000,
        "sha256": "<64位lowerhex>",
        "signature": "<base64 Ed25519>"
      },
      "windows-arm64-zst": { "…": "同构" },
      "linux-x64-zst": { "…": "同构" },
      "linux-arm64-zst": { "…": "同构" }
    }
  }
}
```

## 3. target 对象与格式推断

字段：`url`（必需；绝对 https URL 允许——两源 OSS 直链成立；相对路径按
manifest URL 解析，origin-absolute 路径在 unified 解析中允许）、`size`（非零 u64）、
校验和（`checksum: "sha256:<hex>"` 标签式，或裸 `sha256`/`sha512` hex，三选一）、
`signature`（可选）、`patches`（可选差分数组，fork 首发不用）。

格式由 key 后缀 + URL 扩展名推断：`-zst`/`.tar.zst`→TarZst；`.zip`→Zip；
`.exe/.msi/.dmg/.pkg/.deb/.rpm`→Installer；`.appimage`→AppImage；其余 RawBinary。

首选 key（`preferred_targets`，顺序即优先级）：
`macos-arm64-zst, macos-arm64` / `macos-x64-zst, macos-x64` /
`windows-arm64-zst, windows-arm64` / `windows-x64-zst, windows-x64` /
`linux-arm64-zst, linux-arm64` / `linux-x64-zst, linux-x64`。
首选之外的候选 target 的 sha256 会进 alternate 集合（同内容多包判等）。

差分 patch 字段（`DeltaPatch`，首发不用）：`format`（rnpatch-v1/ocpatch-v1）、
`url`、`size`、`checksum`、`from_sha256`、`to_sha256`、`from_version`、`signature`。

## 4. 信任策略（trust.rs）

```rust
pub struct TrustPolicy {
    pub ed25519_public_keys: Vec<[u8; 32]>,
    pub signature_mode: SignatureMode,   // Required(默认) | WhenPresent | Disabled
    pub enforce_monotonic_sequence: bool,
    pub mac_team: MacTeamPolicy,         // Disabled | TeamId | AnyOf | WithCertificate | Requirement
    pub windows_publisher: WindowsPublisherPolicy, // Disabled | AnyOf(Vec<String>)
}
```

- **Required**：每个 target/patch 必须带匹配公钥的有效 Ed25519 签名。
- **WhenPresent**：有签名必验（无效严格拒绝），允许无签名（密钥渐进 rollout 用）。
- **Disabled**：不验 manifest 签名，仅靠 OS Authenticode/公证。
- `sequence` 单调高水位防回滚/防等价歧义（`SequenceState`，
  `enforce_monotonic_sequence` 开启时持久化比较）。
- **fork 双模式映射（设计 D3）**：未签名模式 = fork 自有 Ed25519 密钥对 +
  `Required` + OS 策略 Disabled；签名模式 = 追加 `windows_publisher: AnyOf([fork发布者])` /
  `mac_team: TeamId(fork团队)`。sha256 校验和两种模式都始终验证。
- 上游 OS 钉（仅引擎镜像复用上游签名产物时保留）：Windows
  `Anomaly Innovations, Inc https://anoma.ly/`、macOS team `5NZ4Q7NXJ4`。

## 5. Ed25519 签名（trust.rs / ed25519.rs / rune-update-sign）

target 签名 payload = 10 字段 NUL 分隔（`target_signing_message`）：

```
rune-update-v1\0target\0{app}\0{artifact}\0{channel}\0{sequence_dec}\0{version}\0{target_key}\0{size_dec}\0{alg}:{lower_hex}\0
```

patch 为 11 字段（`patch_signing_message`，追加 patch_format/from_sha256/
target_sha256/patch_size/patch_checksum）。RFC 8032 严格验证（拒非规范标量/
点编码/小阶点）。签名与种子编码：**base64**（`rune_base64::STANDARD`）。

工具（`crates/rune-update/src/bin/rune_update_sign.rs`，二进制名
`rune-update-sign`，从 desktop workspace `cargo build -p rune-update --bin rune-update-sign` 构建）：

```
rune-update-sign keygen [--out <seed-file>] [--force]
rune-update-sign manifest --app <slug> --artifact <name> --channel <ch>
    --version <ver> --sequence <u64> --target <key>=<file>[@<url>] (可重复)
    --key-file <path> | --key-env <VAR>
    [--rollout <1..100>] [--required] [--notes <text> | --notes-file <path>]
    [--patch <target>:<fmt>:<from_sha256>=<file>[@<url>]]
```

manifest 子命令自动哈希产物、填 size/sha256、签名、输出 schema:1 manifest——
**fork feed.ts 直接调用它，不在 TS 里重实现签名**（script/mb 零依赖原则）。
fork 私钥种子存发版机（env/文件，绝不入库）；公钥内嵌 app 信任配置。

## 6. 版本比较与 up-to-date 判定

SemVer 2.0.0 数值比较（允许 `v` 前缀；prerelease 按规范逐段比较）。
`2.6.5-my.N` 是合法 prerelease：`my.1 < my.2 < … < 2.6.5`（release）。
fork feed 只含 fork 版本，排序自洽；跨上游版本升级（2.6.6-my.1）天然更新。
`is_up_to_date_for`：installed_sha256 命中 primary/alternate 即最新；
否则 `SemverNewer` 策略下 offered ≤ current 即最新。

## 7. 引擎 feed（sidecar）

同一 unified API 协议，artifact 换 `browser-engine`/`office-engine`，
上游 app slug `opencode`（引擎镜像保留上游签名 → 信任钉不变，见设计第 4 节）。
引擎版本 `<cef>-<ENGINE_REVISION>`；manifest 带 `metadata.history`（旧版回退）
与 `revoked_versions`。fork 镜像时字节不动、仅重写 URL 到 OSS。

## 8. fork 映射速查

| 契约项 | 上游值 | fork 值 |
| --- | --- | --- |
| service base | opencode.ai/update | myopenbuild.com/update |
| app slug | opencode | myopenbuild |
| wire channel | latest/dev | latest/dev（beta 退役） |
| Ed25519 公钥 | 上游钥 | fork 自生成钥（keygen） |
| OS 签名策略 | Anomaly 发布者/team | 未签名模式 Disabled；证书位预留 |
| 资产 URL | opencode.ai/R2 | OSS 桶域名绝对直链 |
| sequence | 上游单调 | fork 每 channel 独立单调递增 |
````

- [x] **Step 4: 验证文档落盘并提交**

```powershell
Test-Path docs/fork/rune-feed-contract.md
git add docs/fork/rune-feed-contract.md
git commit -m "docs(fork): rune_update feed contract extracted at pinned rev"
```

预期：`True`；commit 成功。

---

### Task 8:（stretch）win-arm64 交叉构建验证

> **状态：defer → Phase 4。** MSVC ARM64 构建工具组件未装——lib/arm64 仅含 clang_rt sanitizer 库，缺 ARM64 CRT（libcmt/libvcruntime/msvcrt）与 arm64 链接器，in/Hostx64 无 arm64 目标。补齐需提权修改 VS 安装（Microsoft.VisualStudio.Component.VC.Tools.ARM64）；当前 shell 非管理员。Phase 0 出口仅 win-x64，不阻塞。

**Files:**
- 构建产物 `packages/desktop/target/aarch64-pc-windows-msvc/dev-fast/opencode-desktop.exe`

- [ ] **Step 1: 验证 MSVC ARM64 组件**

```powershell
& "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.ARM64 -property displayName
```

预期：返回实例名。若为空，安装组件：

```powershell
winget install Microsoft.VisualStudio.2022.BuildTools --override "--quiet --norestart --add Microsoft.VisualStudio.Component.VC.Tools.ARM64"
```

（已装 VS 其他版本则用 VS Installer GUI 勾选「MSVC v143 - VS 2022 C++ ARM64/ARM64EC build tools (Latest)」；装完重开终端。）

- [ ] **Step 2: 交叉构建**

```powershell
cd packages/desktop
cargo build --profile dev-fast -p opencode-desktop --no-default-features --features knobs --target aarch64-pc-windows-msvc
```

预期：`Finished`；产物存在：

```powershell
Test-Path target/aarch64-pc-windows-msvc/dev-fast/opencode-desktop.exe
```

- [ ] **Step 3: 记录状态**

成功 → 在计划勾选本任务；受阻（组件装不上/链接错误）→ 记录报错，**defer 到 Phase 4**（Phase 0 出口判据仅 win-x64，不阻塞）。

---

### Task 9:（stretch，可后置到 Phase 4 前）Linux 构建环境

> **状态：defer → Phase 4 前。** WSL Ubuntu 24.04 已确认，但 sudo 需密码（用户 paul）；Docker daemon 未启动。需用户提供 WSL 密码或同意启动 Docker Desktop 后再补齐。Phase 0 出口不含 linux。

**Files:**
- WSL 内 `~/mb-rune/`（仓库副本，非 Windows 工作树）

- [ ] **Step 1: 确认 WSL 发行版版本**

```powershell
wsl -d Ubuntu -- lsb_release -rs
```

预期：`24.04`（上游 Linux 构建口径）。若不是 24.04：改用 Docker（`docker run -it --name mb-rune-linux ubuntu:24.04 bash`，仓库用 `docker cp` 送入），后续命令同构。

- [ ] **Step 2: 安装系统依赖（上游 CI 清单）**

```powershell
wsl -d Ubuntu -- bash -lc "sudo apt-get update && sudo apt-get install -y libfontconfig1-dev libxkbcommon-dev libwayland-dev libx11-dev libxcb1-dev libdbus-1-dev libudev-dev libssl-dev rpm squashfs-tools curl build-essential pkg-config rsync"
```

预期：全部安装成功。

- [ ] **Step 3: WSL 内装 rustup**

```powershell
wsl -d Ubuntu -- bash -lc "curl https://sh.rustup.rs -sSf | sh -s -- -y"
```

预期：stable 装好（desktop 目录内由 rust-toolchain.toml 自动切 1.99.1）。

- [ ] **Step 4: 同步仓库副本（排除大目录）**

```powershell
wsl -d Ubuntu -- bash -lc "rsync -a --exclude node_modules --exclude target --exclude .git --exclude dist /mnt/d/Workspace/myopenbuild-client/ ~/mb-rune/"
```

预期：`~/mb-rune/packages/desktop/Cargo.toml` 存在。

- [ ] **Step 5: zig-cc 工具链 + 构建**

```powershell
wsl -d Ubuntu -- bash -lc "cd ~/mb-rune/packages/desktop && bash scripts/setup-linux-zig-cc.sh --glibc 2.31 --mode desktop && source ~/.cargo/env && cargo build --locked -p opencode-desktop --profile release-thin"
```

预期：长任务（首次 30~90 分钟）；`Finished release-thin profile`；`~/mb-rune/packages/desktop/target/release-thin/opencode-desktop` 存在。

- [ ] **Step 6: 记录状态**

成功 → 勾选；受阻 → 记录并 defer（Phase 0 出口不含 linux；Phase 4 发版管线前必须补齐）。

---

### Task 10: Phase 0 出口验证与收尾

**Files:**
- Modify: `docs/superpowers/plans/2026-12-20-rune-upgrade-phase0.md`（勾选状态）

- [x] **Step 1: 出口判据逐项核验**

```powershell
git branch --show-current          # rune-upgrade
git describe --tags                # 含 v2.6.5
git tag -l electron-line-archive   # 存在
git ls-remote --tags origin electron-line-archive   # 已推送
Test-Path packages/desktop/target/dev-fast/opencode-desktop.exe   # True
Test-Path packages/desktop/target/web/index.html                  # True
Test-Path docs/fork/rune-feed-contract.md                         # True
git log --oneline -4               # 契约 commit + 两个文档 cherry-pick + v2.6.5
```

人工确认：Task 5 冒烟三点（窗口打开/连上 server/UI 渲染）已通过。
stretch 任务（8/9）状态已记录（完成或 defer 原因）。

- [x] **Step 2: 更新计划勾选并提交**

把本文件已完成任务的 `- [ ]` 改为 `- [x]`，然后：

```powershell
git add docs/superpowers/plans/2026-12-20-rune-upgrade-phase0.md
git commit -m "docs(fork): phase 0 completion status"
```

- [x] **Step 3: 向用户汇报并启动 Phase 1 计划**

汇报出口判据结果 + stretch 状态。下一步：以本阶段产出为输入，用 writing-plans
写 Phase 1（品牌基础设施 + 幸存包意图重放）实施计划。

---

## 自审记录（计划作者）

- **spec 覆盖**：Phase 0 范围 = 设计第 1 节（分支骨架）+ 第 5 节构建环境 + 第 4 节契约提取 + 阶段骨架 Phase 0 出口判据 → Task 1/2/4/5/6/7/8/9 全覆盖。品牌/重放/更新链/管线属 Phase 1+，不在本计划。
- **占位符扫描**：无 TBD/TODO；Task 7 文档内容完整内嵌；Task 9 的 WSL/Docker 分支给了两套确定命令。
- **一致性**：工具链版本（1.99.1）、wasm-bindgen（0.2.129）、rune rev（0e644dd1）、profile 名（dev-fast/release-thin）、二进制名（opencode-desktop.exe，未品牌化——Phase 2 才改名）前后一致。