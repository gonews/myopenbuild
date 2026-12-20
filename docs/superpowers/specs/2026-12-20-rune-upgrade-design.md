# myopenbuild × opencode v2.6.5 升级设计（Rune 迁移）

日期：2026-12-20 · 状态：已与需求方逐节确认
基线：fork main @ `2.5.1-my.3`（上游基线 `v2.5.1` = `d98c6c183c`）→ 目标上游 `v2.6.5` = `224ee6e2b7`

## 背景与决定性发现

上游 v2.5.1 → v2.6.5：6776 commits、11206 文件、+182 万/-74.5 万行。其中
**v2.6.0（2026-12-17）"Goodbye Electron"**：桌面用 Rust + Rune 从零重写（GPU 渲染、零
Chromium 启动），`packages/app`、`gui-plugins`、`session-ui`、`lab`、`patchmark` 整体删除，
`packages/desktop` 变为 Rust workspace（33 crate + 7 app + 40 余 features crate，钉版
Rust 1.99.1）。Web UI 变为 Rune Web（WASM）嵌入 `opencode serve`；GUI 插件运行时改
Psychoscript（`/api/plugin/gui` 契约变更）；beta channel 退役；上游无 Electron 维护分支。
v2.6.0 → v2.6.5 是 3 天内的 5 个发布，迭代极快。

fork 改动 429 路径，与上游变更交集 318（其中 142 为二进制图标）。fork 核心资产
（③ 桌面身份、④ Vite/Bun 品牌变换、⑥ 安装链、⑦⑨ electron-builder feed 发版管线）
多数落在被上游删除的 Electron 栈上。**直接 merge 会删掉 fork 正在发布的产品**——本次
升级是产品路线决策，不是常规冲突解决。

幸存且持续演进：CLI（Bun/TS）、TUI（OpenTUI）、core/server/protocol（Effect）、
cli-rs（446 文件变更）。依赖钉版基本未动（bun 1.4.4、effect 4.1.0、solid-js、vite、TS），
opentui 0.9.13 → 0.9.18。

## 决策记录（需求方裁定）

| # | 决策 | 内容 |
| --- | --- | --- |
| D1 | 产品路线 | **B：跟随上游迁移 Rune**。品牌/安装器/更新链/签名信任/sidecar 供给在新栈重建 |
| D2 | 存量用户 | **干净断裂**。存量≈0（仅内部测试，npm/站点部署未完成）。Rune 版全新安装器发布，不做 Electron→Rune 自动更新桥；旧 Electron 线冻结归档 |
| D3 | 签名与信任 | **先未签名、预留证书位**。信任策略可配置双模式：基础层为 fork 自有 Ed25519 manifest 签名（`SignatureMode::Required`，fail-closed）；OS 代码签名策略（Authenticode/公证）为可选层，有证书后启用 |
| D4 | 首发范围 | **全量对齐**：① 网关提供商内置+首位 ② 全端品牌 ③ 自建更新源 ④ npm CLI 链 ⑤ 安装链 ⑥ Windows 安装器选目录 ⑦ 发版管线，全部在 Rune 栈重建后才首发 |
| D5 | 平台范围 | **win x64/arm64 + linux 首发，mac 后补**（无 macOS 机器；feed 跳 mac 小节，runbook 先例） |
| D6 | 执行机制 | **方案 2：干净重 fork**（registry 驱动意图重放 + `merge -s ours` 接历史）。否决原地 merge（冲突噪音易静默丢意图）与两段式（中间态无发布价值） |

## 第 1 节 · 分支策略与执行骨架

```
main (Electron 2.5.1-my.3) ──► tag: electron-line-archive（冻结）
                                │
v2.6.5 ──► rune-upgrade 分支 ──► 按意图分组重放（小 commit 序列）
                                │
                          git merge -s ours main   ← 树保持重放结果，历史接上旧 main
                                │
                          main 快进 ──► 后续恢复常规 tag merge 政策
```

- 重放顺序：品牌基础设施 → 幸存包意图（第 2 节）→ Rune 身份/品牌（第 3 节）→
  更新链（第 4 节）→ 发版管线（第 5 节）。每组独立 commit + 验证，可中途暂停。
- **registry 重写**：基线推进到 `v2.6.5`；旧 registry 每条意图登记去向——
  **移植到 X / 上游已删废弃 / 变换形态**，形成显式决策账本。重放完成后用旧 fork diff
  （`git diff v2.5.1...旧main`）对账 + brand check 扫漏兜底。
- **政策修订**：registry 记录本次"栈替换例外"；此后恢复"只 merge release tag + rerere"。
- **上游漂移**：迁移期间钉死 v2.6.5；若期间上游发 2.6.6+，收尾时评估增量 merge
  （届时是小 delta，常规操作）。
- 旧 Electron 线：archive tag 冻结，不再发版；OSS 上 my.1~my.3 不可变产物保留可下。

## 第 2 节 · 意图重放：幸存包（core / CLI / TUI / cli-rs / server）

| registry 意图 | v2.6.5 上的落点 | 动作 |
| --- | --- | --- |
| ① 网关提供商 | `core/src/plugin/provider.ts` + `provider/myopenbuild.ts`（上游 56 commits 动过 provider 目录） | 重放 + 按新 API 适配；保持 `MyopenbuildPlugin` 紧邻 `MyopenbuildKeyPlugin` 之前的注册顺序检查点 |
| ② 首位排序 | CLI auth（login/shared）、cli-rs auth/integration/model、TUI dialog-integration/model-options + 测试幸存；app catalog 已删 | 幸存处重放；桌面排序移植到 Rune `opencode-pickers`（第 3 节） |
| ③-CLI 发布身份 | `cli/package.json`（name/bin/子包依赖）、`bin/myopenbuild.cjs`（上游 bin 未动，干净重放）、build/pack/build-node/updater、turbo.json `myopenbuild` 条目 | 重放；desktop 拉 CLI 的脚本换成 Rune `scripts/fetch-cli.mjs` 口径 |
| ④ 品牌变换挂载 | CLI Bun 变换（`cli/script/build.ts`）、core API skill 生成变换幸存；Vite 挂载随 app/desktop 删除 | 幸存挂载重放；Rust 侧新方案见第 3 节 |
| ④ 显示扫荡 | core/server/tui/plugin-browser/cli-rs 字符串（文件有移动/改写） | 以 brand check 扫漏重新推导，不盲抄旧清单 |
| ⑤ OAuth 元数据 | `core/src/mcp/oauth.ts`、`provider/litellm.ts` 幸存 | 重放（client_name/client_uri/logo_uri → myopenbuild） |
| ⑥ 安装链 | 根 `install`（上游改过→在新版上重施品牌）、CLI curl 安装、retained-image 检测；ssh/wsl 远程链移植到 `features/connect` + CLI `pair`/`ssh-askpass` | 重放 + 移植；`INSTALL_DIR` 保持 `~/.opencode/bin` |
| cli-rs fixtures | help/errors/commands/parity fixtures | 对 fork 构建**重新生成**，不手 merge |

功能白名单不变：`OPENCODE_*` 环境变量、`@opencode/*` 内部 workspace 包名、
Code Mode `opencode:///api`、集成 id、opencode.ai 服务 URL、`.github/*` 惰性保留、
package.json vcs/repository 归属。

## 第 3 节 · Rune 桌面品牌重建

**身份单一来源（跨栈）**：`packages/brand`（TS）继续做品牌真源。新增
`script/brand/rust.ts` 生成器，输出 fork 附加 crate
`packages/desktop/crates/brand/src/lib.rs`（生成物入库，brand check 校验两边同步；
workspace `Cargo.toml` members 注册为外科手术点，登记进 registry）。
外科手术点接线到该 crate：

| 表面 | 落点 | 内容 |
| --- | --- | --- |
| Windows 安装身份 | `crates/win-install/src/product.rs` | exe/dll 名、PUBLISHER、HOMEPAGE、scheme `myopenbuild://`、appId `cn.myopenbuild.desktop*`、显示名 |
| 更新器身份 | `features/updater/src/config.rs` | feed URL、TEAM_BUNDLE_ID、GUI_EXE_NAMES、信任策略（第 4 节） |
| 数据目录 | `apps/desktop/src/workspace/system/dirs.rs`、`install.rs` | appId 键控；`~/.opencode` 功能目录保持不变（registry 既有决策） |
| 显示字符串 | `opencode-i18n`（64 locale）+ 各 features crate | 扫荡脚本 + brand check 扫漏推导 |
| 字标/splash | 新会话页/启动画面渲染点 | 换 fork 字标资产（同一像素网格） |
| 彩蛋 | `features/egg`（上游 3D GPU 棋盘） | 按 my.2 决策移除，静态字标（首屏更轻） |
| 提供商首位 | `opencode-pickers` crate | myopenbuild 保持 Popular/选择器首位（②的桌面移植） |
| 图标 | Rune 图标面（exe 资源/web 资产，`web-icons.mjs` 口径） | 改造 `script/brand/icons.ts` 从同一 master（`desktop/icons/app-icon.png`）再生成 |
| Web UI | `apps/web`（WASM，嵌入 CLI serve） | 同一套 Rust 扫荡 + fork web 图标/i18n |

- **二进制命名**：`opencode-desktop.exe/dll` → `myopenbuild-desktop.exe/dll`
  （与 CLI 改名先例一致）；`OPENCODE_*` 环境变量、内部 crate 名保持功能白名单。
- **安装器选目录（my.3 对齐，净新增 Rust 开发）**：`apps/installer/src/pages.rs`
  加目录选择页 + `win-install` 支持；默认仍用户级路径，自动更新不受影响。
  这是全量对齐里最大的单块新开发。安装器**不做**上游的"原地替换 Electron"迁移
  （干净断裂），也不碰上游 opencode 安装（共存）。
- **brand check 扩展**：`script/brand/shared.ts` 扫描范围加入 Rust workspace
  （源码 + 构建产物），`BINARY_ALLOWANCES` 按 Rune 功能字符串重推导
  （协议值、env、引擎信任钉等）。CI 门禁照跑。

## 第 4 节 · 更新链与两源架构 v2

两源架构保留（OSS 只存不可变二进制、站点手工部署 feed），feed 契约整体换代：

```
构建机 ──► setup.exe / .tar.zst / .zip / AppImage·deb·rpm
              │
              ├─► OSS releases/<v>/**（immutable，同现行）
              │
feed.ts 重写 ──► /update/api/<channel>/desktop/myopenbuild   ← rune_update AnomalyFeed 协议
              ├─► /update/api/<channel>/cli/npm              ← CLI 契约不变
              ├─► /update/api/<channel>/{browser,office}-engine/…  ← 引擎镜像 feed
              └─► manifest.json / changelog.json             ← 站点契约适配
                    │
              站点仓 public/ ──► 手工部署（同现行）
```

- **契约已提取**（Phase 0 落盘 `docs/fork/rune-feed-contract.md`）：service base
  `https://myopenbuild.com/update` 触发 unified API 协议；manifest URL
  `/update/api/{latest|dev}/desktop/myopenbuild?current=<v>`（wire channel：stable→latest）；
  manifest 字段 `channel/name/distribution/version/sequence/metadata.targets{url,size,sha256,signature,patches}`；
  target key `windows-x64-zst` 优先、`windows-x64`（zip）回退；`sequence` 单调递增防回滚；
  版本走 SemVer（`2.6.5-my.N` 为合法 prerelease 排序）。electron-updater `latest*.yml`
  兼容 feed **退役**（干净断裂）。
- **信任双模式**（D3，按 rune_update 源码细化）：信任锚是 **Ed25519 manifest 签名**
  （`TrustPolicy.ed25519_public_keys` + `SignatureMode::Required`）——sha256 校验和始终验证，
  但信任锚是签名而非裸钉。未签名模式：fork 自生成 Ed25519 密钥对（`rune-update-sign keygen`），
  feed 用私钥签名、app 内嵌 fork 公钥，`WindowsPublisherPolicy`/`MacTeamPolicy` 置 Disabled；
  签名模式：追加发布者/team 策略（证书位）。两种模式都 fail-closed。
  签名工具：上游 `rune-update-sign` 二进制（keygen + 哈希产物 + 生成签名 manifest），
  从钉版 rune crate 构建、由 release.ts 调用——script/mb 保持零依赖。
- **sidecar 引擎供给**：**镜像上游已签名引擎到 OSS**（字节一致 → Anomaly 签名/钉
  照样验证通过），引擎 feed 由自建站点供给、URL 重写为 OSS 直链。理由：产品面向国内，
  CEF ~130MB 首开浏览器时从 opencode.ai 拉取体验不可接受；镜像同时满足"自建更新源"
  全量对齐。`script/mb` 加引擎镜像子命令（下载→验签→传 OSS→出 feed），引擎版本
  跟随上游钉版。
- **ocpatch 差分 / staged rollout**：首发不做（全量 .tar.zst，更新器干净回退），
  登记为后续优化。
- **channel 简化**：上游已退役 beta——fork tag 形态保留 `v<up>-my.N`→stable 与
  `v<up>-mbN`→dev，**beta 形态退役**（plan.ts 同步）。
- **CLI 更新链**：`updater.ts` 端点重放即可，契约不变；npm 发布链（leaf→wrapper）不变。

## 第 5 节 · 发版管线、CI 与构建环境

**构建环境（Phase 0 一次性投入）**：

| 项 | 内容 |
| --- | --- |
| Windows 本机 | rustup 装钉版 **1.99.1**（+clippy/rustfmt）；MSVC Build Tools 确认；`aarch64-pc-windows-msvc` target + ARM64 库（win-arm64 交叉）；wasm target（`apps/web` bundle，CLI 构建新增步骤） |
| Linux | WSL2/Docker Ubuntu 24.04 + 上游 `setup-linux-zig-cc.sh` 口径（glibc 2.31） |
| 引擎 | **不本地构建** CEF/Office——镜像上游产物（第 4 节） |
| PGO/sccache | 上游优化项，首发可跳过，确认非强制后登记为后续优化 |
| macOS | 后补（无机器），feed 跳 mac 小节 |

**script/mb 改造**：

- `plan.ts`：stable/dev 两形态（beta 退役）。
- `feed.ts`：按 rune_update 契约重写（第 4 节）；`changelog.ts` 基本不动。
- **新增 `engine.ts`**：引擎镜像子命令——拉上游引擎 feed+产物 → 验 sha256/签名 →
  传 OSS `engines/<版本>/**`（immutable，**跨 app 版本共享**，引擎版本独立于 app
  版本）→ 出引擎 feed。
- `release.ts`：`plan|feed|npm|npm-visible|upload|verify|engine-mirror`；
  upload/verify 覆盖引擎对象。
- runbook 重写：cargo 构建命令（`release-thin` profile）、安装器打包脚本
  （`apps/installer/scripts/package.ps1` 等）、CLI 构建照旧 + wasm 步骤。

**CI（Flow）**：

- `myopenbuild-ci.yml`：目标测试集更新（被删包移除）；`bun run check` + brand check +
  mb 单测照旧。**Rust guardrails**（clippy/arch-check/file-size/folder-shape/
  tables-check）首发放**本地发版前置步骤**（Flow runner 装 Rust 太重），后续可加
  带工具链缓存的 Flow job。
- `myopenbuild-release.yml`：维持 gates-only 零凭据（tag 形态/mb 单测/plan/changelog 小节）。
- `bun.lock`：重加 `@myopenbuild/brand` workspace 条目，frozen-lockfile 绿。

## 第 6 节 · 验收、风险与回滚

**首发验收清单（v2.6.5-my.1，全量对齐）**：

1. **引擎**：`bun run check` 绿；CI 目标测试绿；cli-rs fixtures 再生成后测试绿；
   cargo guardrails 本地绿。
2. **品牌**：brand check 源码 + 三类产物（CLI/桌面/Web）零泄漏（allowances 外）；
   字标/图标/splash/OAuth 页目检。
3. **提供商**：桌面 Rune/CLI/TUI/cli-rs 四处首位；网关登录→模型列表→会话跑通。
4. **安装器**：win 双架构安装 + **选目录** + 启动 + `myopenbuild://` 深链；
   linux 三格式（AppImage/deb/rpm）冒烟；与上游 opencode 安装共存无干扰。
5. **更新链 E2E**：装 my.1 → 发 my.2 测试版 → feed 上测试站点 → 自动更新从 OSS
   拉取、sha256 验证、重启到新版；CLI 自更新同源；**浏览器首开从 OSS 镜像拉 CEF、
   验签通过、页面渲染**；Office 引擎同理。
6. **npm/管线/站点**：发布顺序干跑 + 真发；Flow gates 过真 tag；站点 `/install`、
   manifest、changelog 就位（ICP/服务器仍是外部前置，沿用旧待办）。

**风险表**：

| 风险 | 缓解 |
| --- | --- |
| 上游迭代极快（3 天 5 版） | 迁移期钉死 v2.6.5，收尾评估增量 merge；引擎镜像版本必须匹配 app 的 `ENGINE_REVISION` 钉版（verify 门禁） |
| Rune 桌面才 3 天大，且上游政策**桌面无自动化测试** | 用上游 `--snap`/`--script` 离屏渲染做冒烟；验收靠人工 E2E；预留 bug 修复预算 |
| 未签名 UX（SmartScreen/Gatekeeper） | 用户引导文案；证书位已预留 |
| 引擎镜像新鲜度 | 上游 bump 引擎钉版→发版前必须重镜像；runbook 步骤 + verify 硬校验 |
| registry 漏项 | 旧 fork diff 对账 + brand check 兜底 + 意图账本显式决策 |
| 首次 Rust 构建踩坑（交叉/工具链） | Phase 0 预算充足时间；win-arm64 需 MSVC ARM64 组件 |
| 安装器选目录是净新增开发 | 全量对齐的工期风险点；若阻塞，升级为需求方决策是否降级范围 |
| opencode.ai 可达性（镜像下载在构建机） | 构建机需可达；重试/备用源；镜像后用户侧不再依赖 opencode.ai |

**回滚**：

- main 快进前随时可弃（archive tag 保底）。
- 发布后坏版本 = 站点仓 git revert + 重新部署（feed 指回旧版），OSS 不可变旧安装包
  永久可下；Rune 更新器单调向前不自动降级（与现行口径一致）。
- npm：72h unpublish / 超时 deprecate + 升版本重发（不变）。

## 阶段骨架

| 阶段 | 内容 | 出口判据 |
| --- | --- | --- |
| Phase 0 | 环境搭建（Rust/wasm/交叉/Linux）+ rune_update 契约提取 + archive tag + rune-upgrade 分支骨架 | 未品牌化 Rune 桌面 win-x64 本机构建运行；契约文档落盘 |
| Phase 1 | 品牌基础设施（brand crate 生成器、check 扩展）+ 幸存包意图重放（第 2 节） | bun run check 绿；意图账本幸存包部分闭合 |
| Phase 2 | Rune 身份/品牌（第 3 节，含安装器选目录） | brand check 源码绿；win 安装器可装可启动、选目录可用 |
| Phase 3 | 更新链 + 引擎镜像（第 4 节） | 本地 feed 契约校验过；引擎镜像验签过；更新 E2E 在测试站点跑通 |
| Phase 4 | 发版管线/CI/runbook（第 5 节） | mb 单测绿；Flow gates 干跑过；runbook 全命令实测 |
| Phase 5 | 验收 E2E + 首发 v2.6.5-my.1（第 6 节） | 验收清单 1~6 全过；真 tag 过门禁；历史接回 main |

## 附录 · 关键事实索引

- 上游 tag：`v2.6.5` = `224ee6e2b793f63aec5e52a31f3a96ae7349a738`（已 fetch）；
  v2.6.0/1/3/4/5 存在，无 v2.6.2。
- Rune 身份表面：`crates/win-install/src/product.rs`、
  `features/updater/src/config.rs`（`SignatureMode`/`WindowsPublisherPolicy`/
  `MacTeamPolicy` 类型已有，Linux 已走 SHA-256 钉）、`config_os.rs`、
  `features/updater/src/windows.rs`（`EXPECTED_PUBLISHER`）、
  `apps/desktop/src/workspace/system/{dirs,install}.rs`。
- 上游信任钉：Windows `Anomaly Innovations, Inc https://anoma.ly/`、
  macOS team `5NZ4Q7NXJ4`（引擎产物复用上游签名时保留）。
- rune 钉版：`anomalyco/rune` rev `0e644dd1010392233fd88222abcb7eefeab5882f`；
  feed/信任实现在 `crates/rune-update/`（`feed/anomaly.rs`、`feed/static_json.rs`、
  `trust.rs`、`model.rs`、`ed25519.rs`）；签名工具 `rune-update-sign`
  （`src/bin/rune_update_sign.rs`，keygen/manifest 两子命令，base64 种子）。
  wasm-bindgen 钉版 0.2.129（Cargo.lock）。
- 引擎：browser-engine（CEF ~127–142MB + wrapper ~1.8–4.4MB，18 targets）、
  office-engine（6 targets）；版本 `<cef>-<ENGINE_REVISION>`
  （`crates/browser-pane/src/installer.rs`）。
- 安装器：`apps/installer`（`pages.rs` 现无目录选择页）、`crates/win-install`；
  上游发布文档 `packages/desktop/docs/releasing.md`。
- 远程链新位置：`features/connect`、`cli/src/commands/handlers/pair.ts`、
  `cli/src/ssh-askpass.ts`。
- fork 现行文档：`docs/fork/registry.md`（意图账本前身）、
  `docs/fork/release-runbook.md`（两源单机链）、`docs/fork/CHANGELOG-my.md`。