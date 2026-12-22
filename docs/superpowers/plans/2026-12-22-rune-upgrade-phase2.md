# Rune 升级 Phase 2 实施计划 · 桌面身份/品牌重建

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 `packages/desktop`（Rune Rust workspace）的用户可见身份从 OpenCode 换成 myopenbuild，并闭合 CLI 捆绑耦合、移除 egg、加安装器选目录页。

**Architecture:** 跨栈身份单一来源（`packages/brand` → `script/brand/rust.ts` 生成 `crates/brand`）；安装/更新器/数据目录身份常量改从 brand crate 读；干净断裂移除 Electron 迁移机制但保留共存读；i18n/Rust/plugins 显示串用可复跑扫荡脚本 + brand check 红→绿弧。

**Tech Stack:** Rust（Rune workspace，cargo）、TypeScript（Bun，brand 生成器/扫荡/审计）、PowerShell 7（打包/守卫）、Win32 TaskDialog + IFileOpenDialog（安装器）。

> **状态：待执行**（执行方式已由用户裁定：subagent-driven，连续执行 Phases 2–5，无每任务人工确认；
> 仅在不可逆/公开动作前停下标记：force-push 分支、推真实 tag、OSS/npm 发布、`merge -s ours main`、公开发版）。
>
> **设计锚点**：`docs/superpowers/specs/2026-12-20-rune-upgrade-design.md` §3（L75–104）；
> §4（L105–147）为 Phase 3 边界——**本阶段只动 updater 身份常量，不动信任策略/feed 重写/引擎镜像**。
> **意图真源**：`docs/fork/registry.md`（Phase 2 pending L451–472；KEEP 白名单 L212–248）。
> **前置**：Phase 1 已闭合（HEAD `62f76e995b`，54 线性 commits，出口判据全绿）。

## 目标

把 `packages/desktop`（Rune Rust workspace）的用户可见身份从 OpenCode 换成 myopenbuild：
安装身份、更新器身份、CLI 捆绑耦合闭合、数据目录 appId 键控、64-locale i18n + Rust 显示串扫荡、
字标/splash 换 fork 网格、egg 移除（my.2）、图标从 main 分支 master 再生成、安装器选目录页（my.3）、
plugins JS/apps/web 显示面、brand check 扩展到 Rust workspace（源码 + 构建产物）。

**出口判据**：
1. `bun script/brand/check.ts --require-targets`（根，含 Rust 源码 + 新鲜构建 exe/dll 二进制）零泄漏；
   `rust.ts --check` 生成物同步门绿；`script/brand` 测试全绿。
2. `pwsh scripts/guardrails.ps1`（packages/desktop）14 检查全绿。
3. win 安装器可装可启动：`package.ps1 -Profile release-thin -NoPgo` 出 setup.exe；静默装默认根 +
   `--dir` 自定义目录均成功；装后 exe `--version` 报 `myopenbuild <v> (<channel>)`；UI 选目录页可用。
4. `bun run check`（根）绿；`pwsh scripts/web.ps1 -Check`（wasm32）绿（目标缺失时按环境性登记）。
5. 树洁净、线性 conventional commits、无 push/tag。

## 架构与约束

- **desktop 零测试政策**（`packages/desktop/AGENTS.md`）：不加任何 `#[test]`/测试文件；验证 = 构建 + 运行
  （`--version`、`--fixture`、story、安装器实跑）。`script/brand`（TS，workspace 外）照常 TDD。
- **Cargo 命令 cwd 必须是 `packages/desktop`**；guardrails 只在 PR/出口跑一次（迭代中用定向构建验证；
  i18n/contract 数据正确性用聚焦 `bun scripts/guardrails/tables-check.mjs`）。
- **历史 parity 注释保留**（AGENTS.md）：引用 `packages/app/...`、`packages/ui/...`、opencode#NNNNN 的
  注释不改；fork 自有身份注释随身份手术更新。
- **生成物纪律**：`crates/brand/src/lib.rs` 由 `script/brand/rust.ts` 生成入库，绝不手改；
  plugin-spec `contract.json`/docs 用 `cargo run -p opencode-plugin-spec` 再生成；
  psbc 预烘焙缓存哈希校验自愈（见 P2.12）。
- **环境教训（registry L485–491，绑定）**：cargo 仅在
  `C:\Users\Administrator\.rustup\toolchains\1.99.1-x86_64-pc-windows-msvc\bin`（`.cargo\bin` 不存在）；
  bun PATH prepend `D:\Application\nvm\v24.22.3\node_modules\bun\bin`；`$env:TMP/TEMP="D:\tmp"`；
  `bun install --registry https://registry.npmjs.org`；测试仅从包目录；长构建 background + 输出文件；
  pwsh 7 无 `head`（用 `Select-Object -First`）。

## 控制器预核裁定（P2.1–P2.16，执行前已核定落点现值）

- **P2.1 干净断裂（设计 L99–100）**：移除 fork 面向的迁移机制——`InstallMode::{Official,ReplaceElectron,
  AdoptLegacyRune}`、`win/electron.rs` 的 CHANNELS/find_electron_root/finish/leave_shared/retarget_links 等、
  `mod.rs` 的 legacy_rune_product/retire_legacy_rune/hand_back_opencode/write_opencode_fallback/
  restore_opencode_if_missing/opencode_desktop/classify_refresh_owner 的 Adopt/Coexist 分支。
  **预核发现的非惰性风险**：`electron.rs CHANNELS` 以 `STABLE_ID/DEV_ID` 键控——appId 改名后
  `for_id(fork_id)` 仍匹配，ReplaceElectron 会指向上游 Electron 安装；`hand_back_opencode` 在
  fork scheme≠opencode 时每次 register 触发，可能把上游 `opencode://` 劫持到 fork exe。故移除是
  共存强制，不是可选清理。**保留共存读**：browser-pane cookie/keychain 导入（"OpenCode Safe Storage"
  等上游拥有的名字）、sidecar cli.rs L767–781 官方 CLI 回落路径、dirs.rs `official()`、
  `electron::is_shared` 共享目录守卫（防 fork 装进上游 `@opencodedesktop` 目录）、
  `running_for_install/close_for_install`（委托 ru::process，"is running" 页仍需要）。
- **P2.2 二进制命名分层**：cargo 包名/bin 名/导出符号（`opencode-desktop`、`opencode-desktop-thin`、
  `opencode_desktop_app.dll`、`opencode_desktop_run`、`opencode-rune-setup`）**KEEP 功能内部名**
  （设计 L96）；只改 **staged/打包名**：`myopenbuild-desktop.exe/dll`（package.ps1 staging +
  product.rs EXE/DLL + thin LIBRARY + build.rs embed_library 名）、产物 stem
  `myopenbuild-<version>-windows-<arch>`。`cargo run` 开发循环产物仍叫 opencode-desktop.exe。
- **P2.3 appId/目录方案**：`cn.myopenbuild.desktop{,.dev,.beta,.local}`（Brand.appID* 已存在）；
  数据目录 slug `myopenbuild`（dirs.rs APP_ID、install.rs folder_of、config_os forbidden_data_dirs
  追加 fork 变体并保留上游 rune-opencode*/.opencode/opencode 保护）；安装文件夹 stable/dev = appId
  （沿用上游 folder 规则 product.rs L104–108），beta/local = folder_of(name)。
  `~/.opencode` 功能目录不变（registry 既有决策）。
- **P2.4 GUI_EXE_NAMES**（rune_update detect.rs is_positive_gui_exe / siblings.rs 用，经
  RUNE_UPDATE_GUI_EXES 传 helper）= `["myopenbuild", "myopenbuild Dev", "myopenbuild-desktop",
  "opencode-desktop"]`——末项是 dev `cargo run` 二进制名（功能内部名，小写不泄漏）。
  上游 `opencode-dev/opencode-dev-local/opencode-rune` 移除（干净断裂）。
  **预核更正**：GUI_EXE_NAMES 不含 opencode-cli（预研前提修正）；CLI 耦合在
  EXCLUDED_SIBLING_BINARIES/extra_warm_binaries/sidecar 解析链。
- **P2.5 信任边界**：`MAC_SIGNING_TEAM`、`EXPECTED_PUBLISHER`、`ACCEPTED_PUBLISHERS`、
  `TrustPolicy{ed25519/signature_mode/monotonic/mac_team/windows_publisher}` 全部**不动**→ Phase 3。
- **P2.6 fork 自有 OS 集成名改名**：POLICY_KEY → `SOFTWARE\Policies\myopenbuild`；
  linux desktop 标记 `X-OpenCode-Managed`/`X-OpenCode-Prefix` → `X-MyOpenBuild-Managed`/
  `X-MyOpenBuild-Prefix`（写读双方都在 fork 内）；版本横幅 `opencode-rune` → `myopenbuild`
  （boot.rs L59 + lib.rs L575 + config_os L249 + package.ps1 L238 门四处同步）；
  HELPER_PREFIX → `myopenbuild-update-helper-`（thin HELPER_PREFIXES 同步）；
  SxS manifest `Anomaly.OpenCodeRune[.Setup]` → `MyOpenBuild.Desktop[.Setup]`；
  mac frame key `OpenCodeRuneMain` → `MyOpenBuildMain`；dictation SOURCE → `myopenbuild`。
  `LEGACY_ENV_PREFIX=OPENCODE_UPDATE`、`OPENCODE_*` env、`opencode.sqlite*` 数据文件名 KEEP。
- **P2.7 上游提供商/计划显示名 KEEP**（registry L237–239 白名单）：unpaid.rs FEATURED
  `("opencode","OpenCode")`、go_refusal/scenes/models 的 OpenCode Go/Plus/Teams/Free 计划名、
  `dialog.provider.opencodeGo.tagline` 值——文件级豁免登记（LEAK_PATTERN 已排除 Go/Zen/Console/
  Free/Browser Proxy，但 Plus/Teams 与裸 OpenCode 需豁免）。
- **P2.8 i18n 四层全部就地扫荡**（fill 3693 + official 4566 + rune 1709 处 OpenCode；intl 0）：
  official/intl 层是 sync.ts 从上游 checkout 的产物——**fork 化后禁止再从上游 re-sync**，
  sync.ts 头部注释改为 fork 所有权声明；Rust `msg(key,"fallback")`/`t!` 回落字面量与 JSON 值
  **同规则同步扫荡**（Task 7/8 锁步）。tables-check 3/3b 守 key 集。
- **P2.9 字标新网格（控制器已设计）**：fork "myopenbuild" 11 字形 × 30 单位字距 = **330×42**
  （上游 8×30=234×42）；whole-point pitch 网格 110×14；笔画 6 单位；x-height 带 y6–36，
  ascender y0，descender y42；counter 下半 weak 色。RECTS 48 条 + splash 11 条 SVG 路径见 Task 10
  （逐顶点与 RECTS 并集边界一致，零漂移不变量）。egg 移除后静态字标从现有 wasm 路径泛化到 native。
- **P2.10 图标**：master `packages/desktop/icons/app-icon.png` 仅存于 origin/main（blob 1ad1b848）；
  main 上 dev/beta 图标树**完全相同**（tree 5291a9d8），prod 不同（4404b00f）。恢复 master +
  各通道参考集，用 tauri CLI（ico/icns/Square*）+ sharp（png 尺寸/linux 16–256/art-512/web pwa）
  再生成 Rune 面；`icon.icon` Liquid Glass（mac actool）推迟 Phase 4 登记。
- **P2.11 安装器选目录**：TaskDialog 无编辑控件——新增 `Stage::Directory` 页（content 显示当前根 +
  "Browse…" 按钮调 **IFileOpenDialog**（FOS_PICKFOLDERS|FOS_FORCEFILESYSTEM|FOS_PATHMUSTEXIST）+
  "Install"）；选完用 `InstallLocation::resolve(p, Some(dir), false)` 重解析（checked_path_for
  路径安全 + 所有权校验已在），TDM_SET_ELEMENT_TEXT 更新 content；失败显示错误保留旧路径。
  windows-sys 需加 `Win32_UI_Shell`、`Win32_System_Com` features。静默 `--dir`/`/D=` 路径不变；
  默认仍用户级；更新/卸载跟随注册根（已支持任意根）。
- **P2.12 psbc 预烘焙缓存**：`web-plugin-records-en.json` 条目按 `sources::embedded_hash(id)` 校验，
  插件源扫荡后哈希必变 → 全部条目自动失效回落 PageLater（psbc_web/mod.rs L38–71 自愈）。
  **清空为空表**（parse_records 空 → 不 seed）+ 注释说明；再生成（从 fork web 构建捕获）登记 residual。
  不手改条目内容。
- **P2.13 brand check 扩展**：`shared.ts` 加 Rust 字面量提取（双引号串 + r"…"/r#"…"# 原始串，
  跳过注释——parity 注释天然豁免）+ **文件级豁免表**（path regex × 精确字面量，防裸 "OpenCode"
  全局豁免误放显示串）；check.ts 默认 targets 加 desktop .rs/i18n JSON/plugins JS+toml/web html+manifest；
  exe/dll 二进制 allowances 出口时从真实构建字节重推导（Phase 1 先例）。`rust.ts --check`
  再生成比对门接入 check.ts 开头（设计 L79「brand check 校验两边同步」）。
- **P2.14 上游共享引擎名 KEEP**：`OpenCode Browser Engine.app`/`OpenCode Office Engine.app`、
  `co.anomaly.opencode` 引擎目录、CEF keychain `OpenCode Browser Safe Storage`、
  proxy realm `OpenCode Browser Proxy`（LEAK_PATTERN 已排除）、net-trust SIDECAR_USER_AGENT
  `"OpenCode"` 与 github_pr UA（服务器可见 token，上游兼容）——文件级豁免；Phase 3 引擎镜像时复核。
- **P2.15  crate 命名**：新 crate 目录 `crates/brand`，包名 `opencode-brand`（workspace 内部命名
   convention；fork 附加，registry 登记外科手术点）；`#![forbid(unsafe_code)]`、零依赖、≤800 行
  （Rule 8 无需豁免，生成物 ~40 行）；members 按字母序插 `crates/authenticode` 之后（L48 后）。
- **P2.16 红基线弧**：Task 1 扩展扫描后 brand check 对 Rust 源**预期红**（泄漏清单 = 扫荡任务清单）；
  每任务用定向 grep 验证削减；出口零泄漏。中间 commit 不要求 brand check 绿（Phase 2 内红→绿弧）。

## 任务 DAG 与执行顺序

```
T1 brand crate+生成器+check 扩展 ─┬─► T2 win-install 身份+干净断裂+数据目录 ─┬─► T4 updater 身份 ─► T5 打包管线 ─► T12 选目录页
                                 ├─► T3 CLI 捆绑闭合 ────────────────────────┘                                        │
                                 ├─► T6 POPULAR 首位                                                                  │
                                 ├─► T7 i18n 扫荡 ─► T8 Rust 显示串 ─► T9 plugins/web/元数据 ─► T10 字标+egg 移除      │
                                 └─► T11 图标 ────────────────────────────────────────────────────────────────────────┴─► T13 出口门
```

执行顺序：**T1→T2→T3→T4→T5→T6→T7→T8→T9→T10→T11→T12→T13**（串行 implementer；只读探索/环境准备可并行）。

## 执行协议（沿用 Phase 1）

- 每任务 fresh implementer subagent：prompt 内联本计划该任务**完整文本** + 环境教训 + 约束；
  绝不让 implementer 读本计划文件以外的上下文猜测；implementer 自行读目标文件核实现值。
- 每任务后只读 spec-compliance review（对照任务文本逐条核）；非机械任务加 quality review；
  通过后控制器记账（本文件勾选 + 执行记录 commit）。
- implementer 报 BLOCKED 须带具体细节；控制器可裁定或升级用户。
- 提交：conventional `type(desktop|brand): …` 单 scope；每任务至少一个 commit；树洁净。
- 构建验证命令模板（pwsh，cwd=packages/desktop）：
  ```pwsh
  $env:PATH = "C:\Users\Administrator\.rustup\toolchains\1.99.1-x86_64-pc-windows-msvc\bin;D:\Application\nvm\v24.22.3\node_modules\bun\bin;$env:PATH"
  $env:TMP = "D:\tmp"; $env:TEMP = "D:\tmp"
  cargo build -p opencode-desktop 2>&1 | Tee-Object D:\tmp\p2-tN-build.txt
  ```
  长构建 background + 输出文件；首次全量 debug 构建较慢，后续增量。

---

## Task 1 — Brand 真源扩展 + rust.ts 生成器 + crates/brand + brand check Rust 扩展

**目标**：跨栈身份单一来源落地（设计 L77–80、L101–103）；生成物入库 + 同步门；Rust 扫描红基线建立。

**Steps:**
- [x] 1a Brand 真源扩展（6 新字段 + L15 陈旧注释修正）
- [x] 1b TDD：rust.test.ts 先写跑红 → rust.ts 生成器实现跑绿 → 生成 crates/brand/src/lib.rs
- [x] 1c crates/brand Cargo.toml + workspace members 插入 + `cargo build -p opencode-brand`（Cargo.lock 更新入库）
- [x] 1d TDD：shared.test.ts 新用例先红 → shared.ts/check.ts Rust 扩展实现跑绿
- [x] 红基线：brand check 全清单落盘 D:\tmp\p2-t1-red-baseline.txt + 按文件分组计数表
- [x] 验证与提交（2 commits）+ 控制器记账

### 1a. `packages/brand/src/index.ts` 扩展（外科手术点）

在 `Brand` freeze 对象内追加（保持现有字段与注释风格；L15 陈旧注释
"Desktop electron-updater feed root; channels at /update/desktop/{dev,beta,stable}/." 改为
"Desktop rune_update AnomalyFeed service base; unified API at /update/api/{latest|dev}/desktop/myopenbuild."）：

```ts
  /** URL scheme the desktop registers (stable/dev); beta/local derive in the Rust generator. */
  scheme: "myopenbuild",
  /** Display publisher in Apps & features and PE CompanyName. */
  publisher: "myopenbuild",
  /** Packaged desktop binary base name (staged exe/dll; cargo package names stay internal). */
  desktopBinaryBase: "myopenbuild-desktop",
  /** Bundled CLI binary base name (fetch-cli.mjs stages it; Rust sidecar resolves it). */
  cliBinaryBase: "myopenbuild-cli",
  /** AppDirs slug for the desktop's own data/cache/logs folders. */
  dataDirSlug: "myopenbuild",
  /** What's-new changelog feed the updater plugin reads. */
  changelogURL: "https://myopenbuild.com/changelog.json",
```

### 1b. `script/brand/rust.ts` 生成器（新文件，先例 `packages/cli-rs/script/gen/flags.ts`）

- `import { Brand } from "../../packages/brand/src/index.ts"`；`fileURLToPath(new URL(...))` 定位输出
  （Windows 驱动字母安全，Task 9 先例）。
- 输出 `packages/desktop/crates/brand/src/lib.rs`，头行
  `// Generated by script/brand/rust.ts from packages/brand/src/index.ts. Do not edit.`，
  `#![forbid(unsafe_code)]`，`pub const` 表（值全部从 Brand 派生，通道变体按现值约定拼接）：

```rust
pub const PRODUCT_NAME: &str = "myopenbuild";            // Brand.productName
pub const PRODUCT_NAME_DEV: &str = "myopenbuild Dev";
pub const PRODUCT_NAME_BETA: &str = "myopenbuild Beta";
pub const APP_ID: &str = "cn.myopenbuild.desktop";
pub const APP_ID_DEV: &str = "cn.myopenbuild.desktop.dev";
pub const APP_ID_BETA: &str = "cn.myopenbuild.desktop.beta";
pub const APP_ID_LOCAL: &str = "cn.myopenbuild.desktop.local";   // appID + ".local"
pub const SITE_URL: &str = "https://myopenbuild.com";
pub const UPDATE_BASE_URL: &str = "https://myopenbuild.com/update";
pub const UPDATE_API_BASE_URL: &str = "https://myopenbuild.com/update/api";
pub const SCHEME: &str = "myopenbuild";
pub const SCHEME_BETA: &str = "myopenbuild-beta";        // scheme + "-beta"
pub const SCHEME_LOCAL: &str = "myopenbuild-local";      // scheme + "-local"
pub const PUBLISHER: &str = "myopenbuild";
pub const DESKTOP_EXE: &str = "myopenbuild-desktop.exe"; // desktopBinaryBase + ".exe"
pub const DESKTOP_DLL: &str = "myopenbuild-desktop.dll";
pub const DESKTOP_EXE_BASE: &str = "myopenbuild-desktop";
pub const CLI_NAME: &str = "myopenbuild-cli";
pub const CLI_EXE: &str = "myopenbuild-cli.exe";
pub const CLI_DEV_NAME: &str = "myopenbuild-cli-dev";    // cliBinaryBase + "-dev"
pub const CLI_DEV_EXE: &str = "myopenbuild-cli-dev.exe";
pub const CLI_VERSION_FILE: &str = "myopenbuild-cli.version";
pub const DATA_DIR_SLUG: &str = "myopenbuild";
pub const LINUX_PACKAGE_NAME: &str = "myopenbuild";
pub const LINUX_PACKAGE_NAME_DEV: &str = "myopenbuild-dev";
pub const LINUX_PACKAGE_NAME_BETA: &str = "myopenbuild-beta";
pub const LINUX_PACKAGE_NAME_LOCAL: &str = "myopenbuild-dev-local";
pub const VERSION_BANNER_PREFIX: &str = "myopenbuild";
pub const HELPER_PREFIX: &str = "myopenbuild-update-helper-";
pub const CHANGELOG_URL: &str = "https://myopenbuild.com/changelog.json";
```

- `--check` 模式：内存再生成与已入库文件逐字节比对，漂移 exit 1 并打印 diff 摘要；
  正常模式 `Bun.write` + console.log 常量数。
- **TDD**：`script/brand/rust.test.ts`（bun test，从 script/brand 目录跑）：
  ①再生成与入库文件一致（漂移门自证）；②输出含全部常量名且值与 Brand 派生一致；
  ③`--check` 对篡改副本 exit 1（用临时目录副本，不污染入库文件）。先写测试跑红，再实现跑绿。

### 1c. `packages/desktop/crates/brand/`（fork 附加 crate，registry 外科手术点）

- `Cargo.toml`：`[package] name = "opencode-brand"`，`version = "0.0.1"`，
  description "myopenbuild identity constants generated from packages/brand (script/brand/rust.ts)"，
  `edition.workspace = true`、`license.workspace = true`、`[lints] workspace = true`；零依赖。
- `src/lib.rs`：生成器输出（1b），入库。
- workspace `Cargo.toml` members：`"crates/authenticode",` 行后插 `"crates/brand",`（字母序）。
- 验证：`cargo build -p opencode-brand`（cwd=packages/desktop）exit 0。

### 1d. brand check Rust 扩展（`script/brand/shared.ts` + `check.ts`）

- `shared.ts`：
  - `rustLiteralBodies(text: string): string[]`——提取 `.rs` 双引号串（处理 `\"`/`\\` 转义）与
    原始串 `r"…"`、`r#"…"#`（含 `r##` 级）；**跳过 `//`、`/* */`、`//!`、`///` 注释**；
    字节串 `b"…"` 按双引号串处理。导出。
  - `RUST_SOURCE` scope regex：`packages/desktop/(apps|crates|features)/…/*.rs`（排除 target/）。
  - `RUST_FILE_ALLOWANCES: ReadonlyArray<{ file: RegExp; literal: string }>`——文件级精确豁免
    （P2.7/P2.14 共存名；初始表，Task 8/9 扫荡时按实际泄漏增补，每条须注释理由）：
    ```ts
    // 上游 Electron 共存读（win-install electron.rs 残留守卫 / browser-pane 导入 / sidecar 官方回落）
    { file: /win-install[\\/]src[\\/]win[\\/]electron\.rs$/, literal: "OpenCode.exe" },
    { file: /win-install[\\/]src[\\/]win[\\/]electron\.rs$/, literal: "OpenCode Dev.exe" },
    { file: /win-install[\\/]src[\\/]win[\\/]electron\.rs$/, literal: "Uninstall OpenCode.exe" },
    { file: /browser-pane[\\/]src[\\/]/, literal: "OpenCode Safe Storage" },
    { file: /browser-engine[\\/]src[\\/]/, literal: "OpenCode Browser Safe Storage" },
    { file: /(browser-pane|office)[\\/]src[\\/]/, literal: "OpenCode Browser Engine.app" },
    { file: /(browser-pane|office)[\\/]src[\\/]/, literal: "OpenCode Office Engine.app" },
    { file: /sidecar[\\/]cli\.rs$/, literal: "OpenCode" },        // 官方 Desktop 回落路径段（Task 3 核实际字面量后精确化）
    { file: /net-trust[\\/]src[\\/]sidecar[\\/]mod\.rs$/, literal: "OpenCode" }, // SIDECAR_USER_AGENT 上游兼容
    { file: /browser[\\/]github_pr\.rs$/, literal: "OpenCode" },  // 同上 UA
    { file: /connect[\\/]src[\\/]unpaid\.rs$/, literal: "OpenCode" }, // 保留集成显示名（registry 白名单）
    { file: /kit[\\/]src[\\/]model[\\/]go_refusal\.rs$/, literal: "OpenCode Plus" },
    { file: /kit[\\/]src[\\/]model[\\/]go_refusal\.rs$/, literal: "OpenCode Teams" },
    { file: /client[\\/]http\.rs$/, literal: "X-OpenCode-Capabilities" },
    { file: /kit[\\/]src[\\/]client\.rs$/, literal: "X-OpenCode-Capabilities" },
    { file: /mcp-apps[\\/]src[\\/]server\.rs$/, literal: "X-OpenCode-Mcp-App" },
    ```
    （Task 2 移除 electron.rs CHANNELS 后前三条若失效则删；豁免表以实际扫描结果收敛，
    每条必须对应真实共存读，不得为显示串开豁免。）
  - `RUST_BINARY_ALLOWANCES: ReadonlyArray<RegExp>`——exe/dll 二进制审计用，初始为空，
    **Task 13 从真实构建字节重推导**（Phase 1 BINARY_ALLOWANCES 先例：锚定上下文、覆盖全泄漏跨度）。
  - 更新 L101–108 的「desktop 延后」注释为已扩展说明。
- `check.ts`：
  - 开头加生成物同步门：`Bun.spawnSync(["bun", "script/brand/rust.ts", "--check"])` 非 0 即 fail。
  - 默认 targets 追加：`packages/desktop/{apps,crates,features}/**/*.rs`、
    `packages/desktop/crates/opencode-i18n/locales/**/*.json`、
    `packages/desktop/plugins/**/*.js`、`packages/desktop/plugins/**/*.toml`、
    `packages/desktop/apps/web/index.html`、`packages/desktop/apps/web/pwa/manifest.webmanifest`。
  - `.rs` → `rustLiteralBodies` + LEAK_PATTERN + RUST_FILE_ALLOWANCES（file 匹配且 body 精确相等才豁免）；
    locales JSON / plugin.toml / html / webmanifest → 原文 LEAK_PATTERN（key 全小写不匹配）；
    plugins JS → 现有 `literalBodies` + FUNCTIONAL_LITERALS + RUST_FILE_ALLOWANCES。
  - 二进制分支：latin1 + `binaryBrandLeaks`（现有）+ RUST_BINARY_ALLOWANCES 覆盖检查。
- **TDD**：`shared.test.ts` 增 rustLiteralBodies 用例（转义/原始串/注释跳过/字节串）+
  文件级豁免精确性用例（豁免不误放同文件其他显示串）。先红后绿。
- **红基线**：跑 `bun script/brand/check.ts`（根）记录泄漏全清单到 `D:\tmp\p2-t1-red-baseline.txt`
  并把**按文件分组的计数表**写入本任务执行记录（后续任务削减的对照）。预期红（P2.16）。

### 验证与提交

- `cd script/brand; bun test`（全绿，含新用例）；`bun script/brand/rust.ts --check` exit 0；
  `cargo build -p opencode-brand` exit 0；红基线清单落盘。
- commits：`feat(brand): add desktop identity constants and rust generator`（1a+1b+1c）、
  `feat(brand): extend brand check to the Rune workspace`（1d）。
- 控制器记账：registry 外科手术点登记（crates/brand + workspace members + Brand 新字段）。

---

## Task 2 — win-install 身份 + 干净断裂 + 数据目录 appId 键控

**目标**：设计 L85/L87 + P2.1/P2.3。安装身份全换 fork；迁移机制移除；共存守卫保留。

**Steps:**
- [x] 2a product.rs 身份常量改从 brand crate 读（加依赖 + 重导出 + folder 规则保持）
- [x] 2b 干净断裂移除（electron.rs/location.rs/mod.rs/install.rs/卸载 install.rs/lib.rs 导出）
- [x] 2c 数据目录 appId 键控（dirs.rs/config_os forbidden/paths.rs redact + apps/desktop 加 brand 依赖）
- [x] 验证（全链构建 + 定向 grep + 泄漏计较红基线下降 + --version 启动不崩）与提交（3 commits）+ 控制器记账

### 2a. `crates/win-install/src/product.rs`（现值已预核）

- 常量改从 brand crate 读（`win-install/Cargo.toml` 加 `opencode-brand = { path = "../brand" }`；
  重导出保持调用方兼容）：
  - L11 `EXE` = `opencode_brand::DESKTOP_EXE`（"myopenbuild-desktop.exe"）；
    L13 `DLL` = `opencode_brand::DESKTOP_DLL`；L15 `PUBLISHER` = `opencode_brand::PUBLISHER`；
    L16 `HOMEPAGE` = `opencode_brand::SITE_URL`。
  - L18 `OPENCODE_SCHEME` **删除**（hand-back 机制随 P2.1 移除）；新增
    `pub const SCHEME: &str = opencode_brand::SCHEME;`（调用方 grep 改引用）。
  - L19–21 `STABLE_ID/DEV_ID/LOCAL_ID` = brand APP_ID/APP_ID_DEV/APP_ID_LOCAL；
    新增 `pub const BETA_ID: &str = opencode_brand::APP_ID_BETA;`。
  - L23 `FAMILY` = `"cn.myopenbuild.desktop"`（brand APP_ID 前缀族）；
    L26 `LEGACY_RUNE_ID` **删除**。
  - `default_name`：stable "myopenbuild"、beta "myopenbuild Beta"、dev "myopenbuild Dev"（brand 常量）。
  - `default_id`：beta → BETA_ID（原 "anomaly.opencode-rune.beta"）。
  - `default_linux_id`：stable "myopenbuild"、dev "myopenbuild-dev"、beta "myopenbuild-beta"、
    local "myopenbuild-dev-local"（brand LINUX_PACKAGE_NAME*）。
  - `default_scheme`：stable/dev SCHEME、beta SCHEME_BETA、local SCHEME_LOCAL。
  - L104–108 folder 规则保持（id == STABLE_ID || DEV_ID → folder = id）。
  - `to_spec`：`with_family(STABLE_ID, vec![])`（无 legacy 额外 id）；
    `with_app_artifact("myopenbuild", "desktop")`；`with_accepted_artifacts(vec!["desktop".to_owned()])`
    （fork feed 只供 desktop artifact，rune-feed-contract）；**删除** `with_allowed_existing_exes`
    调用（默认空）；protected_data_dirs 用新 STABLE_ID/DEV_ID（自动）；
    L161 注释 "this OpenCode channel identity" → "this myopenbuild channel identity"。
- 头部 doc 注释更新为 fork 身份描述（保留对 rune_update ProductSpec 的引用）。

### 2b. 干净断裂移除（P2.1 清单）

- `win/electron.rs`：删 CHANNELS/ChannelSpec/for_id/find_electron_root/shared_dir 的迁移用法/
  finish/leave_shared/leftover_shared/remove_stages/retarget_links/remove_colliding_electron_shortcut/
  uninstall_key/entries_if_present 中仅迁移用的部分；**保留** `is_shared`（+其依赖的 shared_dir/
  is_regular_dir，守卫用）、`running_for_install`/`close_for_install`（ru::process 委托）。
  文件 doc 改为「上游 Electron 共存守卫与进程工具；fork 不做 Electron 迁移（干净断裂）」。
- `win/location.rs`：`InstallMode` enum 删除；`InstallLocation { root }`；
  `resolve` 简化为现 L42–67 的无 ChannelSpec 分支（dir override → updated 时 registered root →
  default；checked_path_for + validate_location），删 L68–113 迁移解析；
  `atomic_receipt`/`old_exe` 删除；`running`/`close_running` 传 `None` old_exe；
  `finish` 删除（SideBySide 恒 Ok(())）；`revalidate` 保留（去掉 mode 参数）；
  `validate_location`：保留 is_shared 祖先守卫（错误文案 "Cannot install into the shared
  Electron directory."）+ `owned_by_other_channel`（家族谓词改 fork）；删 ReplaceElectron 重叠/
  AdoptLegacyRune/check_channel_contents 分支；`overlaps_path` 等仅迁移用的辅助删除。
  显示错误串里的 "another OpenCode install" → "another myopenbuild install"（Task 8 统一扫，
  此处随改随扫均可，保持字面量一致）。
- `win/mod.rs`：`in_opencode_family` → `in_family`：`name == STABLE_ID ||
  name.strip_prefix("cn.myopenbuild.desktop.").is_some_and(|r| !r.is_empty())`；
  `other_installs`/`entry_at` 用新谓词；`registered_product_for_root` 删 legacy 分支；
  删 legacy_rune_product/hand_back_legacy_scheme/retire_legacy_rune/classify_refresh_owner 的
  Adopt/Coexist 分支（RefreshOwner 简化为 RegisteredHere/Unregistered 两态）、
  write_opencode_fallback/restore_opencode_if_missing/hand_back_opencode/opencode_desktop/
  live_registered_exe；`register` = ru::register + Ok(Vec::new())（保留签名供日志）；
  `unregister` = ru::unregister + associations_changed（删 opencode scheme 回交）；
  `refresh` 两态；L166 `"OpenCode (Rune)"` 随 legacy 函数删除。
- `apps/installer/src/install.rs`：L220 `replaces_electron = location.atomic_receipt()` 及
  receipt 分支简化（恒 false 路径）；L258 `location.finish(...)` 调用删除。
  `prestage.rs` L51 resolve(p, dir, true) 不变（updated 路径已支持）。
- `apps/desktop/src/workspace/system/install.rs`（卸载）：L174 临时副本名
  `opencode-rune-uninstall-{pid}.exe` → `myopenbuild-uninstall-{pid}.exe`；
  `folder_of` L337–354：`rune-opencode` → `myopenbuild`（.stable/.beta/.pr-N 后缀同构）；
  L20/L261/L335–336 注释同步；L490/492 "Your OpenCode sessions stay on the server." →
  "Your myopenbuild sessions stay on the server."（显示串，此处直接改）。
- `crates/win-install/src/lib.rs` 导出表同步（删 LEGACY_RUNE_ID 等）。

### 2c. 数据目录 appId 键控（P2.3）

- `apps/desktop/src/workspace/system/dirs.rs`：L33 `APP_ID = "myopenbuild"`、
  L34 `DEBUG_APP_ID = "myopenbuild.debug"`（用 brand DATA_DIR_SLUG 拼接或常量直写——
  dirs.rs 在 apps/desktop，加 opencode-brand 依赖读常量）；`pr_id` L57–71 前缀改
  `cn.myopenbuild.desktop.pr.`（保留对旧前缀的剥离？**不保留**——干净断裂，fork 无旧 PR 构建）；
  L101 mac logs sibling `format!("opencode-rune{}")` → `format!("myopenbuild{}")`；
  L121 updates() beta id → BETA_ID；L114 注释同步；`official()`/`engine()`/`hex_support()` **不动**。
- `features/updater/src/config_os.rs` L256–263 `forbidden_data_dirs`：保留
  `.opencode`/`opencode`/`rune-opencode*`（上游数据保护），**追加**
  `myopenbuild`/`myopenbuild.stable`/`myopenbuild.beta`/`myopenbuild.debug`。
- `features/export-logs/src/redact/paths.rs` L618：`"rune-opencode"` 旁追加 `"myopenbuild"`。
- `apps/desktop/Cargo.toml` 加 `opencode-brand = { path = "../../crates/brand" }`。

### 验证与提交

- `cargo build -p opencode-desktop` + `cargo build -p opencode-rune-setup` exit 0
  （win-install/updater/installer 全链编译）；
  定向 grep：`crates/win-install` 内无 `ai.opencode.desktop`/`anomaly.opencode-rune`/
  `OpenCode.exe` 残留（electron.rs 共存守卫除外——若 CHANNELS 已删则应零残留）；
  `brand check` 泄漏计数计较红基线下降（win-install 组）。
- 运行验证：`cargo run -p opencode-desktop -- --version` 仍报旧横幅（Task 5 才改）但启动不崩；
  安装器实跑在 Task 12/13。
- commits：`feat(desktop): rebrand windows install identity to myopenbuild`（2a）、
  `refactor(desktop): drop electron migration machinery for clean break`（2b）、
  `feat(desktop): key data dirs by the fork app id`（2c）。
- 控制器记账：registry 意图处置表更新（迁移机制移除 = D2 落地；共存读 KEEP 清单）。

---

## Task 3 — CLI 捆绑耦合闭合（fetch-cli ↔ Rust 原子对齐）

**目标**：设计 L86 耦合闭合；registry L121/L310–311 transient 消除。
**预核风险**：fetch-cli 已 stage `myopenbuild-cli[.exe]`（L203–205），Rust 仍找 `opencode-cli` →
bundled CLI 不可见、静默回落系统 opencode。本任务原子闭合。

**Steps:**
- [x] cli.rs executable_name/dev_executable_name/cli_binary_name + 系统回落两轮候选（fork 优先）+ 版本文件/线程名/注释
- [x] trampoline.rs/sidecar mod.rs 注释 + install_cli.rs macOS 全落点
- [x] updater EXCLUDED_SIBLING_BINARIES/extra_warm_binaries/config_os 版本文件 + fetch-cli 注释 + dev cli staging 排查
- [x] 验证（构建 + 定向 grep KEEP 对照 + fetch-cli override 端到端 + fixture bundled 解析命中）与提交 + 控制器记账

### 落点（现值已预核）

- `apps/desktop/src/workspace/servers/sidecar/cli.rs`：
  - L170–171 `executable_name()` → `opencode_brand::CLI_EXE`/`CLI_NAME`；
    L174–175 `dev_executable_name()` → `CLI_DEV_EXE`/`CLI_DEV_NAME`；
    L178–179 `cli_binary_name()` → `"myopenbuild.exe"`/`"myopenbuild"`（系统 PATH 上的 fork CLI 名）。
  - **系统回落共存**：`find_system_or_official_cli`（L639+）PATH 搜索与标准安装目录先找
    fork 名再找上游 `opencode`（保留上游共存回落；实现为两轮候选，fork 优先）；
    L767–781 官方 OpenCode Desktop 回落路径**不动**（共存读，豁免登记）；
    L698 linux share 探测 `share.join("opencode-cli")` 旁追加 `myopenbuild-cli` 探测。
  - L416 版本文件 → `opencode_brand::CLI_VERSION_FILE`；L133/L151 注释同步；
    L236/L613 staged 副本名随 executable_name() 自动；
    线程名 `opencode-cli-clean`/`opencode-cli-ver` → `myopenbuild-cli-*`（内部，一致性）；
    L28 `ERR_CLI_NOT_FOUND` 显示串若含 OpenCode 按 Task 8 规则扫（此处可先改）。
  - L5/L8/L355/L584/L671/L682 doc 注释中 fork 自有描述更新；上游 parity 引用保留。
- `sidecar/trampoline.rs`：L7/L9/L14/L33/L219 doc 注释中 `opencode-cli.exe`/`opencode-desktop.exe`
  描述更新为 fork staged 名（行为不变——spawn 用解析结果路径）；
  `sidecar/mod.rs` L196/L216 注释同步。
- `apps/desktop/src/workspace/system/install_cli.rs`（macOS，Phase 4 前置）：
  L41 `SYSTEM_TARGET = "/usr/local/bin/myopenbuild"`；L195 `Resources/opencode-cli` →
  `Resources/myopenbuild-cli`；L268 fallback `~/.opencode/bin/myopenbuild`（功能目录 KEEP）；
  osascript SCRIPT L240 `ln -s … tmp_dir/opencode` → `myopenbuild`、
  `.opencode-cli.XXXXXX` 临时目录前缀 → `.myopenbuild-cli.XXXXXX`；
  L214 `.opencode-install-{pid}.tmp` → `.myopenbuild-install-{pid}.tmp`；
  L159/L164/L166 "Bundled opencode-cli" 错误文案 → myopenbuild-cli；头部 doc 同步。
- `features/updater/src/config.rs`：L41 `EXCLUDED_SIBLING_BINARIES` 首项
  `"opencode-cli"` → `"myopenbuild-cli"`（其余 opencode-pty/browser-engine/office-engine
  是 cargo 二进制名 KEEP，P2.2）；L295 mac extra_warm_binaries →
  `"Contents/Resources/myopenbuild-cli"`；L299 linux → `share/{pkg}/myopenbuild-cli`。
- `features/updater/src/config_os.rs` L276：`{pkg}/opencode-cli.version` → `{pkg}/myopenbuild-cli.version`。
- `scripts/fetch-cli.mjs` L2–4 注释："aligns with them in Phase 2" → 已闭合陈述。
- **dev 名 staging 排查**：grep `cli-dev` 于 desktop scripts/（dev-fast/dev.sh 等）——
  若有 stage `opencode-cli-dev` 的脚本同步改 `myopenbuild-cli-dev`；无则记录。
- `features/connect/src/run.rs` L665 `client_id=opencode-cli` **KEEP**（协议值，registry）。

### 验证与提交

- `cargo build -p opencode-desktop` exit 0；定向 grep：sidecar/updater 内 `opencode-cli`
  仅剩共存回落/协议 KEEP 点（逐条对照清单）；
  **端到端**：`bun scripts/fetch-cli.mjs --target windows-x64 --dest D:\tmp\p2-cli-stage --channel dev`
  （registry 404 预期——fork 未发布；用 `OPENCODE_RUNE_CLI_BIN` override 指向 Phase 1 构建的
  myopenbuild.exe 验证 stage 名）→ stage 目录出现 `myopenbuild-cli.exe` + `myopenbuild-cli.version`；
  把 stage 目录置于一个 debug 构建 exe 旁，`cargo run -p opencode-desktop -- --fixture`
  启动日志确认 bundled 解析命中 myopenbuild-cli（不再回落系统 opencode）。
- commit：`feat(desktop): close the bundled cli naming coupling`。
- 控制器记账：registry transient「fetch-cli destName ↔ GUI_EXE_NAMES」标记闭合。

---

## Task 4 — updater 身份常量（Phase 3 边界内）

**目标**：设计 L86；P2.4/P2.5/P2.6。**不动信任策略/feed 协议重写**。

**Steps:**
- [x] config.rs：DEFAULT_SERVICE_URL/TEAM_BUNDLE_ID/GUI_EXE_NAMES/HELPER_PREFIX/NIX tag/user_agent/app_slug/build_feed（加 brand 依赖；TrustPolicy 与 is_unified_service 不动）
- [x] config_os.rs：linux_package_name/wm_class/url_scheme/banner 前缀/X- 头写读双方/legacy_stage_slug
- [x] windows.rs POLICY_KEY + lib.rs 显示名 + desktop-thin HELPER_PREFIXES 锁步
- [x] 验证（构建 + 定向 grep 信任钉 KEEP 对照 + X- 头落点全查）与提交 + 控制器记账

### 落点（现值已预核）

- `features/updater/src/config.rs`：
  - L11 `DEFAULT_SERVICE_URL` = `opencode_brand::UPDATE_BASE_URL`（features/updater/Cargo.toml
    加 opencode-brand 依赖）；L1–2 doc 注释更新（dual-protocol 描述保留——Phase 3 才重写）。
  - L21–25 `TEAM_BUNDLE_ID`：stable → APP_ID、beta → APP_ID_BETA、default → APP_ID_DEV。
  - L27 `MAC_SIGNING_TEAM` **不动**（P2.5）；L28 LEGACY_ENV_PREFIX KEEP；
    L29 `HELPER_PREFIX` = brand HELPER_PREFIX。
  - L31–38 `GUI_EXE_NAMES` = P2.4 四项。
  - L98 NIX_MACOS_BUNDLE_ID_TAG → `cn.myopenbuild.desktop.nix`（mac nix 探测，Phase 4 用）。
  - L170–189 `is_unified_service` **不动**（myopenbuild.com/update 以 /update 结尾已触发
    unified；opencode.ai host 判断留 Phase 3 feed 重写处理）。
  - L262–265 user_agent → `format!("myopenbuild/{}/{version}/desktop", …)`。
  - L275 `cfg.app_slug` = `"myopenbuild"`（rune-feed-contract L16–17）。
  - L340–346 TrustPolicy 块 **不动**（P2.5）。
  - L350–359 `build_feed`：`AnomalyFeed::new(service, "myopenbuild", artifact, feed_channel)`；
    artifact 选择逻辑不动（unified → "desktop"）。
  - L361–363 doc 注释 "OpenCode's localized" → myopenbuild（显示无关，随改）。
- `features/updater/src/config_os.rs`：
  - L201–208 `linux_package_name()`：stable/dev/beta/local → brand LINUX_PACKAGE_NAME*。
  - L211–223 `linux_wm_class()`：`cn.myopenbuild.desktop[.dev|.local]`、beta `"myopenbuild-beta"`
    （env OPENCODE_RUNE_BUNDLE_ID override 优先逻辑保留）。
  - L226–237 `linux_url_scheme()`：SCHEME/SCHEME_BETA/SCHEME_LOCAL。
  - L248–249 stage/version-banner 前缀 → `"myopenbuild"`（banner 用 brand VERSION_BANNER_PREFIX）。
  - L250 `X-OpenCode-Managed=true` → `X-MyOpenBuild-Managed=true`；
    L274 `X-OpenCode-Prefix` → `X-MyOpenBuild-Prefix`（P2.6，写读双方 grep 确认都在 fork 内：
    `grep -rn "X-OpenCode-Managed\|X-OpenCode-Prefix" packages/desktop` 全部落点同改）。
  - L251 OPENCODE_STAGE_WARM KEEP；L254–255 sentinel opencode.sqlite/opencode.db KEEP；
    L256–263 forbidden_data_dirs 已在 Task 2 处理。
  - L337 `legacy_stage_slug: "OpenCode-Rune"` → `"MyOpenBuild"`（fork 无 legacy，值仅用于
    旧 staging 目录探测；改名无害，注释说明）。
- `features/updater/src/windows.rs`：L13 POLICY_KEY → `r"SOFTWARE\Policies\myopenbuild"`（P2.6）；
  L7 EXPECTED_PUBLISHER **不动**（P2.5）；L60 注释 OpenCodeUpdateStore → 随 Task 8 显示扫。
- `features/updater/src/lib.rs` L117–119 显示名 → brand PRODUCT_NAME*（"myopenbuild"/
  "myopenbuild Beta"/"myopenbuild Dev"）。
- `apps/desktop-thin/src/main.rs` L55 `HELPER_PREFIXES` →
  `["myopenbuild-update-helper-", "rune-update-helper-"]`（与 HELPER_PREFIX 锁步）。

### 验证与提交

- `cargo build -p opencode-desktop` + `-p opencode-desktop-thin` exit 0；
  定向 grep：features/updater 内 `ai.opencode.desktop`/`anomaly.opencode-rune`/`opencode.ai`
  仅剩 P2.5 信任钉与 is_unified_service（逐条对照）；`X-OpenCode-` 在 desktop 内仅剩
  KEEP 协议头（kit client/mcp-apps，Task 8 豁免）。
- commit：`feat(desktop): rebrand updater identity constants`。
- 控制器记账：registry Phase 3 pending 明确信任钉/feed 重写留待。

---

## Task 5 — 打包管线 + 二进制改名 + 版本横幅

**目标**：设计 L95；P2.2/P2.6。staged 名/产物名/横幅四处锁步。

**Steps:**
- [x] boot.rs L59 + lib.rs L575 版本横幅（brand VERSION_BANNER_PREFIX）
- [x] package.ps1 stem/staging exe/dll/one-file 名 + --version 门 + fetch-cli 消息 + 注释
- [x] desktop-thin LIBRARY + thin/library/desktop build.rs embed 名 + installer build.rs setup 图标资源名
- [x] set-crate-version.sh/strobe.json/perf variant+pre-release/build-installers.yml/release+build-app+package-linux+smoke+validate+bundle+dev+pgo 脚本/clippy/dev-fast/web.ps1（cargo 名 KEEP vs staged/产物名改，逐个分类）
- [x] 验证（构建 + --version 横幅 + release-thin 打包冒烟，PGO 环境失败则 dev profile 兜底）与提交（2 commits）

### 落点（现值已预核）

- `apps/desktop/src/workspace/lifecycle/launch/boot.rs` L59：
  `format!("opencode-rune {} ({})", …)` → `format!("{} {} ({})", opencode_brand::VERSION_BANNER_PREFIX, …)`
  （即 "myopenbuild <v> (<channel>)"）；L52 doc 同步。
- `apps/desktop/src/lib.rs` L575：同款横幅字符串同步。
- `apps/installer/scripts/package.ps1`：
  - L79 `$stem = "myopenbuild-$version-windows-$Arch"`；
  - L183 staged exe 名 `myopenbuild-desktop.exe`；L185–186 thin/dll copy 目标名同步
    （源 cargo 输出名 opencode-desktop-thin.exe/opencode_desktop_app.dll **不变**）；
    L188 one-file copy 目标名同步；
  - L238 门：`if ($reported -ne "myopenbuild $version ($channel)") { throw "myopenbuild-desktop --version reported '$reported', expected 'myopenbuild $version ($channel)'" }`；
  - L254 staged dll 名同步；L3–6/L26–28/L35–38/L117–118/L130–140 注释中 staged 名/默认身份更新
    （OPENCODE_RUNE_* env 名 KEEP；默认 WINDOW_TITLE/BUNDLE_ID/URL_SCHEME 注释值改 fork 值）；
  - L241/L243 fetch-cli 消息 "bundled opencode-cli" → myopenbuild-cli。
- `apps/desktop-thin/src/main.rs` L52 `LIBRARY = "myopenbuild-desktop.dll"`（P2.2）。
- `apps/desktop-thin/build.rs` L37 与 `apps/desktop-library/build.rs` L25：
  `embed_library(&icon, "opencode-desktop.dll", …)` → `"myopenbuild-desktop.dll"`；
  `apps/desktop/build.rs` L119 附近 one-file exe 资源名若引用 staged 名同步（cargo 输出名不动）。
- `apps/installer/build.rs` L38–40：setup 图标资源名 `opencode-setup.exe`/`opencode-dev-setup.exe`
  → `myopenbuild-setup.exe`/`myopenbuild-dev-setup.exe`。
- `apps/desktop/scripts/set-crate-version.sh` L30：echo "Building myopenbuild Desktop as $version."
  （Cargo.lock/package 名 opencode-desktop KEEP）。
- `strobe.json` L12–14 / `perf/helpers/variant.ts` L34/L236–237 / `perf/pre-release.ts`
  L28/L929–936/L981–985：**逐个区分** cargo 输出名（KEEP）vs staged/产物名（改）；
  产物 stem 引用改 `myopenbuild-…`；注释 L6 同步。
  **T4 review 追加锁步项**：`perf/helpers/run-update-restart.ts` L229 receipt `app:"OpenCode Dev"`
  → brand 显示名、L238 模拟 helper 名 `opencode-update-helper-{pid}.exe` → `myopenbuild-update-helper-`
  前缀；`perf/helpers/variant.ts` L255 helper 前缀过滤同步（与 HELPER_PREFIXES 锁步）。
- `.github/workflows/build-installers.yml`（fork-added Phase 0 工作流，可编辑）：
  L146–160 Linux 产物名 `opencode-desktop-linux-*` → `myopenbuild-desktop-linux-*`；
  其余 workflow 引用 staged 名处同步（上游 `.github/workflows/*` 惰性树**不动**，registry L245–248）。
- `apps/desktop/scripts/release.ps1`/`build-app.sh`/`package-linux.sh`/`smoke-app.sh`/
  `validate-app.sh`/`bundle.sh`/`dev.sh`/`pgo-train-macos.sh`：staged/产物/bundle 名引用改 fork
  （mac .app 名 `OpenCode.app`→`myopenbuild.app`、`OpenCode Dev.app`→`myopenbuild Dev.app` 等；
  Info.plist identity 用 Brand 值；**cargo 包名引用不动**）。Linux 脚本 16 处 OpenCode 逐个分类。
- `scripts/clippy.sh` L146–147、`scripts/dev-fast.*`、`scripts/web.ps1` 注释/产物名引用同步。

### 验证与提交

- `cargo build -p opencode-desktop -p opencode-desktop-thin -p opencode-rune-setup` exit 0；
  `cargo run -p opencode-desktop -- --version` 输出 `myopenbuild 0.0.1 (local)`（dev 构建版本以
  Cargo.toml 现值为准——记录实际输出）；
  **打包冒烟**（release-thin 全量构建较慢，background）：
  ```pwsh
  $env:OPENCODE_RUNE_VERSION="2.6.5-my.0"; $env:OPENCODE_RUNE_BUILD_CHANNEL="dev"
  $env:OPENCODE_RUNE_BUNDLE_CLI="0"   # fork CLI 未发布，跳过 fetch（Task 13 出口用 override 全量）
  pwsh apps/installer/scripts/package.ps1 -Out D:\tmp\p2-t5-pkg -Profile release-thin -NoPgo
  ```
  预期：stage 含 myopenbuild-desktop.exe/dll；`--version` 门过；产物
  `myopenbuild-2.6.5-my.0-windows-x64.{zip,tar.zst}` + `-setup.exe`。
  （若 release-thin 构建因 PGO/profile 环境问题失败，按环境教训登记并改用 `-Profile dev` 冒烟
  staging 名，release-thin 全量留 Task 13。）
- commits：`feat(desktop): rename packaged binaries and version banner`、
  `chore(desktop): align packaging scripts and ci artifact names`。

---

## Task 6 — Popular 提供商首位（②的桌面移植）

**目标**：设计 L91；先例 = cli-rs `crates/tui/src/dialogs/model.rs` L75–87（prepend，保留上游 id）。

**Steps:**
- [x] opencode-pickers/host/models.rs POPULAR 11 项（prepend myopenbuild）+ 注释
- [x] features/connect/view.rs POPULAR 11 项 + 注释（opencode-go 隐藏逻辑不动）
- [x] 验证（构建 + fixture 目视首位/排序不崩）与提交

### 落点（现值已预核）

- `crates/opencode-pickers/src/host/models.rs` L189：
  `const POPULAR: [&str; 11] = ["myopenbuild", "opencode-go", "opencode", "google-ai-plan",
  "openai", "anthropic", "claude-agent", "github-copilot", "google", "openrouter", "vercel"];`
  L187–188 注释追加 fork 首位说明（保留上游 order.ts 引用）。
- `features/connect/src/view.rs` L30：同款 11 项数组；L25–29 注释同步。
  L49 tagline/L85 opencode-go 隐藏逻辑**不动**（上游提供商行为）。
- `features/connect/src/unpaid.rs` FEATURED **不动**（P2.7 上游显示名 KEEP）。

### 验证与提交

- `cargo build -p opencode-desktop` exit 0；`cargo run -p opencode-desktop -- --fixture`
  打开模型选择器/connect 对话框目视 myopenbuild 首位（fixture 提供商集含 myopenbuild 时；
  不含则验证排序逻辑不崩 + 记录）。
- commit：`feat(desktop): pin myopenbuild first in popular providers`。

---

## Task 7 — i18n 64-locale 扫荡（四层）

**目标**：设计 L88；P2.8。JSON 值与 Rust 回落字面量锁步（Rust 侧 Task 8）。

**Steps:**
- [x] TDD：desktop.test.ts 先写跑红 → desktop.ts 扫荡脚本实现跑绿（替换/豁免/注释跳过/JSON key 不动）
- [x] locales 四层 --write 扫荡 + dry-run 清单逐条人工复核（站点链接 vs 上游服务 URL）
- [x] sync.ts 头部 fork 所有权声明（禁上游 re-sync）
- [x] 验证（tables-check + opencode-i18n 构建 + locales 组泄漏归零）与提交 + 控制器记账

### 机制

- 新增可复跑扫荡脚本 `script/brand/desktop.ts`（workspace 外，registry 上游跟踪政策：
  合并后重推导用）：对目标文件提取显示字面量（.rs 用 rustLiteralBodies；JSON 用字符串值；
  .js 用 literalBodies），应用与 shared.ts 相同的 REPLACEMENTS（LEAK_PATTERN → "myopenbuild"），
  跳过 RUST_FILE_ALLOWANCES 命中项；`--write` 落盘，默认 dry-run 打印变更计数。
  **TDD**：desktop.test.ts 覆盖「替换/豁免/注释跳过/JSON key 不动」用例，先红后绿。
- 范围（本任务）：`crates/opencode-i18n/locales/{fill,official,intl,rune}/*.json`（255 文件；
  intl 0 命中自然跳过）。**key 名不动**（功能标识，registry L243–244）；值内
  "OpenCode Go/Zen/Console/Free/Browser Proxy" 保留（LEAK_PATTERN 已排除）；
  值内 opencode.ai URL → 显示链接改 myopenbuild.com（**仅显示文案中的站点链接**；
  若值引用上游服务 URL 如 console 登录则 KEEP——逐条人工复核 dry-run 清单）。
- `rune.egg.*` key 本任务**保留**（Task 10 egg 移除时统一删，避免 tables-check 中间态红）。
- `sync.ts` L1–10 头部注释改为 fork 所有权声明：official/intl 层已 fork 化扫荡，
  禁止从上游 checkout re-sync（会覆盖品牌）；如需上游新 locale，合并后重跑 desktop.ts。
- `crates/opencode-i18n/build.rs`/`src/lib.rs` 层序注释不动（机制不变）。

### 验证与提交

- `bun script/brand/desktop.ts --write`（locales 范围）后：
  `bun scripts/guardrails/tables-check.mjs`（cwd=packages/desktop）rune 覆盖/未知 key 检查绿；
  `cargo build -p opencode-i18n` exit 0（build.rs 编译全层目录）；
  brand check locales 组泄漏归零（`bun script/brand/check.ts` 定向 glob）。
- commit：`feat(desktop): sweep i18n catalogs across 64 locales`。
- 控制器记账：registry official 层 fork 化决策 + sync 禁令。

---

## Task 8 — Rust 显示字面量扫荡（与 i18n 回落锁步）

**目标**：设计 L88；预研 C10 清单（199 行引号字面量）减去 KEEP/已改/豁免。

**P2.17 裁定（T7 review 提请，T8 派发前生效）——P2.7 适用于 Rust 显示字面量**：
指称**上游提供商/集成/计划**（id opencode/opencode-go、OpenCode Console/Go/Plus/Teams/Free/Zen、
opencode.ai 服务）的显示串 KEEP 上游名，走 RUST_FILE_ALLOWANCES 精确豁免；指称 **fork 自身产品/应用**
（窗口标题、关于本应用的 toast/updater 对话框/错误文案）的显示串 SWEEP 为 myopenbuild。
逐条 dry-run 复核必须按指称对象分类并给上下文证据。具体修正：
- dialogs/connect/scenes.rs "Sign in with OpenCode" = 上游 opencode 提供商登录场景 → **KEEP**（原清单"→ myopenbuild"作废）；
- go_limit/scenes.rs + free_limit.rs 裸 OpenCode 按指称分类（上游计划引用 KEEP，fork 自身引用 SWEEP）；
- **T7 恢复锁步**：features/restore seed toast 回落串含 "OpenCode Desktop" 的与 rune.storage.seed* 恢复值
  锁步 **KEEP**（豁免）；unpaid.rs FEATURED "OpenCode" 豁免保留（注明：t! 双分支覆盖，回落实际永不渲染）。

**Steps:**
- [x] desktop.ts --write（.rs 范围）+ 逐文件人工复核 dry-run 清单（SWEEP/KEEP/豁免三组）
- [x] 锁步校验：t!/msg 回落 ↔ rune/en.json 同值（抽查 20 + 全量 diff 复核）
- [x] plugin-spec codegen 标题 + cargo run -p opencode-plugin-spec 再生成 contract/docs/samples（入库不手改）
- [x] assets theme/themes/fixture 显示名 + app.manifest/setup.manifest + adapter.rs frame key
- [x] 验证（构建 + plugin-spec --check + tables-check + .rs 组泄漏仅剩豁免 + fixture 目视）与提交（2 commits）+ 控制器记账

### 机制与范围

- `bun script/brand/desktop.ts --write`（.rs 范围）+ **逐文件人工复核 dry-run 清单**：
  - SWEEP 组（预研 C10 已分类）：updater lib.rs 显示名（Task 4 已改）、boot.rs 窗口标题回落、
    updater_progress.rs 12 处 toast/dialog、surfaces/updater.rs、dialogs/settings/updater_fallback.rs、
    send_reason.rs/boot_notice.rs、plain_error.rs/wire_error.rs、storage IN_USE、
    persistent_pty.rs、browser-pane/find.rs、office/installer.rs 显示文案、
    workspace-tools/rune_mcp、mcp-apps/bridge.rs、installer main.rs L46、
    win-install location.rs 错误文案（Task 2 残留）、sidecar version_notice.rs、
    connect_screen/view.rs a11y label、app_control.rs MCP 工具描述、
    session/timeline/genui/skill.rs、plugin-runtime/capabilities.rs、
    themes.rs L210 + themes/web.rs DEFAULT_OC2_JSON `"name":"OpenCode"`（id oc-2 KEEP）、
    settings/appearance.rs L280、stories/shell/appearance.rs、
    settings/models.rs "OpenCode Free"（LEAK_PATTERN 已排除，自然保留）、
    go_limit/scenes.rs + free_limit.rs（OpenCode Go/Free 排除；裸 OpenCode 按 P2.17 指称分类）、
    dialogs/connect/scenes.rs "Sign in with OpenCode" **KEEP**（P2.17：上游提供商登录场景）、
    story fixtures（model_picker/preset_story/settings stories/composer/session-view fixture）、
    settings_window.rs " · OpenCode" 标题、perf/panel.rs "OpenCode Performance"、
    keep_awake.rs OS 电源理由、dictation SOURCE（P2.6）、aux_windows/host.rs、
    desktop-thin main.rs L290 窗口类/标题、plugin-spec codegen 标题（ts.rs/schema.rs/docs.rs）。
  - KEEP/豁免组（P2.7/P2.14 + registry）：unpaid FEATURED、go_refusal Plus/Teams、
    net-trust UA、github_pr UA、browser-pane cookies/icons/electron 导入名、
    browser-engine keychain/cef 名、engine bundle 名、X-OpenCode-* 协议头、
    cli.rs 官方回落、adapter.rs frame key（P2.6 已改 MyOpenBuildMain）、
    **全部注释**（parity 引用；脚本天然跳过）。
  - `service.rs` L635/706/708 日志行：含 OpenCode 显示名则扫（日志用户可见 via Export logs）。
- **锁步校验**：对每个 `t!("key")`/`msg(key,"fallback")` 改动，grep 对应 rune/en.json 值
  确认 Task 7 已同值替换（desktop.ts 同规则保证；抽查 20 处 + 全量 diff 复核）。
- plugin-spec codegen 标题改后：`cargo run -p opencode-plugin-spec`（再生成 contract.json +
  docs/api.md + docs/writing-a-plugin.md + samples）——**生成物入库，不手改**；
  `bun scripts/guardrails/tables-check.mjs` contract 校验绿。
- `apps/desktop/assets/{theme.json,themes.json}` 主题显示名、`fixture.json` 显示串：同步扫。
- `apps/desktop/assets/windows/app.manifest` L7 `Anomaly.OpenCodeRune` → `MyOpenBuild.Desktop`；
  `apps/installer/setup.manifest` L6 → `MyOpenBuild.Desktop.Setup`（P2.6）。
- `apps/desktop/src/workspace/windows/adapter.rs` L445 frame key → `"MyOpenBuildMain"`（P2.6）。

### 验证与提交

- `cargo build -p opencode-desktop` exit 0；`cargo run -p opencode-plugin-spec -- --check` exit 0；
  tables-check 绿；brand check .rs 组泄漏仅剩豁免表命中（定向 glob 跑，逐条对照）；
  `cargo run -p opencode-desktop -- --fixture` 目视新会话页/设置/更新 toast 文案为 myopenbuild。
- commits：`feat(desktop): sweep rust display literals to myopenbuild`、
  `chore(desktop): regenerate plugin contract artifacts`。
- 控制器记账：豁免表收敛记录（每条理由）。

---

## Task 9 — plugins JS/locales + 生成缓存 + apps/web + 元数据/docs

**目标**：设计 L93 + registry L469–472；预研 E18 清单。

**Steps:**
- [x] plugins JS 显示串扫荡 + whatsnew CHANGELOG_URL + 内部标识 KEEP 对照
- [x] plugin locales 四插件（ssh/wsl/updater/context）值扫荡（key 不动）
- [x] psbc 预烘焙缓存清空为空表（先读 dormant.rs parse_records 确认格式）+ mod.rs 注释
- [x] apps/web index.html/manifest/Cargo.toml + 39 crate description 元数据 + docs/README + scripts 注释残留
- [x] 验证（tables-check + 构建 + plugins/web/locales 组泄漏归零 + fixture 目视）与提交（2 commits）+ 控制器记账

### 落点

- **plugins 显示串**（desktop.ts --write + 人工复核）：
  browser/{init.js,mcp.js,settings.js,extensions_review.js}（"OpenCode (Rune)" 工具描述、
  "isn't available … in OpenCode" 错误文案；`linksInOpenCode` pref 名**功能 KEEP**）；
  review/init.js L155、file/init.js L86、terminal/init.js L153 工具描述；
  usage/{init.js,view.js,plugin.toml}（"OpenCode Go" allowance 显示——LEAK_PATTERN 排除，保留）；
  updater/{plugin.toml L6/L35/L41,init.js}；updater/whatsnew.js L12 `CHANGELOG_URL` →
  `https://myopenbuild.com/changelog.json`（Brand.changelogURL 值；站点资产 Phase 4/5 依赖登记）；
  ssh/{app.js L4 注释,plugin.toml L6}（L309 basicAuth user "opencode" **协议 KEEP**；
  command.js 已 fork 不动）；wsl/{app.js,machine.js,model.js,row.js,plugin.toml} 注释/描述；
  context/{tab.js,palette.js,indicator.js} 注释（"OpenCode v2 / Anomaly design language"
  历史引用——**保留**，parity 注释）；opencode.d.ts 9 处 API doc 显示名；
  plugin.schema.json L3 title。
  **内部标识 KEEP**（registry L243–244）：install-opencode action、opencodeChecks、i18n key 名。
- **plugin locales**（tables-check 3b 守 key/placeholder）：ssh/wsl/updater/context 四插件
  locales/{,fill/}*.json 值扫荡（desktop.ts JSON 模式；key 不动；
  `onboarding.installOpencode`/`error.opencodeNotInstalled` 等 key 保留、值替换）。
- **psbc 预烘焙缓存**（P2.12）：`apps/desktop/assets/web-plugin-records-en.json` 清空为空表
  （先读 `opencode-plugin-runtime/src/dormant.rs` parse_records 确认空表格式——`[]` 或 `{}`），
  文件头无法加注释（JSON）→ 在 psbc_web/mod.rs L38–40 注释追加 fork 清空说明 + residual 引用。
- **apps/web**：index.html L30 apple-mobile-web-app-title / L32 `<title>` → myopenbuild；
  pwa/manifest.webmanifest L3–4 name/short_name → myopenbuild；Cargo.toml L4 description。
  boot.js storage keys `opencode-rune.*`/`opencode.global.dat:rune.settings` **KEEP**（功能）；
  sw.js `x-opencode-build-mismatch` header **KEEP**（协议，小写不泄漏）。
- **Cargo.toml description 元数据**：39 features + crates + apps 的 package description
  显示名扫荡（desktop.ts 无法处理 TOML——用定向脚本或逐文件 sed 式替换，
  仅 description 字段；package name 不动）。
- **docs 元数据**：desktop README.md L38–41 下载 URL → myopenbuild.com（站点资产依赖登记）；
  docs/{releasing.md,trying-opencode-rune.md}、AGENTS.md/ARCHITECTURE.md/SECURITY.md/
  THIRD_PARTY_NOTICES.md、skills/rune-ui/SKILL.md、crate READMEs：**用户可见显示名扫荡，
  历史 parity 引用/上游贡献指引保留**；trying-opencode-rune.md 文件名不改（引用链稳定）。
  `crates/opencode-i18n/sync.ts` 已在 Task 7 处理。
- **scripts 注释残留**：new-feature.*/new-plugin.* 模板显示名、web.ps1 注释（Task 5 残留）。

### 验证与提交

- `bun scripts/guardrails/tables-check.mjs` 绿（plugin locales 3b + contract）；
  `cargo build -p opencode-desktop` exit 0；
  brand check plugins/web/locales 组泄漏归零（定向 glob）；
  `cargo run -p opencode-desktop -- --fixture` 目视插件面板文案。
- commits：`feat(desktop): sweep plugin display surfaces and locales`、
  `feat(desktop): rebrand web entry and metadata`。
- 控制器记账：psbc 清空 residual + whatsnew/README 站点资产依赖（Phase 4/5）。

---

## Task 10 — 字标/splash 换 fork 网格 + egg 移除（my.2）

**目标**：设计 L89–90；P2.9。**控制器已设计 330×42 网格**（11 字形 × 30 字距，笔画 6，
x-height y6–36，ascender y0，descender y42，counter 下半 weak）。

**Steps:**
- [x] 10a wordmark.rs 静态字标（48 RECTS + 0.16 alpha）+ draft.rs 收敛（egg_live/composer_stamp/cfg 分叉）+ composer.rs 短路 + splash 11 paths/330 宽
- [x] 10b egg crate 移除 + 全接线清理（kernel/surfaces/exports/switcher/compositor/adapter/cert/cadence/skip_flags/order/focus/prefs + 注释残留）
- [x] i18n rune.egg.* key 删除 + cursor-allow + pgo order + showcase-egg.png + grep 兜底
- [x] 验证（构建 + wasm web.ps1 -Check + tables-check + fixture 字标/splash 目视截图）与提交（2 commits）+ 控制器记账

### 10a. 静态字标模块（egg 移除的承接面）

- `apps/desktop/src/surfaces/egg.rs` 重写为 `surfaces/wordmark.rs`（或保留文件名改内容——
  **决定：新文件 wordmark.rs，删 egg.rs**）：把现 wasm `web::view` 模块（L97–154）泛化为
  全平台静态字标（无 cfg 分叉）：
  - `pub fn wordmark(s: &App, p: &Pal, width: f32, top: Option<f32>, dark: bool) -> El`
    签名不变（draft.rs L203 调用方）；几何：`bh = span * 42.0 / 330.0`、
    `pitch = (bw / 110.0).round().max(3.0)`、`sx/sy` 居中取整、`k = pitch / 3.0`；
    letter_colors 沿用现 wasm 实现（theme-0 灰阶 + 其他主题 p.standard.icon）。
  - `logo_at(k, stem, weak)` 用新 **RECTS 48 条**（x,y,w,h,counter；全局坐标）：
    ```rust
    const RECTS: [(f32, f32, f32, f32, bool); 48] = [
        // m (0)
        (0., 6., 24., 6., false), (0., 12., 6., 24., false), (9., 12., 6., 24., false),
        (18., 12., 6., 24., false), (6., 18., 3., 18., true), (15., 18., 3., 18., true),
        // y (30)
        (30., 6., 6., 24., false), (48., 6., 6., 36., false), (36., 24., 12., 6., false),
        (36., 36., 12., 6., false), (36., 18., 12., 6., true),
        // o (60)
        (60., 6., 24., 6., false), (60., 12., 6., 24., false), (78., 12., 6., 24., false),
        (66., 30., 12., 6., false), (66., 18., 12., 12., true),
        // p (90)
        (90., 6., 24., 6., false), (90., 12., 6., 30., false), (108., 12., 6., 24., false),
        (96., 30., 12., 6., false), (96., 18., 12., 12., true),
        // e (120)
        (120., 6., 24., 6., false), (120., 12., 6., 24., false), (138., 12., 6., 12., false),
        (126., 18., 12., 6., false), (126., 30., 18., 6., false), (126., 24., 18., 6., true),
        // n (150)
        (150., 6., 18., 6., false), (150., 12., 6., 24., false), (168., 12., 6., 24., false),
        (156., 18., 12., 18., true),
        // b (180)
        (180., 0., 6., 36., false), (186., 6., 18., 6., false), (198., 12., 6., 24., false),
        (186., 30., 12., 6., false), (186., 18., 12., 12., true),
        // u (210)
        (210., 6., 6., 30., false), (228., 6., 6., 30., false), (216., 30., 12., 6., false),
        (216., 18., 12., 12., true),
        // i (240)
        (249., 0., 6., 6., false), (249., 12., 6., 24., false),
        // l (270)
        (279., 0., 6., 36., false),
        // d (300)
        (300., 6., 18., 6., false), (318., 0., 6., 36., false), (300., 12., 6., 24., false),
        (306., 30., 12., 6., false), (306., 18., 12., 12., true),
    ];
    ```
    logo 容器 `el().size(110.0 * 3.0 * k, 14.0 * 3.0 * k).dir(Ltr)`。
  - **draft.rs 收敛（预核已证实 no-op 语义）**：egg 未 live 时 `composer_wrap`/`composer_part`
    原样返回、`front`/`under`/`over` 返回空（features/egg/src/view.rs L196/L210/L218/L227/L271），
    故 native 路径收敛到现 wasm 分支形状：
    - 删 `egg_live` 函数（L3–15）；`composer_stamp` L22 `!missing && !egg_live(s)` → `!missing`；
      L45 tuple 中 `s.kernel.slots.version(&crate::egg::EGG)` 项删除；L29–30 注释同步。
    - `draft_page`：L134 `let egg = egg_live(s)` 删；L136 `retained = !missing`；
      L147 `else if !egg && let Some(slot)` → `else if let Some(slot)`；
      L170–193 的 cfg 分叉**整体删除**，保留单一
      `col().key("draft-composer").w_full().mt(32.0).gap(4.0).child(primary).child(location)`
      （即现 wasm 分支）；L224–225 under、L234–235 over 的 cfg 块删除；
      L95–97/L128–131 注释更新（egg 引用改 fork wordmark 描述，`#3720`/view.tsx parity 引用保留）。
    - L203 wordmark 调用改 `crate::surfaces::wordmark::wordmark(s, p, width, above_h.map(|a| 48.0 + a), p.dark)`。
  - **composer.rs**（shell/view）L110/L677：`!super::draft::egg_live(s) &&` 项删除
    （chrome-stamp 短路条件其余不动）。
  - **静态字标 alpha 因子**：wasm 实现 L119 的 `stem.alpha(stem.a * 0.16)` / weak 同乘——
    native `wordmark_parts` L40 同款（预核证实），泛化时**保留 0.16 因子**（淡色底纹字标观感）。
- **splash**（`shell/view/splash.rs`）：
  - L39 `WORDMARK_VIEW_W = 330.0`（H 42 不变）；
  - L45–54 `WORDMARK_PATHS: [&str; 11]`（与 RECTS 并集边界逐顶点一致）：
    ```rust
    const WORDMARK_PATHS: [&str; 11] = [
        "M0 6H24V36H18V12H15V36H9V12H6V36H0Z",
        "M30 6H36V24H48V6H54V42H36V36H48V30H30Z",
        "M78 12H66V30H78V12ZM84 36H60V6H84V36Z",
        "M96 30H108V12H96V30ZM114 36H96V42H90V6H114V36Z",
        "M144 24H126V30H144V36H120V6H144V24ZM126 18H138V12H126V18Z",
        "M168 12H156V36H150V6H168V12ZM174 36H168V12H174V36Z",
        "M198 12H186V30H198V12ZM186 0H180V36H204V6H186V0Z",
        "M216 6H210V36H234V6H228V30H216V6Z",
        "M255 0H249V6H255V0ZM255 12H249V36H255V12Z",
        "M285 0H279V36H285V0Z",
        "M318 12H306V30H318V12ZM324 36H300V6H318V0H324V36Z",
    ];
    ```
  - `wordmark_paths() -> &'static [Path; 11]`、DrawPhase 注释 "8 paths" → 11、
    L8/L42–44 注释更新（fork 网格说明；上游 wordmark.tsx 引用保留为历史出处 +
    「fork 11-glyph 330×42 网格，pitch 约定同源」）；状态机/时序**不动**。
  - splash 渲染处宽高比引用（grep WORDMARK_VIEW_W 使用点）同步 330:42。

### 10b. egg crate 移除（预核接线全集）

- 删 `features/egg/` 整目录；workspace Cargo.toml L17 `"features/egg",` 删；
  `apps/desktop/Cargo.toml` L131 依赖删；**Cargo.lock 随 cargo build 更新入库**。
- `kernel.rs` L229 with_feature 删；L447–450 `appearance_poll.after("egg.poll")` 排序约束删
  （注释同步）。
- `surfaces/mod.rs` egg 模块声明 → wordmark；`exports.rs` L71 egg 导出删。
- `workspace/search/switcher.rs` L131 `slot_ver(app, &crate::egg::EGG)` 删。
- **`shell/chrome/compositor.rs`（预核补漏）**：L35 `egg: crate::egg::gpu::EggGpu` 字段、
  L37 `had_egg: bool`、L133 `use crate::egg::EggHost`、L162 `crate::egg::gpu::is_mark(site.mark)`
  分支及全部 egg GPU 集成删除（读全文核全引用）；**office compositor 集成保留**；L2 注释同步。
- `shell/tick_cadence/adapter.rs` L173/L175 两分支 `egg:` 字段删（结构体定义同步）；
  `adapter/cert.rs` L293/L295 egg_cap 删 + L313 `(u32::from(egg_cap) << 10)` 项删——
  **其余 cap 位位置不动**（bit 10 留空洞，不重编号；grep cert 位的解码/断言侧确认无布局校验）。
- **`features/tick-cadence/src/cadence.rs`（预核补漏）**：L16 SKIP_EGG_IDLE import、
  L73 `pub egg: Gate`、L90 `pub egg: bool`、L107 mask 项、L131 advance_gate 行删；
  `skip_flags.rs` L21 `SKIP_EGG_IDLE = 1 << 12` 常量 + L184 `"egg.poll"` 分支删
  （**其余 bit 位位置不动**；grep 全部使用点）。
- `shell/commands/order.rs` L102 `EGG_PLAY = 520` 删（order 表同步，tables-check 守）。
- `shell/panels/focus.rs` L138 注释更新（egg.poll 不存在）。
- `features/settings/src/prefs.rs` L259 interface sounds 注释更新（设置项保留——
  grep 其他消费者；无消费者则设置项仍保留，注释说明历史）。
- **注释残留（预核补漏）**：`shell/view/splash.rs` L43（`features/egg/src/view.rs::logo_at`
  78×14 引用 → fork 110×14 网格说明，历史出处保留）、L399（`Geo::stage` 引用）、
  L528（`egg::view::wordmark` 引用）；`lib.rs` L434 Easter egg 注释。
- i18n：`rune.egg.*` 全部 key 从 rune/en.json + 64 locale 删除（desktop.ts 不删 key——
  本步手工/脚本删 key，tables-check 覆盖校验）。
- `scripts/cursor-allow.txt` L49 features/egg 行删。
- `apps/desktop/pgo/startup-order{,-linux}.txt`：含 `opencode_feature_egg`/`surfaces3egg`
  的行机械删除（order file 缺符号无害；release 训练时再生成）。
- `docs/assets/showcase-egg.png` 删 + 引用 grep。
- stories：无 egg story（预核确认）；grep 兜底（`grep -rni egg apps/ crates/ features/ scripts/`
  最终仅剩历史 parity 注释与 KEEP 点）。

### 验证与提交

- `cargo build -p opencode-desktop` exit 0；**wasm 验证**：
  `rustup target add wasm32-unknown-unknown`（若缺；网络阻断则登记环境性，
  wasm cfg 路径以代码审查 + Task 13 CI 兜底）→ `pwsh scripts/web.ps1 -Check`；
  tables-check 绿（order/rune 覆盖）；`cargo run -p opencode-desktop -- --fixture`
  目视新会话页静态字标 "myopenbuild" + 首启 splash 描边动画（`--fixture` 首启路径或
  story 触发；记录截图到 D:\tmp\p2-t10-*.png）；guardrails motion-check 在 Task 13 全量。
- commits：`feat(desktop): render the myopenbuild wordmark and splash grid`（10a）、
  `refactor(desktop): remove the egg feature per my.2`（10b）。
- 控制器记账：my.2 闭合；字标网格设计存档（本任务文本即权威）。

---

## Task 11 — 图标：main master 恢复 + icons.ts Rune 面再生成

**目标**：设计 L92；P2.10。

**Steps:**
- [x] 恢复 master（origin/main icons/app-icon.png + README + 通道参考集判定）
- [x] icons.ts Rune 面扩展（tauri ico/icns/Square* + sharp png/linux/art-512/web pwa；--channel 真正选择通道；icon.icon 跳过登记）
- [x] 验证（icons.ts prod+dev 生成 + 尺寸表抽查 + 构建嵌入 + fixture 窗口图标目视）与提交 + 控制器记账

### 步骤

1. **恢复 master**：`git show origin/main:packages/desktop/icons/app-icon.png >
   packages/desktop/icons/app-icon.png`（新目录 icons/ 仅存 master + README；
   main 的 Tauri 通道树不整体恢复——Rune 布局不同）。
   `git ls-tree -r origin/main packages/desktop/icons/{dev,prod}` 检查通道差异：
   dev/beta 树相同（预核）；若 prod 含独立 master 变体则一并恢复参考。
   恢复 main icons/README.md 为历史参考（标注 Tauri 时代流程已退役）。
2. **icons.ts 扩展**（`script/brand/icons.ts`）：desktop 段（--channel 选择通道面）：
   - tauri 临时项目输出（已有 bunx @tauri-apps/cli icon）复用：icon.ico/icon.icns/
     32x32.png/128x128.png/128x128@2x.png/Square*Logo.png/StoreLogo.png。
   - sharp 生成：icon.png（1024）、linux 16/24/32/48/64/128/256、art-512（master 512 直缩）、
     32/64/128@2x（若 tauri 未覆盖）。
   - 输出面（对照现分支布局预核）：
     `apps/desktop/assets/icon-prod/{icon.png,icon.ico,icon.icns,linux/*,art-512.png,…}`、
     `icon-dev/` 同构、`assets/icon/`（local 通道）同构、
     `apps/desktop/assets/stray-icon.icns`、`apps/installer` 图标（build.rs 引用的 ico）、
     `apps/web/pwa/icons/{icon-192,icon-512,maskable-192,maskable-512,favicon-32,favicon-96,
     apple-touch-icon}.png`（maskable 用 master 加安全边距——现 maskable 若有独立底版则沿用其
     生成规则，读现文件尺寸/alpha 判定）。
   - **dev 通道配方**：main dev/beta 图标集相同 → dev 面与 prod 同源 master（若 main prod
     树显示 dev 用了不同底版则恢复该 master；否则 dev=prod 源，登记决策）。
   - `icon-prod/icon.icon/`（Liquid Glass composer bundle）**跳过**——Phase 4 mac 登记；
     icon.json 2 处 OpenCode 显示名若跳过则留 residual。
   - 更新 icons.ts L11–15 延后注释为已实现说明；--channel 真正选择通道。
3. **通知图标**：package.ps1 L245 引用 art-512.png（已再生成，自动）。
4. web 面（favicon/social-share）现有逻辑不动（Phase 1 已品牌化）。

### 验证与提交

- `bun script/brand/icons.ts --logo packages/desktop/icons/app-icon.png --channel prod` +
  `--channel dev` exit 0；输出面文件齐全（对照清单）；ico/icns 尺寸表抽查
  （sharp metadata / tauri 输出日志）；`cargo build -p opencode-desktop -p opencode-rune-setup`
  exit 0（build.rs 嵌入新图标）；`cargo run -p opencode-desktop -- --fixture` 窗口图标目视。
- commit：`feat(brand): regenerate rune icon faces from the fork master`。
- 控制器记账：icon.icon Phase 4 residual；dev 通道配方决策。

---

## Task 12 — 安装器选目录页（my.3，净新增 Rust）

**目标**：设计 L97–100；P2.11。默认仍用户级；自动更新不受影响；不碰上游安装。

**Steps:**
- [x] windows-sys features（Win32_UI_Shell/Win32_System_Com）+ Stage::Directory + BROWSE/INSTALL_DIR 按钮 id
- [x] browse_folder COM 文件夹选择器（RAII + SAFETY 注释；FOS_PICKFOLDERS）
- [x] Wizard owned location + resolve 重解析 + TDM_SET_ELEMENT_TEXT + 错误保留旧路径 + Welcome/Directory 导航
- [x] main.rs doc + 静默路径零改动确认
- [x] 验证（构建 + 实跑①默认②自定义③非法路径④取消 + 卸载清理）与提交 + 控制器记账

### 落点

- `apps/installer/Cargo.toml` L13 windows-sys features 追加
  `"Win32_UI_Shell"`、`"Win32_System_Com"`（IFileOpenDialog/CoCreateInstance/CoTaskMemFree）。
- `apps/installer/src/pages.rs`：
  - `Stage` 加 `Directory`（Welcome 与 Running/Installing 之间）；
    按钮 id `BROWSE: i32 = 103`、`INSTALL_DIR: i32 = 104`。
  - Welcome 页 INSTALL 点击 → `go(hwnd, Stage::Directory)`（原直接 Running/Installing 的
    判断移到 Directory 页 INSTALL_DIR）。
  - Directory 页：instruction "Choose where to install {name}"；
    content = 当前根路径（`location.root().display()`）；footer 提示默认用户级；
    buttons [(BROWSE, "Browse…"), (INSTALL_DIR, "Install")]；TDCBF_CANCEL_BUTTON。
  - `Wizard.location` 改**_owned** `InstallLocation`（run 签名收 `InstallLocation` 值，
    install.rs L154 传 `location.clone()`——InstallLocation 已 derive Clone）；
    `Wizard.p` 保持引用。
  - BROWSE 点击：COM 文件夹选择器（新辅助函数 `browse_folder(hwnd) -> Option<PathBuf>`，
    `#![allow(unsafe_code)]` 块内，每个 unsafe 带 SAFETY 注释）：
    `CoInitializeEx`（进程已初始化则容错 RPC_E_CHANGED_MODE）→
    `CoCreateInstance(CLSID_FileOpenDialog, IID_IFileOpenDialog)` →
    `GetOptions` + `SetOptions(opts | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST)` →
    `SetTitle("Choose install folder")` → `Show(hwnd)`；S_OK → `GetResult` →
    `IShellItem::GetDisplayName(SIGDN_FILESYSPATH)` → PathBuf（CoTaskMemFree 释放）；
    取消/失败 → None。COM 指针 RAII 包装（Release 在 Drop）。
  - 选到路径后：`InstallLocation::resolve(w.p, Some(&chosen), false)`——
    Ok → 替换 w.location + `TDM_SET_ELEMENT_TEXT`（TDT_CONTENT）更新路径文本 +
    footer 同步；Err → content 显示错误（保留旧路径），不导航。
  - INSTALL_DIR 点击：`if w.location.running() { go(Running) } else { go(Installing) }`
    （原 Welcome 逻辑）；Running 页 CLOSE_AND_INSTALL → Installing 不变。
  - `run()` 首页仍 Welcome；pages vec 加 Directory 页；`start()` 用 owned location clone。
- `apps/installer/src/main.rs` doc L4/L21–31 更新（目录页说明；--dir/--silent 语义不变）。
- **win-install 支持**：resolve 的 dir override + checked_path_for + 所有权校验已在（Task 2 简化后）；
  无需新 API——若 browse 路径校验需要暴露 `validate` 独立入口，按现 resolve 复用，不新增重复逻辑。
- 静默路径（--silent / --dir / /D= / --updated / --stage）**零改动**。

### 验证与提交

- `cargo build -p opencode-rune-setup` exit 0；
  **实跑**（用 Task 5 产物 setup.exe，或本任务重建）：
  ① 双击/命令行启动 setup → Welcome → Install → Directory 页显示默认根 →
  Browse… 弹现代文件夹选择器 → 选 `D:\tmp\p2-t12-custom` → content 更新 → Install →
  装到自定义目录 → Launch 启动成功（控制器可用 ComputerUse 驱动 GUI，或 implementer
  截图 + 日志佐证；无 GUI 自动化条件时以 `--dir D:\tmp\p2-t12-custom /S` 静默等价验证 +
  Browse 代码路径审查，登记 UI 实跑留 Task 13）；
  ② 非法路径（上游共享目录/他通道根）→ 错误文案显示、保留旧路径；
  ③ 取消选择器 → 停留 Directory 页。
  验证后卸载清理（`myopenbuild-desktop.exe --uninstall`）。
- commit：`feat(desktop): add installer directory selection per my.3`。
- 控制器记账：my.3 闭合。

---

## Task 13 — 出口门 + registry/计划闭合

**目标**：出口判据 1–5 全绿；意图真源同步；Phase 3 交接清单。

**Steps:**
- [x] 全量 release-thin 构建（CLI override）+ 二进制 brand audit（RUST_BINARY_ALLOWANCES 从真实字节重推导）+ rust.ts --check
- [x] guardrails 全量 14 检查 + wasm web.ps1 -Check
- [x] 安装器出口实跑（默认根静默 + UI 全流程 + 自定义根卸载 + 注册表共存断言）
- [x] 根门（bun run check + script/brand 测试 + 最终 HEAD 定向构建）
- [x] registry 同步（处置表/KEEP/residual/merge-surface pin/上游跟踪政策）+ 计划闭合 + Phase 3 交接简报

### 步骤

1. **全量构建 + 二进制 brand audit**：
   ```pwsh
   $env:OPENCODE_RUNE_VERSION="2.6.5-my.0"; $env:OPENCODE_RUNE_BUILD_CHANNEL="dev"
   $env:OPENCODE_RUNE_CLI_BIN="<Phase 1 myopenbuild.exe 路径>"   # fetch-cli override（registry 404  transient）
   pwsh apps/installer/scripts/package.ps1 -Out D:\tmp\p2-exit-pkg -Profile release-thin -NoPgo
   ```
   `bun script/brand/check.ts --require-targets`（根，默认 targets 含 Rust 源）+
   显式追加 `D:\tmp\p2-exit-pkg\stage\myopenbuild-desktop.exe`、`.dll`（若 stage 已清则用
   -StageOnly 重跑或解包 tar.zst）——**RUST_BINARY_ALLOWANCES 从真实字节重推导**
   （锚定上下文、覆盖全泄漏跨度；每条注释理由；预期 = 共存名/UA/引擎名/协议头）。
   迭代至零泄漏。`rust.ts --check` 绿。
2. **guardrails 全量**：`pwsh scripts/guardrails.ps1`（cwd=packages/desktop）14 检查绿
   （arch-check Rule 8 brand crate ≤800、Rule 11b members、forbid unsafe、file-size、
   tables-check、cursor-allow（egg 行已删）、motion-check、net-trust 等）。
   失败逐项修复（预期：cursor-allow 计数漂移、order 表、contract 哈希）。
3. **wasm 门**：`pwsh scripts/web.ps1 -Check`（目标已装则绿；阻断则环境性登记）。
4. **安装器出口实跑**：setup.exe ①默认根静默装 + 启动 + --version 横幅断言；
   ②UI 全流程（Welcome→Directory→Browse 自定义目录→Install→Launch）——ComputerUse 驱动
   或人工佐证截图；③自定义根卸载清理；④注册表抽查：HKCU uninstall 键 = cn.myopenbuild.desktop.dev、
   scheme = myopenbuild://、**上游 opencode:// 与 ai.opencode.desktop 键未被触碰**（共存断言）。
5. **根门**：`bun run check`（根）绿；`cd script/brand; bun test` 全绿；
   定向 `cargo build -p opencode-desktop` 最终 HEAD 绿。
6. **registry 同步**：Phase 2 pending 段改为已完成处置表（逐条对应 commit）；
   KEEP 白名单追加 Rune 共存名/豁免表引用；residual 追加（icon.icon Phase 4、psbc 再生成、
   whatsnew/README 站点资产、信任钉 Phase 3、dev 图标配方、wasm 环境性若发生）；
   merge-surface pin 刷新（对 v2.6.5 diff 路径数/commit 数重算，命名 commit 钉扎）；
   上游跟踪政策追加 desktop 合并指引（迁移机制已删——上游该区域 churn 不采纳；
   i18n official 层禁 re-sync；生成物重推导）。
7. **计划闭合**：本文件任务全勾选 + 执行记录（residual/裁定/证据路径）；
   控制器 commit `docs: close phase 2 plan and registry`。
8. **Phase 3 交接简报**（中文）：出口结果表 + Phase 3 范围（§4：feed 重写/Ed25519 双模式信任/
   引擎镜像/ocpatch 登记/beta 退役）+ 前置依赖（站点资产、rune-update-sign 构建）。

### 提交

- 各修复 commit 按域；最终 `docs: close phase 2 plan and registry`。
- **不 push、不打 tag**（公开动作留 Phase 5 确认）。

---

## Self-review（撰写时已核）

- **设计 §3 覆盖**：L77–80 生成器/crate/members/registry ✓（T1）；L85 安装身份 ✓（T2）；
  L86 updater 身份+耦合 ✓（T3/T4，信任留 Phase 3 = §4 边界）；L87 数据目录 ✓（T2c）；
  L88 i18n+features 扫荡 ✓（T7/T8）；L89 字标/splash ✓（T10a）；L90 egg ✓（T10b）；
  L91 Popular ✓（T6）；L92 图标 ✓（T11）；L93 web ✓（T9）；L95 二进制命名 ✓（T5）；
  L97–100 选目录+干净断裂+共存 ✓（T12/T2b）；L101–103 brand check ✓（T1d/T13）。
  registry L451–472 逐条映射 ✓（含 Brand.updateBaseURL 注释 T1a、plugins 边界 T9）。
- **占位扫描**：无 TBD/TODO；所有常量值/网格/路径/命令具体；两处「implementer 排查」
  （dev cli staging、psbc 空表格式）带精确 grep/读文件指令与判定规则，非占位。
- **类型/命名一致**：brand 常量名在 T1 定义、T2–T5 引用一致；GUI_EXE_NAMES 四项与
  staged 名/dev cargo 名一致；横幅四处（boot/lib/config_os/package.ps1）值一致
  "myopenbuild <v> (<channel>)"；HELPER_PREFIX 与 thin HELPER_PREFIXES 锁步。
- **风险已裁定**：迁移机制非惰性（P2.1 预核证据）；psbc 自愈（P2.12）；
  Rule 8 brand crate ~40 行无需豁免；wasm 目标缺失有环境性兜底；
  release-thin PGO 环境失败有 dev profile 兜底（T5）+ 出口全量（T13）。
- **执行方式**：subagent-driven 已由用户裁定，不再询问；每任务 fresh implementer +
  spec review + 控制器记账；仅不可逆/公开动作前停。

---

## 执行记录

### Task 1 — APPROVE（spec review A1–E19 全 PASS）

- **Commits**：`598933cf21` feat(brand): add desktop identity constants and rust generator（7 文件 +231/−1）；
  `88573c1468` feat(brand): extend brand check to the Rune workspace（3 文件 +312/−18）。
- **验证（implementer + reviewer 独立重跑双份）**：script/brand bun test **76 pass 0 fail**（58 旧无回归 + 18 新，201 expects）；
  `rust.ts --check` exit 0（30 constants in sync）；`cargo build -p opencode-brand --offline` exit 0（0.61s）；
  同步门端到端（篡改→exit 1→恢复）实测。
- **红基线（P2.16 预期红）**：`D:\tmp\p2-t1-red-baseline.txt` 370 泄漏 / 259 文件；
  分组：.rs 158（59 文件）· locales JSON 190（rune 64 + official 63 + fill 63，各 1）· plugins JS 17（5 文件）·
  toml 3 · html 1 · webmanifest 1。逐文件计数表 `D:\tmp\p2-t1-counts.txt`。
  最大头：browser-pane/cookies/electron.rs 19、updater_progress.rs 12、sidecar/cli.rs 9、cookies/icons.rs 9。
- **豁免表状态**：16 条初始；net-trust/github_pr/unpaid/client 系 0 泄漏（命中）；
  go_refusal Plus/Teams 与 mcp-apps X-OpenCode-Mcp-App 条目今日空转（真实字面量带 Go 前瞻排除 /
  头名只在注释与 HTML 原始串内）——**Task 8 注意**：mcp-apps/server.rs 的 HTML 原始串整串仍报 1 泄漏，
  随扫荡处置，勿误以为该文件已干净。
- **reviewer 偏离裁定（7 条全可接受）**：--check 逐行文本比对（CRLF 漂移仍暴露）；RUST_SOURCE
  首边界 `(?:^|[\\/])` 修正（Glob 返回 cwd 相对路径，首版 .rs 静默跳过——基线有效性关键修复，已加回归用例）；
  binaryBrandLeaks 加性 extraAllowances 参数；check.ts 存量 else-if 链最小扩展；同步门用 PATH bun。
- **registry**：Phase 2 surgical 子节已登记（crates/brand 生成物纪律 + workspace members + Brand 新字段）。

### Task 2 — APPROVE（spec review NEEDS-FIX → 修复轮 → 控制器 inline 验证闭合）

- **Commits**：`cb0acd1ca8` feat(desktop): rebrand windows install identity to myopenbuild；
  `4550c112fc` refactor(desktop): drop electron migration machinery for clean break（9 文件 +88/−922）；
  `62925b665f` feat(desktop): key data dirs by the fork app id；
  修复轮 `cef1d01c06` fix(brand): sync allowance precision test with electron exemption removal、
  `7810050725` fix(desktop): key plugin sibling scan and glitch scratch by fork slug。
- **验证**：cargo build -p opencode-rune-setup / -p opencode-desktop exit 0（首全量 8m，11 条既有警告均在未触碰文件）；
  `cargo run -- --version` = `opencode-rune 0.0.1 (local)`（旧横幅预期，T5 改）；
  定向 grep 迁移符号全 workspace 0 残留；brand check **370→356**（win-install 组 12→0 + 卸载显示串 2）；
  修复后 bun test 76 pass 0 fail（控制器独立重跑）+ 增量构建 exit 0（控制器独立重跑）。
- **spec review 必修 2 项（已修）**：①shared.test.ts 豁免断言未随豁免删除同步（75/1）→改用现存
  unpaid.rs 条目 + electron.rs 收敛负断言；②sources.rs:294 插件兄弟扫描硬编码 rune-opencode 与
  新基座脱节→键控 DATA_DIR_SLUG（干净断裂不保留旧目录读取，加意图注释）。
  附带：glitch split.rs scratch slug + 失实注释、4 文件 trailing newline。
- **7 条偏离全接受**：commit 1 暂留旧常量至 commit 2 同删（编译中间态）；shared_dir/is_regular_dir/
  entry_at/link_name 删（调用方全删，is_shared 纯文件名检查不依赖它们）；overlaps_path 保留
  （owned_by_other_channel 依赖）；running/close_for_install 去恒 None old_exe 参数；
  default_name local→PRODUCT_NAME_DEV（沿用现值结构）；register 透传裁定：ru::register 返回
  Result<(),String> 无动作清单→Ok(Vec::new()) 保留签名（注释说明）。
- **residual（后续扫荡）**：opencode-storage native/import/mod.rs:39 + native/mod.rs:53 失实注释（T8）；
  plugin-spec docs/writing-a-plugin.md:216 数据目录失实描述（T9，再生成或扫荡）；
  小写 rune-opencode 残留不被 LEAK_PATTERN 捕获——扫荡须显式 grep。
- **registry**：T2 surgical 子节已登记（迁移机制移除 = D2 落地；上游该区域 churn 不采纳）。

### Task 3 — APPROVE（spec review A1–G 全 PASS，无修复项）

- **Commit**：`749f35962d` feat(desktop): close the bundled cli naming coupling（12 文件 +121/−92）。
- **验证（implementer + reviewer 独立重跑双份）**：cargo build -p opencode-desktop exit 0（零新警告）；
  brand check **356→347**（cli.rs/install_cli.rs 泄漏 0；−9 = ERR_CLI_NOT_FOUND rebrand −1 + 官方共存
  字面量精确豁免 −8）；bun test 76 pass 0 fail；fetch-cli override 端到端 stage 出
  `myopenbuild-cli.exe` + `myopenbuild-cli.version`（registry 404 预期，override 短路）；
  bundled 解析四项磁盘证据（stage-cache dev 名 key → fork 名 staged 副本 → spawn 日志 → service.json
  自注册）与代码路径 reviewer 独立核对自洽。cli.rs 799 行 ≤800（Rule 8 贴线，后续任务勿再加行）。
- **4 条偏差全接受**：①find_official_staged_cli 钉死 upstream opencode-cli 名（官方 stage 目录由上游
  二进制决定，跟随改名会静默读空——必需）；②Linux 自排除加 fork slug + CLI_NAME 探针（防 fork 打包
  GUI 被误认独立 CLI 自启动，保留 upstream 探针共存）；③process.rs/app_menu.rs/trampoline.rs 纯注释
  同步（逐行核对零行为改动）；④ERR_CLI_NOT_FOUND 小写 myopenbuild。
- **豁免精化**：sidecar/cli.rs 临时单条 "OpenCode" → 9 条精确字面量（find_official_app_cli 的
  macOS .app×3 / Windows Programs×3 / Linux /opt×3，逐一对照相等）；cli.rs 大写 OpenCode 全枚举
  确认无过度豁免。
- **dev staging 排查**：desktop scripts/ 无任何脚本 stage opencode-cli-dev——dev 名仅存 cli.rs 与
  brand 常量，无额外脚本耦合。
- **观察项（registry 已登记，非阻塞）**：①fork npm shim 发现缺口（latent）——fork 轮不搜
  myopenbuild.cmd shim，纯 shim 形态 fork npm 安装不被系统回落发现；bundled 优先故 best-effort
  可接受，是否扩展属产品决策；②beta slug 自排除 parity 缺口（upstream 同缺，T4/5 后可选对齐）；
  ③cli.rs L411–415 硬编码 upstream share slug 成死候选（T5 打包改名后自然闭合，可选清理换
  LINUX_PACKAGE_NAME*）；④service.rs L203 注释 + mod.rs L709/cli.rs L369 `opencode-rune:` 日志前缀
  留 T8 顺带。
- **residual 归属更正**：desktop-thin LIBRARY=T5、HELPER_PREFIXES=T4（implementer 误标 T2 遗留）；
  package-linux/build-app/validate-app 脚本 opencode-cli 引用 = T5 计划内。
- **registry**：fetch-cli destName ↔ Rust 命名耦合 transient 标记闭合；T3 surgical 子节已登记。

### Task 4 — APPROVE（spec review A1–D16 全 PASS，无修复项）

- **Commit**：`1045d44720` feat(desktop): rebrand updater identity constants（5 文件 +44/−42）。
- **验证（双份）**：cargo build -p opencode-desktop / -p opencode-desktop-thin exit 0（updater/thin 零警告）；
  brand check **347→338**（config.rs −2、config_os −3、lib.rs −3、windows.rs −1；updater 四文件泄漏 0，
  组内唯一残留 = desktop-thin L290 MessageBox "OpenCode" 留 T8）；bun test 76 pass；
  信任钉 diff 零改动证明（MAC_SIGNING_TEAM/EXPECTED_PUBLISHER/ACCEPTED_PUBLISHERS/TrustPolicy/
  is_unified_service/LEGACY_ENV_PREFIX）；opencode.ai 仅剩 dual-protocol doc + is_unified_service。
- **X- 头读点闭环（reviewer 钉版核实）**：rune-update linux/xdg.rs 写读全经 cfg.managed_desktop_marker/
  desktop_prefix_key（+legacy_* 表），linux/env.rs 经 RUNE_UPDATE_* env 传 supervisor——改 config_os
  两处字符串即覆盖写读双方；上游无硬编码 X-OpenCode-Managed/Prefix 读点（仅 doc 示例）。
- **legacy_desktop_prefix_keys 空值正确**：干净断裂下加旧 X-OpenCode-Prefix 迁移键反而会让 updater
  认领/覆写旧 OpenCode .desktop 文件；空值 + fork wm_class 使旧文件被视为 unmanaged 拒绝覆写（期望行为）。
- **5 条偏离全接受**：注释随手术更新；build_feed 单行手动换行（超 100 列，未整文件 rustfmt）；
  legacy 迁移键未加；transient 横幅不一致保留（T5 闭合）。
- **T5 跟进项（reviewer 归属裁定）**：perf/helpers/run-update-restart.ts L229 receipt app:"OpenCode Dev"
  （T2 起即失配）+ L238 模拟 helper 名 opencode-update-helper-{pid}.exe（T4 后不再被 HELPER_PREFIXES
  识别，但 harness 硬链接使 refresh 为 same_file no-op，apply 热路径不受阻）+ variant.ts L255
  helper 前缀过滤——**T5 落点清单显式纳入**（同 harness 族锁步）。
- **registry**：T4 surgical 子节已登记；Phase 3 pending 信任钉/feed 重写留待明确。

### Task 5 — APPROVE（spec review A1–E19 全 PASS，无代码修复项）

- **Commits**：`4f88fca6c7` feat(desktop): rename packaged binaries and version banner（12 文件）；
  `829ba5fa48` chore(desktop): align packaging scripts and ci artifact names（18 文件）；合 30 文件 +203/−202。
- **验证（双份）**：cargo build 三包 exit 0；`cargo run -- --version` = **myopenbuild 0.0.1 (local)**；
  **release-thin 打包冒烟全过**（12m06s 全量 + thin 3.8s + setup 21.5s，-NoPgo，BUNDLE_CLI=0）：
  staged myopenbuild-desktop.exe（372,736 B 薄加载器）+ dll（206 MB）；门过；packaged exe 实测
  **myopenbuild 2.6.5-my.0 (dev)**（reviewer 独立解包重跑）；产物 myopenbuild-2.6.5-my.0-windows-x64
  .zip（87.4 MB）/.tar.zst（83.1 MB）/-setup.exe（84.1 MB）；brand check 338 不变（小写功能名不计泄漏）；
  bun test 76 pass（reviewer 首跑 1 例超时系与 cargo 并行 CPU 竞争，单独重跑全绿——环境性）。
- **三个重点裁定**：①THIN_VERSION 1.1.1→1.1.2 **合理**——build.rs 约定"main.rs 行为变更即升版"，
  LIBRARY 名变更属行为变更；唯一消费点是 PE 版本资源，无运行时兼容门；②crash/诊断 "opencode-rune "
  前缀保留**正确**——crash.rs 解析的是 last-fault.txt 崩溃标记头（place/win/unix/fault_log 四写入端
  硬编码同前缀），与 --version 横幅无关，写读匹配；**协调改名属 T8（只改一端会断裂）**；
  ③cli.rs 拒绝可选清理**理由事实不正确**（reviewer 核实：L411–415 在 share/opencode* 下探测的是
  fork CLI 名，无任何打包产生该组合 = 死候选，非上游兼容逻辑）——清理可选不做可接受，
  **记录表述已纠正，T8 顺手清理**。
- **perf 锁步全落地**：variant.ts 候选/helper 过滤、run-update-restart.ts receipt+helper 名、
  pre-release.ts 三平台 stem/.app 正则（DEFAULT_REPO/DEFAULT_FILES_BASE KEEP=Phase 3）、
  macos-open.ts、strobe.json 仅注释（app key opencode-rune KEEP）。
- **T8 追加清单（reviewer 观察）**：crash 前缀写读五文件协调改名；cli.rs L411–415 死候选清理；
  variant.ts L33 PREFERRED_MAC_BINARIES 仍上游名（dev bundle legacy trampoline 优先命中多一跳 exec，
  功能可用）+ L234 注释失准（EXCLUDED_WIN_BINARIES 仍 opencode.exe）。
- **纪律注记**：implementer"开工时树上已有 13 个未提交改动"之说无法从 git 验证（未提交态不留痕），
  reviewer 逐 hunk 读完 30 文件 diff 确认全部为任务改动、无外来混入。
- **registry**：T5 surgical 子节已登记；staged 二进制改名 pending 标记闭合。

### Task 6 — APPROVE（小任务，控制器 inline spec 验证，修复轮先例）

- **Commit**：`b59ad4f19e` feat(desktop): pin myopenbuild first in popular providers（2 文件 +4/−2）。
- **验证**：控制器读全量 diff（两处同款 11 项 prepend，fork 注释 + 上游 order.ts parity 引用保留，
  tagline/opencode-go 隐藏逻辑/FEATURED 不在 diff 内）；独立重跑 cargo build exit 0（0.94s）+
  brand check 338 不变（339 行=头+338）；树洁净无 tag。
- **implementer 核序证据**：cmp_provider_rank/popular_rank 均 POPULAR.iter().position() 语义，
  myopenbuild=0 确定性首位；搜索路径不用 POPULAR（上游行为不变）；Console 重组数据驱动不影响。
  内置 fixture 提供商集（anthropic/openai/google/opencode）不含 myopenbuild → 按预案记录
  "排序逻辑不崩"：隔离启动（RUNE_DIRS_ROOT scratch + ISOLATED_SERVER）40s 存活未崩，杀后无残留。
- **registry**：Desktop ordering pending 标记闭合；T6 surgical 点已登记。

### Task 7 — APPROVE（initial NEEDS-FIX → 修复轮闭合，控制器 inline 验证）

- **Commits**：`98341e1989` feat(desktop): sweep i18n catalogs across 64 locales（193 文件，
  8162 值替换：rune 1569/official 3497/fill 3096，intl 0 命中字节未动）；
  修复 `5c9c136870` fix(desktop): restore upstream identity locale values with key-scoped allowances
  （133 文件：official 63 + fill 61 + rune 5 + script/brand 4）。
- **spec review（A1–C12）**：扫荡机制全 PASS——190 文件键名/键序零漂移（全量比对非抽样）、
  rune.egg.* 192 键全保留、格式保留、保留名 1213 处完好、de 连字符归一化 ×7 + fi/hr 屈折覆盖 ×5
  语法通顺、屈折形态规则（da/no/sv/fi 5 格/hr/bs）残留 0、URL 裁定全对（www ×62 bidi 保留 +
  docs ×3 fork 先例双核实 + 本地示例 263 保留）、幂等 dry-run 0 变更、sync.ts 禁令、
  tables-check/build/95 测试/148 计数全绿。**NEEDS-FIX 两条产品语义偏差**：
  ①provider.connect.opencode.name（63 official）改名违反 P2.7 白名单——id opencode 是上游
  opencode.ai Console/Zen 服务（dialog.rs CONSOLE_URL 实证），Phase 1 TS/ai/cli-rs 先例全 KEEP，
  改名致与 fork 自身 "myopenbuild Console" 近同名混淆 + credential 去向失实；
  ②rune.storage.seed* 448 值来源唯一是上游官方 Desktop（official() 只读 ai.opencode.desktop*），
  "Close myopenbuild Desktop" 指令让用户关错进程、与同屏真实路径自相矛盾。
- **修复轮**：恢复 63 + 448 值全等基线（0 失配）；**分布修正**——448 seed 值实际 fill 61 文件/419 +
  rune 5 文件/29（reviewer "64 rune ×7" 表述失准，implementer 按意图恢复全部并修正豁免 file 范围）；
  新增 `LOCALE_KEY_ALLOWANCES`（file×key×literal 短语 span 级，4 条：provider 名/seed "OpenCode Desktop"/
  de 复合词 "OpenCode-Desktop" ×3/重试裸目标 "OpenCode" ×7），shared.ts 定义 +
  check.ts locale catalog 逐值扫 + desktop.ts transformCatalogValue 豁免 span 原样保留三处共表；
  非 catalog JSON 行为不变。101 pass/0 fail（76 旧 + 25 desktop，mandate 断言反转 + 6 新豁免正/负用例）。
- **控制器 inline 验证**：读 shared/check/desktop.ts 全量 diff（span 合并/间隙变换/键序保留正确）；
  抽样 official/en+de provider 名 = "OpenCode"、rune/en 7 seed 键原文、fill/de retry 原文；
  独立重跑 bun test 101 pass、brand check 148 不变（149 行）、locales glob 0 泄漏（256 文件）、
  desktop.ts dry-run 0 变更；树仅余控制器 P2.17 未提交编辑。
- **P2.17 裁定已写入 T8 节**（T7 review 提请）：P2.7 适用于 Rust 显示串——上游提供商指称 KEEP
  （scenes.rs "Sign in with OpenCode" 原清单改名项作废）、fork 自身指称 SWEEP；
  T7 恢复值的 Rust 回落锁步 KEEP；unpaid.rs FEATURED 豁免注明 t! 双分支覆盖回落永不渲染。
- **brand check 弧**：338 → 148（locales 190 归零，剩余全为非 locale 组，T8/T9 扫）。
- **registry**：T7 surgical 子节 + LOCALE_KEY_ALLOWANCES 机制已登记；official 层 fork 化 + sync 禁令闭合。

### Task 8 — APPROVE（双轮只读 review 均 APPROVE，无代码修复项；冠词 nit 控制器 inline 修复）

- **Commits**：`a56a8ced56` feat(desktop): sweep rust display literals to myopenbuild（66 文件）；
  `51799dc8d4` chore(desktop): regenerate plugin contract artifacts（3 生成物各 1 行标题）；
  控制器小修复 `a6b5a287f4` fix(desktop): correct article in session-view fixture text
  （"an myopenbuild" → "a myopenbuild"，扫荡冠词未随动，双轮 review 均flag）。合 69+1 文件。
- **双轮 review**：重复送达致二次派发（均只读无冲突）；第一轮 A1–E19、第二轮权威 A1–G26 全 PASS。
  第二轮深事实链：引擎 bundle 名 KEEP 系 `tar_zst::Policy::strict_bundle(ENGINE_BUNDLE_NAME)`
  解包校验 + opencode.ai 官方下载源所必需（改名即解包失败）；redaction 按路径段匹配且
  APP_IDS allowlist 双覆盖 myopenbuild + opencode-rune（前缀改名零耦合）；service.rs
  "non-OpenCode errors" 扫荡安全（NonOpenCodeError 判定纯状态码驱动无字符串匹配）。
- **P2.17 分类**：126 条 .rs 泄漏 = 76 SWEEP + 50 新 KEEP；全量 1509 行 diff 逐 hunk 复核无误扫/漏扫。
  豁免表 21→49 条 **0 空转**（独立脚本逐条验证）；70 raw KEEP 全 ↔ 豁免命中；
  HOST_HTML 整串豁免与源码逐字节相等（1951 B，唯一 OpenCode token = X-OpenCode-Mcp-App 功能头，
  无显示残留；子短语负例测试在案）；go_refusal Plus/Teams 空转条目删除正确
  （真实字面量 OpenCode Go Plus/Teams 被 Go lookahead 排除）；unpaid FEATURED 注释注明
  t! 双分支覆盖回落永不渲染（reviewer 独立核实 L77–105）。
- **协调改名锁步**：crash 前缀 4 写（place/win/unix/fault_log）+ 1 读（crash.rs strip_prefix）
  + 帧行 place L358/L402 + 注释全改 "myopenbuild "，全仓 grep 零孤儿解析端；
  日志前缀 36 处/19 文件 → "myopenbuild:"；功能标识全 KEEP（telemetry OTLP service.name、
  perf app key ↔ strobe.json、rune-drive wire 协议、idb 持久化键（改名孤儿化 web 存储）、
  diag build_id、deep_links 跨构建接受列表 ["opencode-rune","opencode","rune"]、上游 issue/repo 引用）。
- **cli.rs**：死候选 share/opencode* 三行删除（799→793 ≤800）；package-linux.sh staging
  证据核实（slug ∈ myopenbuild 族，无打包产生上游目录+fork CLI 名组合）；exe-stem 活候选保留。
- **boot.rs wasm fallback** → brand PRODUCT_NAME/_BETA/_DEV（镜像 win_install::default_name）；
  **wasm 预存缺陷登记**：web.ps1 -Check exit 101，唯一 E0599 web_sys::Window::location @
  connect_screen/mod.rs:501（基线前 8ce8bcb5b0 已存在，T8 零改动该文件）——环境性/上游残留，
  非 T8 引入，web 构建任务（Phase 4）处理。
- **锁步**：send_reason 全 24 常量 ↔ rune/en.json 逐字相等；capabilities ServerWrite ↔
  rune.plugins.trust.capabilities.serverWrite；IN_USE 单一源；wire_error Display↔parse 往返同常量。
  **updater 20 处 fallback 已扫、catalog 延后 T9 = 设计内瞬态**（msg()=builtin_message("updater",…)
  catalog 优先，plugins/updater/locales/en.json 13 值仍 OpenCode，运行时渲染旧文案至 T9 闭合；
  键/占位符两侧完好，tables-check updater 63/63 locale 100%）——本记录补 reviewer 观察项 2。
- **P2.6 落地**：app.manifest MyOpenBuild.Desktop / setup.manifest MyOpenBuild.Desktop.Setup；
  adapter.rs frame key MyOpenBuildMain（mac 窗口帧保存键一次性重置 = 干净断裂预期，reviewer 确认）；
  dictation SOURCE "myopenbuild"。主题名四处 + appearance 回落锁步，消费全 id 基（oc-2 KEEP）无第五处失配。
- **plugin-spec**：commit 2 恰 3 生成物（opencode.d.ts/plugin.schema.json/docs/api.md）仅标题扫，
  --check exit 0（70 文件匹配 contract 1.22）；writing-a-plugin.md 零改动（L216 数据目录失实留 T9）。
- **验证（双份独立重跑）**：cargo build exit 0（警告全在未改文件）；tables-check 全量含 step 4 绿；
  102 pass/0 fail（307 expect）；brand check **22**（js 17 + toml 3 + markup 2，.rs 未豁免 0，
  与 T7 非 locale 基线逐行一致）；locales glob 0；desktop.ts dry-run 0；--version 横幅不变；
  隔离 fixture 35s 不崩（stderr 6 条 myopenbuild: 前缀、0 条 opencode-rune:，数据目录落
  data/myopenbuild slug；sidecar contender exit 1 系 target/debug 无 bundled CLI 环境性，与扫荡无关）。
- **brand check 弧**：148 → **22**（.rs 126 归零：76 扫 + 50 豁免）。
- **观察项处置**：release.yml L1143 旧 --version 门（上游惰性树零变更边界，登记 residual）；
  陈旧 doc 注释（wire_error.rs:51–52 "OpenCode's"、links/parse/motion_log/deep_links/dialog/deep_link
  的 opencode-rune:// scheme 引用、perf/README L127 示例）→ T9 注释同步追加项；
  跨版本持久文本（旧 last-fault.txt 头/旧 outbox 错误文本）解析优雅降级（Option/None）= 协调改名固有瞬态。
- **registry**：T8 surgical 子节已登记；T5 指派的 crash 前缀/cli.rs 死候选/variant.ts 三项跟进闭合。

### Task 9 — APPROVE（spec review A1–I24 全 PASS，无修复项；四大偏差裁定正当）

- **Commits**：`b4a6f75515` feat(desktop): sweep plugin display surfaces and locales（580 文件
  2580+/2576−：544 plugin locale JSON + 36 其他）；`f68ea3ddd0` feat(desktop): rebrand web entry
  and metadata（74 文件 116+/116− 纯替换平衡）。
- **里程碑：brand check exit 0（3146 文件）——源码泄漏全归零**。弧 370→356→347→338→148→22→0。
  22 条全 SWEEP（P2.17 指称证据逐条核：browser/mcp.js "in OpenCode" 指宿主应用非引擎专名；
  manifest id/start_url/scope 功能字段零改动；plugin.toml id/name 未动）。
- **四大偏差裁定（reviewer 完整事实链）**：
  ①**locales 范围扩至 8 插件 544 文件**（点名 4 + browser/details/pairing/terminal）——扩展插件
  值全为 fork 指称（逐条证据），2471 删除行 0 保留名误扫，544/544 文件字节级比对 == 基线经替换
  （键/序/占位符/格式零漂移），fi/hr 语法格变位正确（myopenbuildin/-ia/-a）；
  ②**writing-a-plugin.md 手写合规**——codegen render() 输出列表实证不含该文件（手写 walkthrough，
  api.md 头部链接指向它），直接编辑 L3/L216/L224/L370 合规；L216 数据目录与 dirs.rs/brand
  DATA_DIR_SLUG 精确锁步（兼具事实修正）；
  ③**Cargo descriptions 实际 62 = 54 SWEEP + 8 KEEP token**（任务估计 39 低估）——KEEP：
  browser-pane 引擎专名 + opencode-i18n 官方目录共存语义 + 6 小写功能 token（OPENCODE_DRIVE env 等）；
  package name 零改动、LF 保留；
  ④**下载 URL 域名扫 myopenbuild.com、feed 路径段/制品名保留 = Phase 3 契约边界正确**
  （rune-feed-contract.md §8 映射表属 Phase 3 实施）；dev 安装包名事实修正 "myopenbuild Dev.app"
  （dev.sh L10 APP_NAME 实证）；trying CLI 命令与 Brand CLI_NAME 锁步。
- **updater 瞬态闭合**：reviewer 独立锁步脚本 80 对/52 唯一键 **80/80 精确同值 0 失配**
  （implementer 67 为去重口径差）；web.ready.* 走 opencode-i18n 官方层（surfaces/web_updater.rs
  t!）、migration.* 全仓无消费方 = dormant locale-only。plugin locales 大写 OpenCode 残留 **0**
  （连保留名都无——原本不含）；小写 187 处全功能 KEEP（env 名/CLI 二进制指称）。
- **psbc 清空**：{"version":4,"plugins":{}}（dormant.rs VERSION=4 + parse_records 空 map 合法 +
  seed_prebaked is_empty 早返回实证）；隔离 fixture 17 插件 boot→dormant 实证"首次唤醒自记录"设计。
- **CHANGELOG_URL** ↔ brand/lib.rs L34 精确一致（brand 生成物只读未改）；contract.json 5 SWEEP +
  3 KEEP（GoUsage* 上游服务名）；再生成 --check exit 0（70 文件匹配 1.22），产物 diff 仅 doc-comment。
- **T8 注释同步追加项闭合**：wire_error/links×2/parse/motion_log/deep_links/dialog/deep_link/perf README；
  deep_links 模块注释与 product.rs default_scheme 精确吻合，跨构建兼容列表注释如实描述（未误改为仅 fork）；
  .rs 变更 72 行逐行核**全为注释，零字面量改动**。
- **验证（双份）**：build exit 0（警告全在未改文件）；tables-check 全量含 step 4 绿；plugin-spec
  --check 绿；定向 plugins+web/locales 四层/.rs/plugin locales glob 全 0；dry-run 0 变更；
  102 pass/0 fail；--version 横幅不变；隔离 fixture 首帧 1156ms、cn.myopenbuild.desktop.local、
  17 插件 dormant、无 panic、scratch slug 锁步。
- **观察项（非阻断）**：trying 更新 URL docs↔brand UPDATE_BASE_URL 事实差 → Phase 3 对齐；
  wsl locale 小写 "opencode is not installed" ↔ runtime.js 探测 myopenbuild 二进制显示层不一致
  （功能 KEEP 范畴，未来候选）；规格 A2 措辞失准（wsl plugin.toml 无 usage 字段，实为
  usage/plugin.toml description）——实质 KEEP 成立。
- **站点资产依赖（Phase 4/5 登记）**：myopenbuild.com/changelog.json（whatsnew）；README/trying
  下载 URL 域名已扫、feed 路径/制品名待 Phase 3 协议 + Phase 4/5 发布管线。
- **registry**：T9 surgical 子节已登记；plugin 显示边界 pending 闭合。

### Task 10 — APPROVE（spec review A1–F24 全 PASS，无修复项；my.2 闭合）

- **Commits**：`5420cee4e5` feat(desktop): render the myopenbuild wordmark and splash grid
  （6 文件 +137/−141）；`4b333be224` refactor(desktop): remove the egg feature per my.2
  （121 文件 +44/−7455，28 删除）。
- **几何权威数据落地（双份独立验证）**：wordmark.rs RECTS **48/48 逐字一致**（含 11 字形注释）；
  splash.rs WORDMARK_PATHS **11/11 逐字一致**；独立光栅脚本 330×42 even-odd 填充 == stem-rect
  并集 **4968 像素 0 差异**（10 counters/38 stems，counter∩stem=0）；VIEW_W 234→330、
  pitch 78→110、with_capacity 15→19、0.16 alpha 保留、签名/bh/sx/sy/k/letter_colors 与基线
  wasm 实现逐项一致、无 cfg 分叉；splash 状态机/时序零改动。
- **可构建性归属裁定（偏离接受）**：10a 保留 egg.rs（仅迁出 wasm web::view −63 行消除死代码）
  + surfaces/mod.rs 声明，10b 才删文件/改声明——crate::egg 经 exports 再导出，
  switcher/adapter/cert/compositor 10b 前仍引用；两 commit 独立构建均 exit 0（reviewer 代码级
  核实 10a 全引用可解析）。
- **收敛等价性**：基线 egg view.rs no-op 语义证实（under→[None,None]、front→None、
  composer_wrap/part 原样返回、over→Vec::new()）；compositor native-no-office 新
  `#[cfg(not(feature="office"))] f.draw_ui()` 与旧 `!office && !egg`（egg≡false）严格等价；
  office 集成保留；draft.rs #3720/view.tsx:105 25.375% 定位与 Frame-1 零跳动回退保留。
- **位洞纪律（不重编号）**：cert bit 10（egg_cap）/skip bit 12（SKIP_EGG_IDLE）留洞注释，
  相邻 bit 9/11 及其余位号不变；**两处 FAST_EXIT_REQUIRED_SKIP_MASK 排除 (1<<12) 必要性
  证实**（fast_exit.rs L290 `(skip_mask & required_skip) != required_skip → Uncertified`，
  退役位无 advance_gate 设置，不排除则认证永久失败）；全仓 grep 无按位解码消费者；
  switcher slots [u64;10]→[u64;9] 无下标/size_of 锁；EGG_PLAY(520) 删后 order 515→525 空档保留。
- **egg 移除全集**：features/egg 26 文件（含 egg.wgsl/pins.wgsl）+ surfaces/egg.rs +
  showcase-egg.png 删；workspace member/依赖/Cargo.lock（−16 行仅 egg 无版本漂移）；
  kernel with_feature + appearance_poll 排序约束、exports、switcher、compositor EggGpu/had_egg/
  EggHost/is_mark、adapter 两分支、cadence IdleGates/IdleActivity/mask/advance_gate、
  skip_flags 常量+分类臂、order、focus/prefs/lib.rs/splash 注释、web.rs "egg-seed" 臂、
  arch-check 允许名单（对磁盘校验必须删）、cursor-allow 1 行、PGO 19+24=43 行。
  **Sounds.interface 设置项保留**（消费者证实：export_logs/adapter.rs:531、
  settings/pages/notifications.rs L154–161、prefs.rs L271/L286）。
- **i18n**：rune.egg.* 192 key 删（64 locale × 3：help/over/play），numstat 全 0/3；
  reviewer 独立字节级比对 **64/64 locale 基线剔 egg 行后 == HEAD**（键集差恰 3、新增 0、
  保留键值 JSON 相等）；official/fill 层基线 egg key=0；全仓 rune\.egg\. grep=0。
- **grep 兜底残留分类**：intentional 仅 4 处注释（wordmark 历史引注、cert/skip 位洞、
  prefs 保留说明）+ desktop.ts 工具自测 fixture 注释（script/brand 边界禁改）；
  其余全误报（RegGetValueW Win32 API ×9、locale 译文子串 legge/vedlegg/afeggag 等、词典词）。
- **wasm E0599 归因闭合（T8 登记修正）**：reviewer 独立 `cargo check -p opencode-desktop
  --lib --target wasm32` 复现 E0599，但**官方门 web.ps1 -Check EXIT 0 零错误**——
  归因为预存 feature-unification 假象：web-sys "Location" feature 仅 apps/web 启用，
  独立 check desktop lib 时未统一；官方门构建 opencode-web 统一 features 即绿。
  connect_screen/mod.rs:501 基线祖先 9461791c07 引入，T10 零改动，Cargo.toml features
  基线↔HEAD 逐字相同。**非代码缺陷，无需 Phase 4 修复**；T8 residual 降级为工具使用注记
  （独立 desktop wasm check 须带 apps/web feature 统一或以官方门为准）。
- **验证（双份）**：两 commit 构建 exit 0（8 警告全在未触碰文件，125 文件 diff 交叉验证）；
  guardrails **14/14**（arch-check 38 features/33 crates/0 cycles、tables-check stories 144/
  commands 82/rune 63 locale 866 keys/plugin spec 70 文件 1.22、cursor-allow 90 条目 0 错）；
  brand check exit 0（**3123 文件**，egg 删除后 3146→3123）；102 pass/0 fail；
  --version 横幅不变；隔离 fixture 35s 存活首帧渲染 0 panic（端口 3084 在任 live server
  占用 + browser-engine 47981 拒绝均环境性优雅处理）。
- **registry**：T10 surgical 子节已登记；my.2 闭合；wasm residual 归因修正。

### Task 11 — APPROVE（spec review A1–D17 全 PASS，无修复项；三大偏差裁定正当）

- **Commit**：`c60d36ce9c` feat(brand): regenerate rune icon faces from the fork master
  （58 文件 +318/−94）。
- **master 恢复字节级一致**：app-icon.png blob `1ad1b848…` origin/main↔HEAD↔工作树三方相同
  （787686 B，1024×1024 RGBA）；README 恢复 + Tauri 退役标注（现流程 icons.ts）；
  main 的 android/ios/dock/Square* 通道树未整体恢复（icons/ 仅 master+README）。
- **dev 配方决策（逐 blob 证据）**：origin/main dev/beta/prod 三套共同文件 blob 逐一相同
  （dev=beta 树哈希 `5291a9d8…`；prod 唯一差异 = 多出 icon.icon/ Liquid Glass 子树）→
  **单一 master 供所有通道**，dev 面 = prod 同源（dev 额外 icon-1024）。
- **icons.ts 扩展**：基线 --channel 仅校验不选目录（L11–15 明言）→ 现真选择
  （prod→icon-prod、dev→icon-dev、beta→assets/icon/+根 ico/icns）；通道无关面
  （base 集/stray/PWA）每次必生成；tauri 隔离临时项目（mkdtemp+私有 package.json 不触
  workspace lockfile）供 ico/icns/32/64/128/128@2x，sharp 供 art-512/icon.png/icon-1024/
  linux/PWA；--logo resolve 绝对化（修复基线 tauri 子进程 tmp cwd 相对路径必然失败的潜在 bug）；
  4 纯函数 + 尺寸表常量导出供测试；icons.test.ts 12 例（通道映射/尺寸/面清单/负向 Square 排除）。
- **三大偏差裁定（reviewer 完整事实链）**：
  ①**--web opt-in 正当**——基线 web 面（favicon-v3/social-share 等）每次默认生成；现逻辑逐字
  保留仅门控；全仓 grep（含 .github 显式补扫）零 CI/scripts 调用方依赖默认 web 面；
  **opt-in 恰好保护 Phase 1 已品牌化 packages/ui 面不被 desktop master 覆盖**（计划步骤 4 意图）；
  packages/ui favicon/social-share 定向 diff 空；apps/web/pwa/icons 7 文件再生成属计划输出面。
  ②**Square*Logo/StoreLogo 跳过正当**——全仓 grep 仅计划文本 + 测试负向断言 2 处匹配，
  Rune 布局零消费（Tauri MSIX 资产），测试固化决策。
  ③**build.py 删除正当**——全仓零引用；Apple-grid inset/软阴影 + magick ico + linux Lanczos
  三职能均被 icons.ts 取代；**Apple-grid inset/shadow 规则随之退役**（新 icns tauri 满版风格，
  macOS 观感 Phase 4 范畴）。
- **输出面 + 消费路径全核**：icon-prod 16/icon-dev 17/base 10+根 ico/icns/stray/PWA 7；
  消费点逐一核实（desktop/thin/library/installer 四 build.rs、tray.rs 32x32、boot.rs icns、
  package.ps1 L245 + pgo.ps1 L123 art-512、package-linux.sh L151–156 linux 8 尺寸、
  bundle.sh/build-app.sh icns、badges.rs stray、manifest 5 图标 + index.html favicon）；
  嵌入 rerun-if-changed 由 rune_update resources.rs L71/86 发出。
- **尺寸表独立字节解析**：3 ico 均 6 entries 16/24/32/48/64/256 全 32bpp PNG 内嵌且
  prod=dev=root SHA256 相同；icns ic07–ic14+legacy 表内嵌 PNG 尺寸逐一吻合；stray 单 ic08=256
  （基线 ic13=256，find.rs icns_png "≥256 取最小"等效）；linux 8 尺寸×3 目录全对；art-512=512。
  **icon.png 实测 512 = 基线布局 parity**（计划"1024"措辞不准，1024 由 icon-1024.png 承载——
  布局 parity 优先，记录）。
- **maskable 规则升级（决策记录）**：基线满版无安全区 + 旧上游粉调底 (255,169,168) →
  新不透明 3 通道 master 采样底（实测 **#131315**，implementer 报告 #121215 措辞小疵）+
  80% 安全区居中（m512 内容盒 410×410）——符合 PWA maskable 规范；apple-touch 180 不透明。
- **residual（Phase 4 mac 登记）**：icon-prod/icon.icon/ Liquid Glass bundle 跳过；
  icon.json L4/L7 两处 "OpenCode" 显示名保留（check.ts targets 不扫 assets JSON，exit 0 一致）；
  Apple-grid inset/shadow 观感规则退役待 Phase 4 mac 裁定。
- **验证（双份）**：icons.ts prod+dev exit 0 **重跑幂等（git status 仍洁净）**；
  bun test **114 pass 0 fail**（102 旧 + 12 新，395 expect）；brand check exit 0（3123 文件）；
  cargo build -p opencode-desktop -p opencode-rune-setup exit 0（重嵌入触发）；
  --version 横幅不变；隔离 fixture 首帧 1132ms、cn.myopenbuild.desktop.local、0 panic
  （端口 3084 在任服务占用环境性）。
- **registry**：T11 surgical 子节已登记；icons pending 闭合；Phase 4 residual 追加。

### Task 12 — APPROVE（spec review A1–E17 全 PASS，无修复项；my.3 闭合）

- **Commit**：`384a3f9ff2` feat(desktop): add installer directory selection per my.3
  （4 文件 +241/−26：pages.rs 490 行/install.rs 单 hunk/Cargo.toml features/main.rs doc）。
- **状态机**：Welcome INSTALL→Directory→INSTALL_DIR `running()?Running:Installing`（原 Welcome
  逻辑逐字迁移）；Running CLOSE_AND_INSTALL→Installing 不变；Installing 拦截按钮+禁 Cancel+
  marquee；Done FINISH→launch(wizard.location.root()) 用 browse 后新路径；退出码 Done/0、
  Failed/1、其余/2。BROWSE=103/INSTALL_DIR=104；instruction/content/footer（"Installs in {}
  for your Windows account only."）/TDCBF_CANCEL_BUTTON 全落地；Wizard.location owned
  InstallLocation（run 收值，install.rs L154 clone），Wizard.p 保持引用。
- **手写 COM vtable（重点，三方独立核实零错位）**：windows-sys 0.61.2 全源码无
  IFileOpenDialog/IShellItem/IFileDialog → 手写 vtable 镜像 rune-host win_com/shell.rs；
  reviewer 对照 mingw shobjidl.h + windows-0.62.2 元数据三方一致：**IFileDialog 27 槽 +
  IFileOpenDialog GetResults(27)/GetSelectedItems(28) = 29 槽全覆盖**（installer 不调用后二者）；
  Show=3/SetOptions=9/GetOptions=10/SetTitle=17/GetResult=20/GetDisplayName=5 编译期断言；
  IID d57c7288…/CLSID dc1c5a9c… 头文件核实。Com RAII Drop Release 先于 CoUninitialize；
  CoInitializeEx RPC_E_CHANGED_MODE 容错（仅对自己成功的 init uninit）；PWSTR CoTaskMemFree
  配对；每 unsafe SAFETY；HRESULT 全分支 ≠S_OK→None；FOS_PICKFOLDERS|FORCEFILESYSTEM|
  PATHMUSTEXIST（0x20/0x40/0x800 源码核实）。
- **resolve 复用零新 API**：InstallLocation::resolve(p, Some(&chosen), false)——checked_path_for
  + validate_location（共享 Electron 目录/跨通道守卫）；Ok→替换 location+TDM_SET_ELEMENT_TEXT
  content+footer；Err→仅 content 显错保留旧路径不导航；win-install crate 零 diff。
  **常量裁定**：任务文本 TDT_CONTENT 误称，实为 TDE_CONTENT=0/TDE_FOOTER=2/
  TDM_SET_ELEMENT_TEXT=1132（双 crate 源码核实，代码全符号引用无硬编码）。
- **静默路径零改动证明**：install.rs 全 diff 单 hunk 位于 !args.silent 分支（clone 调用点）；
  Args::parse/install/resolve/prestage/unpack/swap/flush/launch/first_start 逐字节不变；
  pages::run 全仓唯一调用点 = 非静默分支；--stage 早退/--updated 强制 silent 均不经 pages。
  Cargo.lock 零 diff（features 不入 lock）。
- **实跑四场景（implementer 跑 + reviewer 现状复核）**：①--dir D:\tmp\p2-t12-custom /S
  exit 0、HKCU-only（HKLM 无 fork 键）、InstallLocation=自定义根、installed exe 横幅
  "myopenbuild 2.6.5-my.0 (dev)"、first_start 21ms；②非法共享目录 exit 1 "Cannot install
  into the shared Electron directory."（location.rs L70 逐字一致）、resolve Err 先于
  create_dir_all 零目录创建；③Browse/错误/取消代码路径双份审查一致（UI 实跑留 T13）；
  ④上游 opencode:// + ai.opencode.desktop 键三快照（前/装后/清理后）逐字节一致。
- **清理 + 环境事实（T13 必读）**：自定义目录卸载删除、cn.myopenbuild.desktop.dev 键移除；
  **用户预存 fork dev2 安装**（D:\Application\myopenbuild\dev2，快捷方式 2026-12-19 创建）
  的 myopenbuild:// scheme 被卸载删除后**已按基线恢复** `"D:\Application\myopenbuild\dev2\myopenbuild.exe" "%1"`
  （reviewer 注册表只读核实 + dev2 exe 存在）——**T13 安装器实跑必须快照 scheme 并在清理后
  恢复该基线值，绝不触碰 dev2 安装本体**；上游 OpenCode Electron/CLI 在任运行（端口 3084）。
  误触 GUI 事件（setup --version 落交互向导立即杀）无副作用（Welcome 页 Install 前不写盘）。
- **打包产物（T13 复用评估）**：D:\tmp\p2-t12-pkg 三产物 setup.exe 215,139,328 B
  （FileVersion 2.6.5-my.0 "myopenbuild Dev Setup"）+ tar.zst + zip；stage 已归档删除
  （package.ps1 L273）；payload 布局 zip 中央目录核实：myopenbuild-desktop.exe 363,520 B（thin）
  + .dll 205,587,456 B + myopenbuild-cli.exe 276,111,872 B + cli.version + i18n 44 语言
  (.txt+.spans) + notification-icon.png + LICENSE/THIRD_PARTY；package.ps1 L238 --version
  冒烟门过；**commit 定格后 HEAD 未变 → 产物即最终 HEAD 构建**（T13 若 desktop 代码不再变
  可直接复用；-StageOnly 可快速重 stage）。
- **验证（双份）**：cargo build -p opencode-rune-setup exit 0 零警告；desktop build 零新警告；
  brand check exit 0（3123 文件）；114 pass/0 fail；--version 横幅不变；Rule 8 全文件 ≤800。
- **reviewer 非阻塞观察**：任务文本"IFileOpenDialog 无新方法"句不准确（实有 GetResults/
  GetSelectedItems，installer 不调用）；Ok(None) 在 updated=false 不可达（防御 no-op）；
  Welcome footer 显初始路径无回退导航——均无实际影响。D11 独立静默重跑按允许条款跳过
  （保护 dev2 scheme，证据链完整）。
- **registry**：T12 surgical 子节已登记；my.3 pending 闭合；dev2 环境事实入库。

### Task 13 — APPROVE（spec review A1–E17 全 PASS，无修复项；Phase 2 出口闭合）

- **Commit**：`2794af984d` fix(brand): derive rust binary allowances from shipped bytes
  （仅 script/brand/shared.ts + shared.test.ts，+99/−5）。
- **复用评估**：`git diff 384a3f9ff2..b6ff068c52 -- packages/desktop` 为空 → T12 产物即最终
  HEAD 的 desktop 构建，未重复 12 分钟打包。zip 解包 == stage == tar.zst 载荷（reviewer 独立
  bsdtar）逐哈希一致；setup.exe 215,139,328 B SHA256 `bcada7c9…b1585`；安装内 exe
  `6dd146dc…fb5795` / dll `43b34cba…79a52a` / cli `e30df3ac…0cd3`。
- **二进制审计（核心）**：首轮 exe 零泄漏；dll 36 个 LEAK span = 9 base 豁免 + **27 未覆盖**。
  逐条溯源 27 处全为上游身份/共存/功能性上下文，**零 fork 自身缺陷** → 无需改源码重 build。
  `RUST_BINARY_ALLOWANCES` 填入 **23 条字面锚定正则**（无通配、全跨度覆盖、±160 窗口、每条
  溯源注释）：引擎 bundle×5（Browser/Office Engine 池连写）、Beta 共存 exe、Go 计划名池、
  Proxy realm+源码路径、Console+locale 后继、Free+provider、`X-OpenCode-Mcp-App` 功能头、
  官方 storage seed 英文文案×7、钉住 rev `rune-theme-opencode` git 依赖内嵌主题 JSON（fork
  自有 theme.json 已是 myopenbuild）、内置插件上游设计语言注释×4。TDD 先红（49 pass/2 fail）
  后绿；空表断言改锁步断言 + 正/负精度测试（11 条近似负例）。复审 **dll 27→0、exe 0**；
  池连写失界豁免最小化（仅覆盖实际失界跨度，reviewer 逐条字节定位核实零掩盖零冗余）。
- **门禁（implementer + reviewer 双份独立重跑，全 exit 0 逐项一致）**：guardrails 14/14；
  web.ps1 -Check（wasm + 时钟 1947 文件）；根 bun run check 35/35（警告集 68==68 Compare 空，
  全为未触碰 packages/ui 存量）；script/brand **117 pass**/409 expect；cargo build
  -p opencode-desktop 零新警告（11 条存量逐行一致）；源码 brand check 3123 文件 exit 0
  （弧 370→356→347→338→148→22→**0**）；rust.ts --check 30 常量同步。
- **静默实跑（implementer）**：/S 装 exit 0 + 横幅 "myopenbuild 2.6.5-my.0 (dev)" + 卸载键 +
  scheme + AUMID + toast CLSID + 开始菜单断言；卸载 exit 0 + 根删除 + fork 痕迹清除；
  **四项字节级比对 True**（dev2 scheme 恢复/上游 opencode:// 一致/HKCU Uninstall 整树/
  AUMID 整树）；默认根 `%LOCALAPPDATA%\Programs\cn.myopenbuild.desktop.dev`
  （**Programs 段**，rune-update mod.rs:266 源码核实——任务文本漏写，已修正）。
- **UI 实跑（控制器 UIA 驱动；ComputerUse cua-driver 不可用 → System.Windows.Automation
  替代裁定）**：12 截图 `D:\tmp\p2-t13-ui-01..12-*.png`。Welcome（品牌文案全中）→Directory→
  Browse 选择器（COM SetTitle 生效）→自定义根 `D:\tmp\p2-t13-ui`（content+footer 同步）→
  **非法路径双验证**（Documents "Unsafe install folder" + @opencodedesktop "Cannot install
  into the shared Electron directory."——错误显示/旧路径保留/不导航）→取消停留→Install→
  Done（"myopenbuild Dev is installed"）→Finish（**Launch 取消勾选**，避免非隔离 GUI 触碰
  dev2 共享数据目录；launch 接线已经 T12 代码审查证实）。**隔离启动已装 exe**：
  RUNE_DIRS_ROOT scratch + OPENCODE_DESKTOP_ISOLATED_SERVER=1，ALIVE_AT_25S=True、窗口
  'myopenbuild Dev' class=RuneWindow、notifications cn.myopenbuild.desktop.dev (Installed)、
  updater off scratch、插件 dormant（日志 p2-t13-ui-launch-err.txt），限时杀。
  UIA quirks 登记：选择器嵌套为 setup descendant Window；OK 须复合条件（Button+class=Button+
  auto=1，裸 auto=1 误中列表项）；Win32 GetDlgItem/WM_SETTEXT 对 DirectUI 无效。
- **卸载清理 + 恢复（控制器）**：installed exe `--uninstall --quiet` exit 0、根删除；
  延迟清扫助手两对（rune-uninstall-8288/1184.*）无运行进程、手动清理（上游 uninstall.rs:343
  下次卸载清扫设计）；dev2 scheme reg import **字节级恢复 MATCH=True**；opencode/uninstall/
  aumid 三树差异**全归因上游 OpenCode 自升级 2.4.6→2.6.7**（快照间隔发生：exe CreationTime
  2026-12-22 18:14:36；OpenCode.exe→opencode-desktop.exe、NSIS GUID 键→ai.opencode.desktop、
  AUMID 新增 CustomActivator 条目）——fork 写入面（cn.myopenbuild.desktop.dev/myopenbuild://）
  与变更键零交集；dev2 本体 + CLI 常驻服务（pid 10136，Roaming 路径）未触碰；HKLM 零 fork 键；
  @opencodedesktop 测试目录已删；数据目录不动。
- **三发现裁定**：①**卸载遮蔽**（lib.rs L532 `updater::apply::run_if_asked` 先于 L571 fork
  `install::run_if_asked`；上游 rune-update win-install 接管 --uninstall 仅收 --root/--quiet/
  --purge，fork install.rs 文档 --delete-data/--plan/--log 拒 exit 2 永不可达；现场助手
  rune-uninstall-* 命名确证上游路径；QuietUninstallString 实证 exit 0 + 清理干净 = Windows
  卸载契约完整）→ **Phase 3 updater 边界 residual，非阻塞**（reviewer D14 九层事实链裁定
  一致）；②默认根 Programs 段修正（上述）；③延迟清扫助手上游语义登记。
- **带外提交（审查窗口内，非控制器/子代理所为，推定用户并行会话手工工作）**：`d51a19e66a`
  fix: compile bundled CLI from source in build-installers workflow（20:21:26，仅
  .github/workflows/build-installers.yml +37/−10）：full checkout + setup-bun 复合动作
  （上游 d49d34e517 所有，存在核实）+ packages/cli headless `--skip-web-ui` 编译 +
  OPENCODE_RUNE_CLI_BIN staging + cygpath Windows 路径修正——**解决 fetch-cli registry 404
  transient**（fork npm 未发布）。裁定保留并登记；CI 在 Codeup 惰性，不影响出口门禁；
  reviewer E17 对受审提交本身判定 PASS 并如实披露 HEAD 前移。
- **reviewer**：fresh 只读会话（原子会话因服务器重启 error 终止后重派）；A1–E17 全 PASS；
  B4 23 条豁免逐条溯源表（类别/锚定跨度/指称判定）零掩盖；11 条源码溯源链（≥8 要求）；
  D12 静默轮 4 组 reg 快照 IDENTICAL + startmenu 增删净零；D13 现状 + 上游归因独立复核；
  全程只读未触注册表/仓库。
- **registry**：T13 surgical 子节登记；KEEP/brand tokens 追加 Rust 豁免表引用；residual
  追加（卸载遮蔽 Phase 3、延迟清扫、Programs 段）；merge-surface pin 重算（1315 文件/
  93 commits）；上游跟踪政策 desktop 合并指引；Phase 2 pending→处置表闭合；环境事实更新
  （上游已 Rune 化 2.6.7）；CI 门段追加 Phase 2 出口门。

#### Phase 3 交接简报（出口结果 + 范围 + 前置依赖）

**出口结果表（全绿）**：

| 门 | 结果 |
| --- | --- |
| 源码 brand check | exit 0，3123 文件（弧 370→0） |
| 二进制 brand audit | exe 0 泄漏；dll 27→0（23 条锚定豁免，零 fork 掩盖） |
| rust.ts --check | 30 常量同步 |
| guardrails.ps1 | 14/14 |
| web.ps1 -Check | wasm + 时钟 1947 文件无违规 |
| 根 bun run check | 35/35 任务，警告全存量 |
| script/brand 测试 | 117 pass / 0 fail |
| 最终 desktop build | exit 0 零新警告 |
| 静默装/卸 | exit 0 + 四项字节级注册表断言 True |
| UI 全流程 | 12 截图 + 非法路径/取消分支 + 隔离启动验证 |
| 共存 | dev2 scheme 字节级恢复；上游键零 fork 触碰（三树差异=上游自升级） |

**Phase 3 范围（设计 §4，权威 `docs/fork/rune-feed-contract.md`）**：

1. **feed 协议重写**：script/mb/feed.ts → rune_update AnomalyFeed unified API
   （`/update/api/{latest|dev}/desktop/myopenbuild?current=<v>`；manifest
   channel/name/distribution/version/sequence/metadata.targets{url,size,sha256,signature,
   patches}；target `windows-x64-zst` 优先/`windows-x64` zip 回退；sequence 单调防回滚；
   SemVer `2.6.5-my.N` prerelease 排序）；electron-updater `latest*.yml` 兼容 feed 退役。
2. **Ed25519 双模式信任（D3）**：未签名模式首发——`rune-update-sign keygen` fork 密钥对、
   feed 私钥签名、app 内嵌 fork 公钥（`TrustPolicy.ed25519_public_keys` +
   `SignatureMode::Required`）、`WindowsPublisherPolicy`/`MacTeamPolicy` Disabled；
   签名模式后补发布者/team 策略；两模式 fail-closed。**信任钉替换**（T4 边界留置）：
   MAC_SIGNING_TEAM "5NZ4Q7NXJ4"、EXPECTED_PUBLISHER "Anomaly Innovations, Inc
   https://anoma.ly/"、ACCEPTED_PUBLISHERS、TrustPolicy。
3. **is_unified_service**：service base `https://myopenbuild.com/update` 触发 unified API
   协议判定。
4. **引擎镜像**：script/mb 新增 engine.ts 子命令（拉上游引擎 feed+产物→验 sha256/签名→
   OSS `engines/<版本>/**` immutable 跨 app 共享→出引擎 feed）；URL 重写 OSS 直链；
   引擎版本跟随上游钉版（字节一致 → Anomaly 签名/钉照样验证通过）。
5. **ocpatch 差分/staged rollout**：首发不做（全量 .tar.zst 干净回退），登记后续优化。
6. **beta 退役**：plan.ts stable/dev 两形态（`v<up>-my.N`→stable、`v<up>-mbN`→dev）。
7. **卸载遮蔽 residual 裁定**（T13 D14）：对齐 fork install.rs 死代码/文档或调整 lib.rs
   分发顺序——Phase 3 updater 边界内决策。
8. **trying update-check URL docs↔brand UPDATE_BASE_URL 事实差对齐**（T9 residual）。
9. **CLI 更新链**：updater.ts 端点重放契约不变；npm 发布链（leaf→wrapper）不变。

**前置依赖**：

- 站点资产（Phase 4/5 部署）：myopenbuild.com/changelog.json（T9 whatsnew CHANGELOG_URL）+
  README/trying 下载 feed URL + `/update/api/*` feed 端点 + manifest.json。
- `rune-update-sign` 二进制：从钉版 rune crate 构建
  （`C:\Users\Administrator\.cargo\git\checkouts\rune-c9b805e9ed8a3730\0e644dd`），
  release.ts 调用；script/mb 保持零依赖。
- 钉版上游语义权威：`rune-update/src/`（apply.rs/win_install/uninstall.rs/registry.rs/
  mod.rs default_root）——信任/卸载/注册表语义以钉版源码为准。
- OSS bucket + 凭据（upload/verify 覆盖引擎对象）——**公开动作须用户确认**（Phase 5 边界）。
- Phase 4 构建前置（非 Phase 3 阻塞）：win-arm64 需 VS Installer MSVC ARM64 组件；
  Linux 构建需 WSL sudo（用户 paul）或 Docker daemon。
