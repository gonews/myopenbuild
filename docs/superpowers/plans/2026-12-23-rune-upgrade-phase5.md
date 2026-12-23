# Rune 升级 Phase 5 实施计划 — 真发版准备 + 验收（非公开准备先行，公开动作逐项确认）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. 控制器（主会话）负责侦察/裁定/记账/出口门；implementer subagent 负责长构建与 E2E（任务文本完整内联，绝不令 implementer 读本计划）。

**Goal:** 完成 Rune 迁移 Phase 5 的**非公开准备**（真实 my.1/my.2 stable 产物 + loopback 更新链 + 引擎/浏览器渲染验收 + npm 发布顺序干跑 + release.yml 裁定），并在任何公开/不可逆动作前停下，逐项交需求方确认。

**Architecture:** 两源架构（自建服务器 myopenbuild.com 承载站点+feed；阿里云 OSS 承载安装包+引擎 immutable）。桌面更新信任 = fork Ed25519 + Required + 单调 sequence；引擎信任 = 上游 Authenticode 发布者钉（两层独立）。真实发版程序见 `docs/fork/release-runbook.md`（权威）；feed 契约 `docs/fork/rune-feed-contract.md`；设计 §6 验收清单 `docs/superpowers/specs/2026-12-20-rune-upgrade-design.md`。

**Tech Stack:** Bun（钉版 packageManager）、Rust 1.99.1（cargo 仅在 rustup toolchain bin）、release-thin profile（thin exe + dll）、`script/mb/release.ts`（plan|feed|npm|npm-visible|upload|verify|engine-mirror）、`script/mb/e2e/{serve.ts,run-update-e2e.ps1,run-engine-e2e.ps1,assert-state.ts}`、rune-update-sign（pinned checkout）、UIA（浏览器面板）。

---

## 范围与授权边界（需求方已裁定）

- **跨平台 app 构建延期**（Phase 4 闭合裁定）：win-arm64 缺 MSVC ARM64 组件、linux 缺 WSL sudo 密码——**延期 Phase 5/后续**，不阻本计划。win-x64 全量实测；mac 无机器。
- **本计划只做非公开准备**（需求方授权）：真实产物构建、loopback 更新链、引擎/浏览器渲染验收、npm 干跑、release.yml 裁定、出口门 + 闭合。
- **公开/不可逆动作绝不自行执行**——每项执行前必须需求方逐项确认（见文末「公开动作门」）。控制器红线：绝不 push/推 tag/`--publish`/`merge -s ours main`/force-push/公开发版。

## 关键技术约束（侦察确证，implementer 必须遵守）

1. **feed URL 烘焙**：`features/updater/src/config.rs` `active_service_url()` = `debug_feed().unwrap_or(DEFAULT_SERVICE_URL)`；`DEFAULT_SERVICE_URL = opencode_brand::UPDATE_BASE_URL = "https://myopenbuild.com/update"`（`crates/brand/lib.rs` L13，生成物）。`debug_feed()` 在 `!cfg!(debug_assertions)` 返回 None → **release 构建忽略 `OPENCODE_RUNE_UPDATE_FEED`**。`rune_update::policy::opt_in_active`（pinned checkout `crates/rune-update/src/policy.rs` L72）：`OPENCODE_RUNE_ALLOW_HARNESS_UPDATES=1` 在任何构建启用 updater 运行，但注释明言「without altering feed URLs」→ release 仍用烘焙 URL。
   - **推论**：loopback 非公开排练**只能用 debug runner**（读 env feed override）→ 真实 release payload。真实 release→release stable 链（release my.1 _polls api/latest→my.2）需真实站点（公开， gated）。
2. **debug runner 消费 api/dev 且硬校验 envelope.channel**：debug runner build_channel=local → `feed_channel_for(_, "local")` = "dev"（catch-all）→ poll `/update/api/dev/desktop/myopenbuild`。**T2 首跑实证：rune-update anomaly.rs parse_unified_body（L217-224）硬校验 envelope.channel 须等于 feed_channel 或 wire 别名，无运行时 override；签名覆盖 channel 字段不可改 → stable feed（channel=latest）镜像到 api/dev 仍被拒（"wrong channel in unified manifest"）。镜像方案不可行。** 排练口径改用 **dev 练习 tag（v2.6.5-mb3）对同一真实 my.2 payload 字节生 dev feed**，debug runner 自然消费；stable feed 生成能力由 Step 1 独立验证。
3. **stable 构建 channel**：runbook L57 `OPENCODE_RUNE_BUILD_CHANNEL=latest`（web.ps1 L136 / releasing.md L67 确证 latest→stable 规范化）；banner 报 `myopenbuild 2.6.5-my.N (latest)`（runbook L59；**T1 实证为准**，package.ps1 内置 --version 冒烟）。
4. **浏览器渲染 §6.5**：isolated server `sidecar/mod.rs` L680 `!packaged && flag(OPENCODE_DESKTOP_ISOLATED_SERVER)`（debug-only）+ 固定端口 3084（0x0c0c，L741）。dev2（pid 10136）占 3084 → 真实会话页面渲染受阻。`run-engine-e2e.ps1` 已含 office headless（--office-check）+ 浏览器面板 UIA（Ctrl+Alt+B）+ 截图，验引擎 install + Authenticode；**真实会话页面渲染**若受阻则升级需求方（临时停 dev2 或接受 install+截图证据）。
5. **plan.ts channel**：`v2.6.5-my.N`→stable/npmTag latest/publishNpm=true；`v2.6.5-mbN`→dev/npmTag dev/publishNpm=false。feed wire stable→latest。
6. **sequence 政策**（release.ts L151-155）：显式 `--sequence`（正整数且 > 已发布）> `--prev-manifest` sequence+1 > 首发 1。回滚守卫只对比 `--prev-manifest`。

## 环境（每个 shell 都要设）

```pwsh
$env:PATH = "D:\Application\nvm\v24.22.3\node_modules\bun\bin;C:\Users\Administrator\.rustup\toolchains\1.99.1-x86_64-pc-windows-msvc\bin;" + $env:PATH
$env:TEMP="D:\tmp"; $env:TMP="D:\tmp"; $env:TAR_OPTIONS="--force-local"
$env:MB_RUNE_UPDATE_SIGN="C:\Users\Administrator\.cargo\git\checkouts\rune-c9b805e9ed8a3730\0e644dd\target\debug\rune-update-sign.exe"
```
- Git Bash 显式路径 `C:\Program Files\Git\bin\bash.exe`（裸 bash 落 WSL，绝不用）。
- 种子 `%USERPROFILE%\.myopenbuild\update-signing-seed.b64`（已确证存在；**绝不打印/入库**）。
- cargo cwd=packages/desktop；测试仅从包目录（根有 do-not-run-tests-from-root 守卫）；长构建 background:true 不 poll。

## 红线（绝对）

绝不 push/推 tag/`--publish`/`merge -s ours main`/force-push/公开发版；绝不触 dev2（pid 10136）/真实客户端（pid 12116）；除隔离 E2E（run-update-e2e/run-engine-e2e 的 scratch runner）外绝不启动 GUI；种子绝不打印/入库；入库代码禁个人路径字面量；构建产物在 D:\tmp 绝不入库；set-crate-version 改的 Cargo.toml/Cargo.lock 构建后必须还原（"never committed"）；构建重写 bun.lock → 提交前 `git checkout -- bun.lock`；desktop Rust 零自动化测试；guardrails 仅出口跑；生成物绝不手改。

## 外部并行会话（共享分支）

本分支有外部并行 actor 活跃提交/推送（Phase 4：`48d2919aa4` brand/gateway、`56debd2e9f` 提交控制器 engine.ts 修复、`35e1a66137` 提交控制器勾选）。HEAD==github/rune-upgrade 时外部已推。视为链中预期部分，不 revert；控制器自己绝不 push；外部提交计入 merge-surface（T6 重算）；出口门须覆盖外部改动。commit 前后查 git status，只 commit 本任务改动。

## 文件结构（本计划触碰）

| 文件 | 责任 | 任务 |
| --- | --- | --- |
| `docs/fork/CHANGELOG-my.md` | 加 v2.6.5-my.1/my.2 真实小节（feed 硬门） | T1 |
| `script/mb/e2e/run-update-e2e.ps1` | 扩展 -PrevManifest + banner 由 payload 版本推导 + 失败清理（try/finally）；dev 练习 tag 承载真实 stable payload | T2 |
| `docs/fork/release-runbook.md` | 补 Phase 4 T6 实测记录 + Phase 5 实测记录 | T6 |
| `docs/fork/registry.md` | Phase 5 dispositions + residuals + merge-surface 重算 + 公开动作门 | T6 |
| `.github/workflows/release.yml` | verify-windows unsigned 裁定（推荐保持惰性延期） | T4 |
| `docs/superpowers/plans/2026-12-23-rune-upgrade-phase5.md` | 本计划勾选 + 执行记录 | 各任务 |

产物/证据（D:\tmp，不入库）：`p5-my1-pkg`/`p5-my2-pkg`（真实产物）、`p5-feed-my1`/`p5-feed-my2`（真实 feed）、`p5-update-e2e`（更新链证据）、`p5-engine-e2e`（引擎/浏览器证据）、`p5-evidence`（汇总）。

---

## Task 1: 真实 my.1 + my.2 stable 构建（win-x64）+ CHANGELOG 小节

**Files:**
- Modify: `docs/fork/CHANGELOG-my.md`（顶部加 my.1/my.2 小节）
- 产物: `D:\tmp\p5-my1-pkg`、`D:\tmp\p5-my2-pkg`（release-thin win-x64）

**背景:** 设计 §6.5 item 5 需真实 my.1→my.2 更新链。my.1=安装基线（prev-manifest seq1 源），my.2=更新 payload。两者均真实 stable release 产物（非 fixture）。channel latest（runbook L57），banner "(latest)"（实证为准）。`OPENCODE_RUNE_BUNDLE_CLI=0` 跳过 CLI bundle（排练简化；真实公开发版含 CLI bundle 是单独构建步骤，登记公开门）。

- [x] **Step 1: 加 CHANGELOG my.1/my.2 真实小节**（my.2 在上 my.1 次之，均 mb2 前，硬约定格式）

在 `docs/fork/CHANGELOG-my.md` 顶部版本区（现有 `## v2.6.5-mb2` 之前）插入两节（my.2 在 my.1 前，新版在上）：
```markdown
## v2.6.5-my.2 — 2026-12-23

### Highlights

- **更新链验收**: Phase 5 真实 my.1→my.2 更新链排练版（loopback，不发布）。

## v2.6.5-my.1 — 2026-12-23

### Highlights

- **Rune 首发基线**: myopenbuild Rune 化首个 stable 基线版（Phase 5 验收排练，不发布）。
```
（格式硬约定 `## v<版本> — <日期>` + `### Highlights` + `- **标题**: 描述`；其余不动。）

- [x] **Step 2: 构建 my.1（release-thin，长构建 background）**（8m19s EXIT=0，三产物，banner=myopenbuild 2.6.5-my.1 (latest) 实证，BUNDLE_CLI=0）

cwd=**packages/desktop**。先设 crate 版本（Git Bash 显式）：
```pwsh
& "C:\Program Files\Git\bin\bash.exe" apps/desktop/scripts/set-crate-version.sh "$PWD" "2.6.5-my.1"
```
构建（**background:true + timeout 1800000，等通知不 poll**）：
```pwsh
$env:OPENCODE_RUNE_BUILD_CHANNEL="latest"; $env:OPENCODE_RUNE_VERSION="2.6.5-my.1"; $env:OPENCODE_RUNE_BUNDLE_CLI="0"
pwsh apps/installer/scripts/package.ps1 -Out D:\tmp\p5-my1-pkg -Arch x64 -Profile release-thin -NoPgo
```
package.ps1 内置 --version 冒烟必须报 `myopenbuild 2.6.5-my.1 (latest)`（**实证 banner channel 串**；若与 runbook "(latest)" 不符，读 package.ps1 channel 规范化定位，如实记录，不盲改）。
产物：`myopenbuild-2.6.5-my.1-windows-x64.{tar.zst,zip,-setup.exe}`。

- [x] **Step 3: 还原 my.1 构建戳 + 构建 my.2**（my.2 8m04s EXIT=0，banner (latest)，构建戳还原 0.0.1，bun.lock 未改）

repo root 还原构建期戳：
```pwsh
git checkout -- packages/desktop/apps/desktop/Cargo.toml packages/desktop/Cargo.lock
```
cwd=packages/desktop 设 my.2 版本 + 构建（同 Step 2，version=2.6.5-my.2，Out=D:\tmp\p5-my2-pkg，background）：
```pwsh
& "C:\Program Files\Git\bin\bash.exe" apps/desktop/scripts/set-crate-version.sh "$PWD" "2.6.5-my.2"
$env:OPENCODE_RUNE_BUILD_CHANNEL="latest"; $env:OPENCODE_RUNE_VERSION="2.6.5-my.2"; $env:OPENCODE_RUNE_BUNDLE_CLI="0"
pwsh apps/installer/scripts/package.ps1 -Out D:\tmp\p5-my2-pkg -Arch x64 -Profile release-thin -NoPgo
```
banner `myopenbuild 2.6.5-my.2 (latest)`。构建后还原戳（同前）+ `git checkout -- bun.lock`（若被改）。

- [x] **Step 4: 证据 + commit**（D:\tmp\p5-evidence my1/my2-build/version/unpack；commit 110f873753 仅 CHANGELOG +12）

证据 `D:\tmp\p5-evidence\`：两产物清单（Get-ChildItem）+ sha256 + --version 串 + 构建耗时。
commit（**只 CHANGELOG**）：
```pwsh
git add docs/fork/CHANGELOG-my.md
git commit -m "docs(fork): add v2.6.5-my.1 and my.2 sections for phase 5 rehearsal"
```
自查：git status 只 CHANGELOG（+外部 .bun-cache 未触）；Cargo.toml/Cargo.lock/bun.lock 还原；无个人路径/种子入库。

**汇报:** 状态 DONE/BLOCKED；两产物清单+sha256+banner 实证；构建耗时；CHANGELOG commit hash；构建戳还原确认；红线遵守。

---

## Task 2: 真实 my.1→my.2 loopback 更新链（debug runner → 真实 my.2）

**Files:**
- Modify: `script/mb/e2e/run-update-e2e.ps1`（-PrevManifest + payload 推导 banner + 失败清理）
- Modify: `docs/fork/CHANGELOG-my.md`（mb3 排练夹具小节）
- 证据: `D:\tmp\p5-update-e2e`

**背景:** 约束 1/2：debug runner（local channel）poll api/dev 且硬校验 envelope.channel=dev（T2 首跑实证，镜像方案否决）。故排练 = debug runner → **dev 练习 tag v2.6.5-mb3 feed 承载真实 my.2 stable payload 字节**（identity 硬链接改名，sha256 不变）。my.1 stable feed（seq1）作 prev-manifest → mb3 feed seq2（单调守卫；nextSequence 只读顶层 .sequence，channel 无关）。真实 release→release stable 链需真实站点（公开门）。

- [x] **Step 1: 生成真实 my.1 feed（seq1）+ my.2 feed（seq2，prev=my.1）**（my.1 seq1/my.2 seq2，channel=latest，Ed25519×3，sha256 匹配 T1 产物；证据 step1-feed-verification.txt + 两 envelope JSON）

repo root：
```pwsh
# my.1 首发 feed（seq1）
bun script/mb/release.ts feed --tag v2.6.5-my.1 --out D:\tmp\p5-feed-my1 --desktop D:\tmp\p5-my1-pkg --key-file "$env:USERPROFILE\.myopenbuild\update-signing-seed.b64" --binary-origin http://127.0.0.1:47993
# my.2 feed（seq2，prev-manifest=my.1 desktop feed envelope → 单调守卫 seq2>seq1）
bun script/mb/release.ts feed --tag v2.6.5-my.2 --out D:\tmp\p5-feed-my2 --desktop D:\tmp\p5-my2-pkg --key-file "$env:USERPROFILE\.myopenbuild\update-signing-seed.b64" --binary-origin http://127.0.0.1:47993 --prev-manifest D:\tmp\p5-feed-my1\update\api\latest\desktop\myopenbuild
```
确证：my.1 feed `update/api/latest/desktop/myopenbuild` 顶层 sequence=1；my.2 sequence=2；Ed25519 签名；sha256 匹配产物。
**关键（侦察确证）：`--prev-manifest` 须指 desktop feed envelope（UnifiedManifest，顶层 `sequence` 字段，feed.ts L73-86/L117-125），绝非 manifest.json（后者 channels.{channel} 无顶层 sequence → nextSequence 得 NaN）。** stable wire=latest → 路径 `update/api/latest/desktop/myopenbuild`。

- [x] **Step 2: 修订 run-update-e2e.ps1（-PrevManifest + payload 推导 banner + 失败清理）**（删 -Channel/镜像；banner payload 推导；try/finally 失败清理；trust 正则+wrong channel；CHANGELOG mb3 小节；dev 默认逐字等价，Parser 检查通过）

**修订裁定（T2 首跑失败后）：** 原 -Channel/stable→dev 镜像设计被 rune-update 硬 channel 校验否决（anomaly.rs L217-224：envelope.channel 须等于 feed_channel 或 wire 别名；签名覆盖 channel 不可改；无运行时 override）。删除 -Channel 与镜像块。
- param 保留 `[string]$PrevManifest = ""`；feed 命令若 `$PrevManifest` 非空追加 `--prev-manifest $PrevManifest`（空 splat，dev 默认逐字不变）。
- **banner suffix 由 payload 自身版本推导**（banner channel 是 payload 构建属性，非 feed tag 属性）：`$suffix = if ($payloadVersion -match '-my\.\d+$') { "latest" } else { "dev" }`；`$expected = "myopenbuild $payloadVersion ($suffix)"`。
- site-log 断言保持 dev 路径（debug runner 恒 poll dev）：`GET /update/api/dev/desktop/myopenbuild\?current=` + `GET /releases/$version/myopenbuild-$version-windows-x64\.tar\.zst`（$version 来自 -Tag）。
- **失败清理（真实失败模式修复）**：首跑 throw 后孤儿 runner+site 残留 3+ 小时（控制器手动清理）。site/runner 启动后主体包 try/finally，finally 杀 runner（若存活）+site；失败保留 scratch 作证据，只杀进程。
- 注释记录硬 channel 约束 + dev 练习 tag 排练口径。
- **CHANGELOG mb3 小节**（release.ts feed L185-186 硬性要求 tag 有小节）：my.1 之后 mb2 之前插入 `## v2.6.5-mb3 — 2026-12-23` + Highlights「更新链排练夹具」（与 mb1/mb2 排练标签先例一致）。
**绝不改 Phase 3 dev 路径行为**（mbN tag + mbN payload 时逐字等价）。

- [x] **Step 3: 跑真实 my.1→my.2 更新链（dev 练习 tag 承载，background 等通知）**（E2E PASS：ready=mb3，banner=myopenbuild 2.6.5-my.2 (latest)，dev seq=2 digest=真实 my.2 sha256，site dev GET+mb3 payload GET，0 信任错误；本次无 3084 噪声，isolated server 正常）

debug runner：`packages/desktop/target/debug/opencode-desktop.exe`（已确证存在）。
```pwsh
pwsh script/mb/e2e/run-update-e2e.ps1 -Artifacts D:\tmp\p5-my2-pkg -SignBin $env:MB_RUNE_UPDATE_SIGN -Runner "D:\Workspace\myopenbuild-client\packages\desktop\target\debug\opencode-desktop.exe" -Tag v2.6.5-mb3 -PrevManifest D:\tmp\p5-feed-my1\update\api\latest\desktop\myopenbuild -Port 47993 -Keep
```
**排练口径（首跑失败后裁定）:** debug runner 硬拒 channel=latest envelope（签名覆盖不可改，无 override）→ 用 dev 练习 tag v2.6.5-mb3 对同一真实 my.2 payload 生 dev feed（identity 硬链接改名 mb3，字节/sha256 不动）。sequence 链保持 my.1(1)→my.2(2)：--prev-manifest 指 my.1 stable envelope（nextSequence 只读顶层 .sequence）；runner scratch dev channel 状态为空 → 接受 2。harness 内部自生 feed，-PrevManifest 传入让其带 seq2。
预期：ready=2.6.5-mb3→apply swap→真实 my.2 thin exe+dll 落地；banner=`myopenbuild 2.6.5-my.2 (latest)`（payload 推导）；sequence state dev=2；site.log dev manifest GET（current=0.0.1）+ `/releases/2.6.5-mb3/myopenbuild-2.6.5-mb3-windows-x64.tar.zst` GET；stderr 无 untrusted/verification failed/wrong channel。
**3084 端口冲突（dev2 占）预期良性**；若 isolated server 完全起不来致失败，读 runner.stderr.log 定位。**若失败，读原文系统调试，不盲改；BLOCKED 带细节。**

- [x] **Step 4: 证据归档 + commit**（D:\tmp\p5-update-e2e 全量证据+failed-stable-mirror+rehearsal-caliber.md；commit 0cc401c25b harness + d0300502a4 CHANGELOG mb3）

证据复制 `D:\tmp\p5-update-e2e\`：state-ready.json/state-final.json（sequence）+ site.log + runner.stderr.log + banner 输出 + harness scratch 路径 + 排练口径说明。
commit（两个）：
```pwsh
git add script/mb/e2e/run-update-e2e.ps1
git commit -m "feat(mb): derive update e2e banner from payload and clean up on failure"
git add docs/fork/CHANGELOG-my.md
git commit -m "docs(fork): add v2.6.5-mb3 rehearsal fixture section"
```
自查：dev 默认行为不变；无个人路径入库（harness 路径全参数化）；红线遵守（scratch runner 隔离，未触 dev2/真实客户端）。

**汇报:** 状态；my.1/my.2 feed sequence（1/2）+ 签名；harness 扩展 diff 摘要；更新链 PASS（banner/sequence/site GET/无信任错误）；证据路径；commit hash；自审偏离。

---

## Task 3: 引擎 E2E + 浏览器渲染 §6.5 验收/调查

**Files:**
- 证据: `D:\tmp\p5-engine-e2e`
- 可能 Modify: `docs/fork/registry.md`（渲染裁定，控制器 T6 统一落）

**背景:** 设计 §6.5 item 5：浏览器首开从 OSS 镜像拉 CEF、验签通过、**页面渲染**；Office 同理。`run-engine-e2e.ps1` 已含 office headless（--office-check 渲染 docx）+ 浏览器面板 UIA（Ctrl+Alt+B→engine install→截图）。约束 4：isolated server debug-only + 固定 3084（**T3 实证修正：占用者=外部安装版 opencode service pid 21444，非 dev2**；dev2 跑自有端口）→ scratch 无 live server → 真实会话页面渲染受阻（升级用户）。

- [x] **Step 1: 跑引擎 E2E（真实镜像引擎，background 等通知）**（OFFICE PASS opened:1 pages 1295ms exit0；BROWSER 安装 PASS 158.0.7.69 8.16s 无 distrust；4 tarball sha256 逐一匹配；安装由启动预取触发非开面板；无显式 3084 行，表现为 isolated service retry）

确证 debug runner 路径（同 T2）。repo root：
```pwsh
pwsh script/mb/e2e/run-engine-e2e.ps1 -Runner <debug exe> -Port 47991 -Channel dev -Platforms windows-x64 -Keep
```
预期：engine-mirror 真实下载（browser 158.0.7-69 + office 0.5.1-11，流式修复版）；office headless `opened:` exit 0（OFFICE E2E PASS）；浏览器面板 engine install（*.exe 落地）+ 截图 browser-pane.png（BROWSER E2E PASS）。
**3084 冲突是预期良性噪声**（dev2 占）；若 isolated server 因 3084 完全无法启动致 E2E 失败，读 stderr 定位，如实记录。

- [x] **Step 2: 浏览器页面渲染可行性调查（§6.5 必验）**（结论=受阻升级；**用户裁定 B**：接受 install+sha256+Authenticode+office 渲染闭合非公开阶段；浏览器真实页面渲染登记残留门=公开前真实会话手动必验）

读 browser-pane 渲染路径（`crates/browser-pane`）+ 截图证据：面板是否渲染了真实页面（CEF 内容）还是仅 install 占位。确认真实会话页面渲染是否需 background service 会话创建（受 3084/dev2 阻）。
- 若截图已含真实页面渲染（CEF 内容可见）→ §6.5 渲染证据成立，记录。
- 若仅 install 占位/需真实会话而 3084 受阻 → **升级需求方**：临时停 dev2 跑真实会话渲染，或接受 install+Authenticode+截图证据闭合（渲染留真实会话手动必验）。**绝不自行杀 dev2。**

- [x] **Step 3: 证据归档 + 汇报（无 commit，控制器 T6 记账）**（D:\tmp\p5-engine-e2e 全量+渲染可行性结论.md；scratch aeadf1f9 -Keep；保护进程存活/47991 释放/0 引擎残留确证；无 commit）

证据 `D:\tmp\p5-engine-e2e\`：office.stdout.log + browser-pane.png + browser.stderr.log + site.log + engine-mirror targets/sha256 + 渲染可行性结论。
**汇报:** 状态；OFFICE/BROWSER E2E 结果；引擎 targets/sha256；**页面渲染结论**（真实渲染成立 / 受阻升级，带 3084/dev2 细节）；证据路径；红线遵守。

---

## Task 4: release.yml verify-windows unsigned 裁定（控制器）

**Files:**
- 可能 Modify: `.github/workflows/release.yml`（若裁定适配）
- Modify: `docs/fork/registry.md`（裁定落盘，T6 统一）

**背景:** Phase 4 T4 裁定延期（Codeup origin，`.github/workflows` 惰性；真实路径 runbook+Flow）。适配点位已登记：L1118 EXPECTED_PUBLISHER 读取、L1122-1123 产物名 `opencode-desktop-win-*`→`myopenbuild-<ver>-windows-*`、L1135-1139 Authenticode→Ed25519 feed 签名验证、L1142-1143 版本串 `opencode-rune …`→`myopenbuild <ver> (<channel>)`。

- [x] **Step 1: 裁定（推荐保持惰性延期）**（控制器裁定：保持延期，不改 release.yml；Codeup 惰性，无 GitHub runner 可验证；EXPECTED_PUBLISHER/ACCEPTED_PUBLISHERS 保留；适配点位已登记备需）

**推荐：保持延期，不做 unsigned 大改。** 理由：fork origin=Codeup，GitHub release.yml 惰性；真实发版走 runbook+Flow gates；无 GitHub runner 可验证适配（改了无法测，风险>收益）。EXPECTED_PUBLISHER 保留（desktop trust 已 Ed25519，windows.rs 仅惰性消费）；ACCEPTED_PUBLISHERS 保留（引擎 Authenticode 信任）。
**若需求方要 GitHub releases 作备份**→按登记点位适配 verify-windows（Ed25519 feed 签名替代 Authenticode），但须注明无 runner 验证、仅静态正确。
裁定落 registry（T6）。**默认不改动 release.yml**（除非需求方明确要求适配）。

---

## Task 5: npm 发布顺序干跑 + CLI 自更新调查（控制器）

**Files:**
- 证据: `D:\tmp\p5-evidence\npm-dry.log`
- 可能 Modify: `docs/fork/registry.md`（CLI 自更新结论，T6）

**背景:** 设计 §6.5 item 6：npm 发布顺序干跑+真发；item 5：CLI 自更新同源。release.ts npm 默认 dry（不 --publish）。

- [x] **Step 1: npm 发布顺序干跑（不 --publish）**（EXIT=0，13 包=12 leaf+wrapper myopenbuild，dist-tag latest，顺序 leaf→轮询可见→wrapper；**dist/npm 陈旧 2.5.1-my.1 非 2.6.5-my.1，npm 工具不做版本守卫**）

repo root：
```pwsh
bun script/mb/release.ts npm --tag v2.6.5-my.1 2>&1 | Tee-Object D:\tmp\p5-evidence\npm-dry.log
```
预期：channel stable→publishNpm=true；干跑列发布顺序（leaf→轮询可见→wrapper，release.ts L204+）；**绝不 --publish**。若 dist/npm 无 tarball（未跑 pack.ts），干跑应如实报缺产物或跳过——记录干跑口径（真实 npm 发布需先 cli build+pack，登记公开门）。

- [x] **Step 2: CLI 自更新机制调查（§6.5 同源）**（同源确证：updater.ts L325 Brand.updateAPIBaseURL + channel/cli/npm feed；交付经 npm registry 信任非桌面 OSS+Ed25519；OPENCODE_LOCAL 跳过；真实验收需 npm publish+站点 CLI feed 公开门）

读 `packages/cli/src/services/updater.ts`（CLI 自更新）确证与桌面同源（同 feed/信任/sequence）。记录 CLI 自更新是否需独立验收（真实 CLI 产物 + npm 发布，公开门）。**非公开阶段只调查记录，不真发。**

- [x] **Step 3: 汇报（无 commit，控制器 T6 记账）**（见执行记录 T4/T5）

---

## Task 6: Phase 5 出口门 + 闭合 + 公开动作门（控制器）

**Files:**
- Modify: `docs/fork/registry.md`（Phase 5 dispositions + residuals + merge-surface + 公开动作门）
- Modify: `docs/fork/release-runbook.md`（补 Phase 4 T6 + Phase 5 实测记录）
- Modify: 本计划（勾选 + 执行记录 + 闭合）

- [x] **Step 1: 出口门（对当前 HEAD 重基线，含外部改动）**（全绿：mb 28 / brand 118 / rust.ts 30 strings+1 byte arrays / brand check 3123 files / 根 check 35/35 FULL TURBO / guardrails 14/14 94.8s；与 Phase 4 基线无漂移；日志 D:\tmp\p5-evidence\exit-gates.log）

```pwsh
Push-Location script/mb; bun test; Pop-Location          # mb 28
Push-Location script/brand; bun test; Pop-Location       # brand 118
bun script/brand/rust.ts --check                         # 30 strings + 1 byte arrays
bun script/brand/check.ts                                # EXIT=0
bun run check                                            # 根门 35/35
# guardrails（cwd=packages/desktop，cargo PATH 前置，仅出口跑）
pwsh scripts/guardrails.ps1                              # 14/14
```
**重基线**：不假设 Phase 4 数值；外部 brand/gateway 改动可能移基线，实跑确证。harness 扩展（T2）须 mb 测试仍绿（e2e 脚本无单测，确证 dev 默认行为不变）。

- [x] **Step 2: merge-surface 重算 + registry 闭合**（1358 文件 1279M+48A+30D+1R / 25717 ins / 150 commits at gate HEAD 21cc5127d7，闭合+1=151；vs Phase 4 gate HEAD +1 路径/+12 commits；registry Phase 5 dispositions+residuals+公开动作门+第五代 pin 落盘）

```pwsh
git rev-list --count v2.6.5..HEAD
git diff v2.6.5..HEAD --shortstat
git diff v2.6.5..HEAD --name-status | ForEach-Object { $_.Substring(0,1) } | Group-Object
```
registry：Phase 5 dispositions（T1–T5 + 渲染裁定 + release.yml 裁定 + npm/CLI 结论）+ Phase 5 residuals（跨平台延期、ICP/服务器前置、真实会话渲染若受阻、CLI bundle 真实构建）+ merge-surface pin history 第五代 + github 镜像状态 + **公开动作门清单**。

- [x] **Step 3: runbook 实测记录补记**（Phase 4 T6 实测 build 13m21s/feed seq1/engine-mirror/upload-dry 8 键/verify 本地 PASS + Phase 5 T1–T5 实测全补）

`docs/fork/release-runbook.md` L120-122 占位补 Phase 4 T6 实测（build 13m21s/feed seq1/engine-mirror/upload-dry 8 键/verify 本地 PASS）+ Phase 5 实测（my.1/my.2 build banner/更新链 seq2/引擎 E2E/渲染结论/npm 干跑）。

- [x] **Step 4: 计划闭合 commit**（plan+registry+runbook 单 commit「docs: close phase 5 non-public prep and register public-action gate」；不 amend——外部并行会话可能随时 push，避免改写已推提交）

勾选全勾 + 执行记录 + 闭合摘要。commit（plan+registry+runbook）：
```pwsh
git add docs/superpowers/plans/2026-12-23-rune-upgrade-phase5.md docs/fork/registry.md docs/fork/release-runbook.md
git commit -m "docs: close phase 5 non-public prep and register public-action gate"
```
（若闭合 commit 未推可 amend 纳入遗漏勾选；已推则新 commit。）

- [x] **Step 5: 升级需求方——公开动作门（逐项确认）**（清单已呈现用户；每项执行前须逐项明确确认；前置 ICP/服务器/RAM/npm 登录/站点仓 + 跨平台环境 + 渲染手动必验）

非公开准备完成后停下，向需求方呈现公开动作门清单（每项须明确确认才执行）+ 环境/ICP 前置。见下「公开动作门」。

---

## 公开动作门（绝不自行执行；每项需求方逐项确认）

**前置（需求方动作）:**
- myopenbuild.com **ICP 备案 + 自建服务器搭建**（端到端验收前置；在此之前真实发布只验「OSS 二进制可达 + feed 内容正确」）。
- 发版 RAM 凭据（OSS_AK_ID/SECRET + MB_OSSUTIL）、npm 登录、站点仓可达。
- 跨平台：win-arm64 MSVC ARM64 组件、linux WSL sudo 密码（延期项，需求方方便时补）。
- 浏览器真实会话渲染若 Phase 5 受阻：临时停 dev2 或接受 install+截图证据。

**公开/不可逆动作（顺序即语义，每项执行前必须需求方确认）:**
1. **OSS upload --publish**：`OSS_AK_ID=… OSS_AK_SECRET=… MB_OSSUTIL=… bun script/mb/release.ts upload --out <feed> --publish`（真实产物→OSS immutable，不可删改）。
2. **npm --publish**：`bun script/mb/release.ts npm --tag v2.6.5-my.1 --publish`（leaf→轮询可见→wrapper；需先 cli build+pack；72h unpublish 窗口）。
3. **站点部署**：cp feed-out/manifest.json+changelog.json+update/* → 站点仓 public/（拷 update/ **内容**非目录本身）→ bun run build → rsync/scp 整站上自建服务器（no-cache feed）。
4. **推真实 tag**：`git tag -a v2.6.5-my.1 -m "…" && git push origin v2.6.5-my.1`（触发 Flow gates 纯校验）。
5. **verify 真实**：`release.ts verify --tag … --site-origin https://myopenbuild.com`（站点上线后）。
6. **D6 history join**：`merge -s ours main`（公开不可逆历史改写）。
7. **force-push github 镜像**（如需）。
8. **公开发版公告**。

**真实 release→release stable 更新链**（release my.1 polls api/latest→my.2）需真实站点 feed 到位（公开动作 1+3 后），是非公开 loopback 排练无法覆盖的最终验收。

---

## Phase 5 执行记录（控制器）

### T1 真实 my.1/my.2 stable 构建（spec review PASS）
- commit `110f873753`（仅 CHANGELOG +12，my.2 在上 my.1 次之均 mb2 前）。
- 两构建 release-thin -NoPgo channel latest BUNDLE_CLI=0：my.1 8m19s（cargo 7m56s）/ my.2 8m04s（cargo 7m44s），均 EXIT=0。
- **banner 实证 `(latest)`**（双重取证：package.ps1 内置冒烟 + 解包 tar.zst headless 运行）：myopenbuild 2.6.5-my.1 (latest) / my.2 (latest)，与 runbook L59 一致 → T2 断言据此。
- 产物 sha256：my.1 tar.zst `632a49c9…`/zip `01067bfd…`/setup `031b5bd8…`；my.2 tar.zst `840426d7…`/zip `8f07f52e…`/setup `f10bacae…`（字节见证据）。
- 构建戳 Cargo.toml/Cargo.lock 两次均还原 0.0.1，bun.lock 全程未改；产物 D:\tmp\p5-my1-pkg/p5-my2-pkg 不入库；证据 D:\tmp\p5-evidence（my1/my2-build/version/unpack）。
- 红线遵守：未 push/推 tag/--publish，未触 dev2/真实客户端，仅 headless --version。

### T2 首跑失败与修订裁定（channel 硬校验）
- **首跑（-Tag v2.6.5-my.2 -Channel stable + latest→dev 镜像）失败**：runner.stderr 反复 `updater: check failed: wrong channel in unified manifest: expected dev (or dev), got latest`。根因确证：pinned rune-update `crates/rune-update/src/feed/anomaly.rs` L217-224 parse_unified_body 硬校验 envelope.channel ∈ {feed_channel, wire 别名}，无运行时 env override；Ed25519 签名覆盖 channel 字段不可改。**镜像方案根本不可行，否决。**
- **孤儿进程事故**：harness 180s ready 超时 throw 后不清理，scratch runner（pid 5568）+ site（pid 16148）残留 3+ 小时持续 poll。控制器清理（仅 scratch 路径进程；dev2 10136/真实客户端 12116 验证未触），端口释放。→ harness 修订加 try/finally 失败清理（真实失败模式修复）。
- **修订裁定**：dev 练习 tag v2.6.5-mb3 承载真实 my.2 payload 字节（identity 硬链接改名，sha256 840426d7… 不变）；--prev-manifest 仍指 my.1 stable envelope（seq1→2，nextSequence channel 无关）；banner suffix 由 payloadVersion 推导（-my.N→latest）；删 -Channel/镜像。stable feed 生成能力 Step 1 已独立验证（seq1/2 + Ed25519×3 + sha256 匹配）。真实 stable→stable 链需真实站点（公开门，结论不变）。
- 失败 scratch 保留：D:\tmp\mb-update-e2e-b6f6f78f798f42b3bd451b3107883e31（site.log/runner.stderr.log 作证据）。

### T2 修订版 E2E PASS（spec review PASS）
- commit `0cc401c25b`（harness +94/−75）+ `d0300502a4`（CHANGELOG mb3）。scratch `D:\tmp\mb-update-e2e-0f144991984a46068b2604390e0fc189`（-Keep）。
- feed：api/dev 3 targets，sequence=2 channel=dev version=2.6.5-mb3（prev=my.1 stable envelope seq1）。
- ready=2.6.5-mb3 → apply swap → banner `myopenbuild 2.6.5-my.2 (latest)`（thin exe 独立复核）。state-final：dev last_sequence=2，last_digest=sha256:840426d7…cc2d（真实 my.2 tar.zst）；stagedBundle thin exe 363520B + dll 205726720B。
- site.log：dev manifest GET（current=0.0.1）+ /releases/2.6.5-mb3/…tar.zst GET 均 200。stderr 信任错误 0。本次无 3084 噪声（isolated server 正常起停）。
- 额外清理：首跑遗留 2 个 scratch-scoped opencode-pty daemon（20892/1708），implementer 确证 --runtime-dir 在失败 scratch 下后仅杀这两个；dev2/真实客户端两次验证存活。
- 控制器 spec review 复核：state-final/banner/site.log/0 信任错误/无 scratch 残留/端口释放/保护进程存活 全确证。harness 末尾换行缺失由控制器 inline 补（小机械修复）。

### T3 引擎 E2E 双 PASS + 渲染受阻升级（spec review PASS）
- **OFFICE E2E PASS**：fixture.docx opened: 1 pages, 0 sheets (1295.2ms) exit0；loopback 下载→sha256→Authenticode 发布者钉→渲染全链路；stderr 空。
- **BROWSER 安装 PASS**：158.0.7.69 installed 8.16s，wrapper+CEF 落地 scratch，无 distrust。**安装由启动预取触发（prefetch/job.rs Mode::Launch），与开面板解耦**。4 tarball sha256 逐一匹配（cef 191039b0…/wrapper 2fdff2ae…/组合包 ffc5ee8c…未被拉取/office cadc15aa…）。
- **渲染受阻（升级用户 A/B）**：截图经控制器看图确证=真实客户端窗口（cookie 导入提示+最近 8765 真实历史），非 scratch；scratch 面板未开三重独立原因：①SetFocus/SetForegroundWindow 失败→SendKeys ^%b 落前台真实客户端；②开面板需会话（init.js openNew 必须 session）；③会话创建不可能（固定 3084 被外部占+registration 401 拒跨采纳）。
- **3084 占用者修正**：pid 21444 = 安装版 opencode service（D:\Application\nodejs\@opencode\cli\bin\opencode.exe，当日 5:08 启动），**非 dev2(10136)**；dev2 自有端口。停 dev2 alone 不够。
- **副作用披露**：杂散 Ctrl+Alt+B 极可能打开真实客户端浏览器面板（导入提示待决）；未杀/未触保护进程；留用户处置（控制器绝不触真实客户端）。
- **harness 四缺陷（residual 登记）**：L120 名字宽匹配杀任意 browser-engine（潜在红线风险，本次跑前检查为空未触发）；UIA 焦点无保证；截图无归属校验；install 与开面板解耦致"pane screenshot"名不副实。
- 浏览器真实会话渲染：**用户裁定 B（2026-12-23）**——接受 install+sha256+Authenticode+office 渲染证据闭合非公开阶段；真实页面渲染=残留门，公开前真实会话手动必验。harness 四缺陷登记 residual。
- 证据 D:\tmp\p5-engine-e2e（含渲染可行性结论.md）；scratch mb-engine-e2e-aeadf1f9b5c841ff9595a8dc0a9c7b78（-Keep）；跑前引擎进程检查=空→未做安全修复无 commit；10136/12116/21444 存活、47991 释放、0 残留确证。

### T4 release.yml 裁定（保持惰性延期）
- 裁定：**保持 Phase 4 T4 延期裁定，不改 release.yml**。fork origin=Codeup，`.github/workflows` 惰性；真实发版走 runbook+Flow gates；无 GitHub runner 可验证适配（改了无法测，风险>收益）。
- EXPECTED_PUBLISHER 保留（desktop trust 已 Ed25519，windows.rs 仅惰性消费）；ACCEPTED_PUBLISHERS 保留（引擎 Authenticode 信任，Anomaly 正确）。
- 适配点位已登记（Phase 4 residual + 本计划 T4）：L1118 EXPECTED_PUBLISHER 读取、L1122-1123 产物名 opencode-desktop-win-*→myopenbuild-<ver>-windows-*、L1135-1139 Authenticode→Ed25519 feed 签名、L1142-1143 版本串 opencode-rune→myopenbuild <ver> (<channel>)。若需求方要 GitHub releases 备份再适配（须注明无 runner 验证）。

### T5 npm 干跑 + CLI 自更新调查
- **npm 干跑 EXIT=0**（不 --publish）：13 包=12 平台 leaf（myopenbuild-cli-{darwin,linux,windows}-*）+ 1 wrapper（myopenbuild），dist-tag latest，registry npmjs.org。发布顺序确证（release.ts L247-252）：leafs→waitForRegistry 轮询可见（10min deadline）→wrappers last（wrapper 安装时解析平台包，须后落，upstream publish-npm.sh 协议）；dry 跳过轮询。
- **关键发现：dist/npm 陈旧 2.5.1-my.1 tarball（旧 fork Electron CLI），非 2.6.5-my.1**。npm 工具（release.ts L214-253）**不做 tarball 版本对 tag 守卫**——只读 dist/npm 现有 .tgz。干跑结构正确但产物版本陈旧。**真实 npm 发布前置：cli build（bun run script/build.ts）+ pack（bun run script/pack.ts）产 2.6.5-my.1 tarball**（公开门）。可选加固：npm 加版本守卫（scope creep，登记 residual 不本次改）。
- **CLI 自更新同源确证**（packages/cli/src/services/updater.ts L325）：`release()` fetch `${Brand.updateAPIBaseURL}/${channel}/${OPENCODE_ARTIFACT}/${distribution}?current=${OPENCODE_VERSION}`，distribution=npm（brew→homebrew）。即 CLI 用 **Brand.updateAPIBaseURL=myopenbuild.com/update/api**（与桌面同源 feed manifest），feed 路径 update/api/<channel>/cli/npm。
  - **交付信任差异**：CLI 经 npm registry 信任（npm install -g myopenbuild@ver，L499-510）或 curl installer（Brand.siteURL/install，L543）——**非桌面的 OSS 二进制+Ed25519 签名**。同源=同 feed manifest 源，交付信任不同。
  - OPENCODE_LOCAL（源 checkout，L609）跳过自更新；policy disable/notify/auto（config update/autoupdate）。
  - 真实 CLI 更新验收需：真实 npm publish（公开门）+ 站点 CLI feed manifest 到位。非公开阶段只确证同源机制 + feed manifest 生成（release.ts feed 产 CLI api，T6 已见）。

### T6 出口门 + 闭合（控制器）
- **出口门全绿重基线**（gate HEAD `21cc5127d7`）：mb 28 / brand 118 / rust.ts --check 30 strings+1 byte arrays / brand check 3123 files zero leaks / 根 check 35/35（FULL TURBO）/ guardrails 14/14（94.8s）。与 Phase 4 基线无漂移（外部 brand/gateway 改动未移基线）。日志 D:\tmp\p5-evidence\exit-gates.log。
- **merge-surface 第五代 pin**：1358 文件（1279M+48A+30D+1R）/ 25717 ins / 20338 del / 150 commits at gate HEAD，闭合 +1=151；vs Phase 4 gate HEAD `8d907864c1` +1 路径/+12 commits（5 files：phase5 plan 新路径 + CHANGELOG my.1/my.2/mb3 + harness + phase4 plan 闭合 amend + registry/plan docs）；零上游 merge。
- **github 镜像状态**：github/rune-upgrade 仍 `35e1a66137`，本地 ahead 14；控制器绝不 push（force-push 镜像=公开门⑦）。
- registry Phase 5 dispositions（T1–T5 + 渲染裁定 B + release.yml 延期 + npm/CLI 结论）+ residuals + 公开动作门清单落盘；runbook 实测记录 Phase 4+5 全补。
- **Phase 5 非公开准备 CLOSED**。公开/不可逆动作全部登记公开动作门，逐项须用户确认；前置（ICP/服务器/RAM/npm 登录/站点仓/跨平台环境/渲染手动必验）为用户动作。

## Self-Review（控制器撰写后自查）

1. **Spec 覆盖**：设计 §6 验收 9 项——item 1 引擎/CI（Phase 3/4 已绿，T6 重基线）；item 2 品牌（brand check T6）；item 3 提供商（Phase 2 已验，外部 gateway 改动 T6 门覆盖）；item 4 安装器 win 双架构（win-x64 T1/T2，arm64 延期）；item 5 更新链 E2E（T2 真实 my.2 + 引擎 T3 + 浏览器渲染调查 + CLI 同源 T5）；item 6 npm/管线/站点（T5 干跑 + 公开门）；item 7/8/9（公开门 + 真实站点验收）。非公开准备覆盖可达项，公开项登记门。
2. **约束诚实**：feed URL 烘焙/debug runner 硬校验 envelope.channel=dev（首跑实证，镜像方案否决→dev 练习 tag 承载真实 stable payload）/3084 渲染阻塞——均侦察或实证确证并写入，不假装 release→release loopback 可行。
3. **类型一致性**：tag v2.6.5-my.N→stable/latest/npm publish 贯穿 T1/T2/T5；banner "(latest)" 以 T1 实证为准；sequence my.1=1/my.2=2（prev-manifest 守卫）；产物命名 myopenbuild-<ver>-windows-x64 贯穿。
4. **红线**：公开动作绝不自行执行；dev2/真实客户端绝不触；种子绝不打印/入库；构建戳还原；只 commit 本任务改动。
5. **Placeholder 扫描**：T4 裁定推荐保持延期（默认不改 release.yml）；T3 渲染若受阻升级（不自行杀 dev2）；T5 npm 干跑若缺产物如实记录。无 TBD/TODO。
