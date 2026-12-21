# myopenbuild × v2.6.5 Rune 升级 · Phase 1 实施计划（品牌基础设施 + 幸存包意图重放）

日期：2026-12-20 · 状态：待执行
治理设计：`docs/superpowers/specs/2026-12-20-rune-upgrade-design.md` 第 1/2 节（D1–D6）
基线：分支 `rune-upgrade` = 上游 `v2.6.5`（`224ee6e2b7`）+ Phase 0 文档 commit（HEAD `00b355f59c`）
旧 fork 意图来源：`git diff d98c6c183c...main`（`d98c6c183c` = v2.5.1，merge-base 即自身，三点 diff 纯 fork delta）；fork 自账本 `git show main:docs/fork/registry.md`

## 出口判据

1. `bun run check`（= `bun run lint && bun run typecheck`）从仓库根绿。
2. `bun script/brand/check.ts` 绿（品牌审计独立门，**不在** `bun run check` 内）；`bun test script/brand/` 绿（shared + fuzz）。
3. 幸存包定向测试绿：core provider-myopenbuild / oauth；cli identity / updater-install / auth；tui integration-options / model-options / dialog-update；cli-rs auth/integration/model 排序单测。
4. cli-rs fixtures 已对品牌化 TS CLI 再生成，`bun run check:drift`（从 `packages/cli-rs`）绿。
5. `docs/fork/registry.md` 重写：基线推进到 `v2.6.5`，每条旧意图有显式处置（移植到 X / 上游已删废弃 / 变换形态），幸存包部分闭合。
6. 工作树洁净，每个任务组有 conventional commit；分支不推送（沿用 Phase 0 约定）。

## 范围与边界

**本阶段（幸存 TS / cli-rs 包 + 品牌基础设施）：**
- 品牌基础设施移植：`packages/brand`、`script/brand/{shared,bun,check,icons}.ts` + 两测试，scope/targets 按 v2.6.5 重derive。
- ① 网关提供商（core）、② 首位排序（cli/tui/cli-rs）、③ CLI 发布身份、④ 变换挂载 + 显示扫荡、⑤ OAuth 元数据、⑥ 安装链。
- cli-rs fixtures 再生成；registry 重写。

**明确推迟到 Phase 2（Rune 桌面身份/品牌，设计第 3 节）——本阶段不做：**
- `script/brand/rust.ts` 生成器 → `packages/desktop/crates/brand/src/lib.rs`；brand check 扩展扫 Rust workspace 源码 + 构建产物。
- Rune 二进制改名（`opencode-desktop.exe/dll` → `myopenbuild-desktop.*`）、`win-install/product.rs`、`updater/config.rs` 品牌常量。
- 桌面首位排序移植到 Rune `opencode-pickers` / `features/connect/src/view.rs` 的 `POPULAR`。
- icons.ts 的 Rune exe/web 图标表面再生成（同一 master `packages/desktop/icons/app-icon.png`）。
- `myopenbuild://` scheme、publisher、二进制名进 Brand 常量（Rust 生成器需要时再补）。

> 边界原则：本阶段只动幸存 TS 包与 cli-rs；`packages/desktop` **Rust crate 源码零改动**（其品牌化是 Phase 2）。但 desktop 的 **JS 脚本/插件**是 CLI 身份/安装链的下游消费者，属本阶段：`scripts/fetch-cli.mjs`（拉品牌化 CLI 子包，③-CLI）、`plugins/{ssh,wsl}/*.js`（⑥ 远程链移植落点）。Rust `features/connect` crate 的品牌化（view.rs POPULAR 等）仍属 Phase 2。
>
> **跨阶段耦合（须记录）**：`fetch-cli.mjs` 写出的 CLI 二进制名（`opencode-cli[.exe]`→`myopenbuild-cli[.exe]`）必须与 Phase 2 Rust 桌面侧 `updater/config.rs` 的 `GUI_EXE_NAMES`/`EXCLUDED_SIBLING_BINARIES`（含 `opencode-cli`）及 spawn 名一致。Phase 1 改 fetch-cli 口径后、Phase 2 对齐 Rust 前，桌面构建处于暂时不一致——可接受（Phase 0 即未品牌；Phase 1 出口不重建桌面），但 Phase 2 必须闭合此耦合。

## 执行约定

- **subagent-driven**：每个任务组派 fresh implementer（携带本计划对应 Task 全文 + 设计第 2 节 + 相关探索结论），完成后 spec-compliance review（只读）→ 必要时 quality review。环境/机械步骤可由控制器 inline 接管。连续执行，不在任务间插入确认提示。
- **TDD**：结构性意图（①②③⑥）先写/改断言测试再实现；机械品牌（④扫荡⑤）以 brand check + 现存测试为门。
- **频繁 commit**：每任务组一个 conventional commit（`feat(core):`/`feat(cli):`/`feat(tui):`/`feat(cli-rs):`/`chore(brand):`/`docs(fork):`），scope 单一。
- **环境（Phase 0 教训，必须沿用）**：
  - 任何 `web.ps1`/Rune 脚本用 **pwsh 7**（`C:\Users\Administrator\AppData\Local\Microsoft\WindowsApps\pwsh.exe`），不用 PS 5.1。
  - 多行 `bun -e` 内联脚本必须经真 **bun.exe**（PATH 置 `D:\Application\nvm\v24.22.3\node_modules\bun\bin` 于前，使 `Get-Command bun` 解析到 exe）；bun.cmd 批处理 shim 会静默拆断多行脚本。
  - cargo/rustup 不在 shell PATH：前置 `$env:USERPROFILE\.cargo\bin`；cargo 命令 cwd 必须 `packages/desktop`（Rune workspace）或 `packages/cli-rs`（cli-rs workspace），**绝不**从仓库根传 `--manifest-path`。
  - 测试从包目录跑（`packages/core`、`packages/cli`、`packages/tui`、`packages/cli-rs`），**不可**从仓库根（guard `do-not-run-tests-from-root`）。
  - 长命令用 `Start-Process -RedirectStandardOutput/-RedirectStandardError` + 完成守望，不用 Tee 管道。
  - 读中文日志/文档用显式 UTF-8（`[System.IO.File]::ReadAllLines` UTF8）或 read 工具；PS 5.1 控制台码页会乱码。
  - **`bun install` 必须加 `--registry https://registry.npmjs.org`**：本机 `~/.npmrc` 设 npmmirror，plain `bun install` 会用镜像 tarball URL 重写整个 lock（~1500 行）。用 npmjs.org registry 保最小 diff（仅 workspace 条目）。（Task 1 发现）
  - **测试从包目录跑，根 guard 阻止显式路径**：bunfig `[test] root="./do-not-run-tests-from-root"` 使 `bun test <path>` 从仓库根即使显式路径也失败。`script/brand` 测试须从 `script/brand` 目录跑 `bun test`（非根）。（Task 1 发现）
  - **cli 包测试用 `--timeout 30000`**：packages/cli 规范 runner 是 `bun test --timeout 30000`（package.json test script）；默认 5000ms 下既有的 CLI-subprocess 测试（如 auth.test.ts `lists stored and environment connections`）在本 Windows 机临界 ~5s 会超时。非回归，跑 cli 测试门一律带 `--timeout 30000`。（Task 3 spec review 发现）
- **功能白名单（永不改）**：`OPENCODE_*` 环境变量、`@opencode/*` 内部 workspace 名、Code Mode `opencode:///api`、集成 id（`opencode`/`opencode-go`）与 OpenCode Go/Zen/Console/Free 显示名、`opencode.ai` 服务 URL（含 winget `Anomaly.OpenCode`）、`.github/*`（Codeup 上 inert）、package.json vcs/repository 归属。
- **品牌泄漏定义**：`LEAK_PATTERN = /\b(?<!Anomaly\.)OpenCode\b(?!\s+(?:Go|Zen|Console|Free|Browser Proxy)\b)/`——仅大写显示 token `OpenCode`；小写 opencode/URL/env/保留集成名不匹配。替换恒为 `OpenCode` → `myopenbuild`，且只改字符串字面量内部。
- **fixtures 绝不手改**：cli-rs help/errors/commands/parity fixtures 一律 `bun run generate` + `bun run fixtures` 对品牌化 TS CLI 再生成。
- **brand check ≠ bun run check**：两条独立门。`bun run check` 仅 lint+typecheck；brand check 由 `bun script/brand/check.ts` 单独跑（CI YAML 独立 step）。

## 文件结构（本阶段产出）

**纯新增（永不冲突）：**
- `packages/brand/package.json`、`packages/brand/src/index.ts`
- `script/brand/shared.ts`、`bun.ts`、`check.ts`、`icons.ts`、`shared.test.ts`、`shared.fuzz.test.ts`
- `packages/core/src/plugin/provider/myopenbuild.ts`、`packages/core/test/plugin/provider-myopenbuild.test.ts`

**修改（幸存包）：**
- core：`src/plugin/provider.ts`（注册）、`package.json`（+brand dep）、`src/mcp/oauth.ts`、`src/plugin/provider/litellm.ts`、`script/generate-api-skill.ts`、④扫荡若干 src + skill docs + system prompts + 配套测试
- cli：`package.json`、`bin/opencode.cjs`→`bin/myopenbuild.cjs`（rename）、删 `bin/opencode2.cjs`、`script/{build,build-node,pack}.ts`、`vite.node.config.ts`、`dev/*`、`Dockerfile`、`src/services/{updater,retained-image}.ts`、`src/commands/commands.ts`、`src/commands/handlers/auth/{login,shared}.ts`、identity/updater 测试
- tui：`src/component/{dialog-integration,model-options,dialog-update,error-component}.tsx` + 测试
- cli-rs：`crates/cli/src/commands/auth.rs`、`crates/tui/src/dialogs/{integration/mod,model,update}.rs`、`crates/cli/src/args.rs`、`crates/tui/src/features/title.rs`、`crates/tui/tests/all/system.rs` + fixtures（再生成）
- server：`src/routes.ts`（④扫荡）
- plugin-browser：`src/{machine,skill,tools}.ts`（④扫荡）
- 根：`install`、`turbo.json`
- desktop/scripts：`scripts/fetch-cli.mjs`（③-CLI 拉品牌化 CLI 子包）
- desktop/plugins：`plugins/{ssh,wsl}/*.js`（⑥远程链）
- `docs/fork/registry.md`（重写）

---

### Task 1: 品牌基础设施移植（foundation）

**Files:**
- 新增 `packages/brand/{package.json,src/index.ts}`、`script/brand/{shared,bun,check,icons}.ts` + `shared.test.ts` + `shared.fuzz.test.ts`
- 修改 `bun.lock`（经 `bun install` 注册 `@myopenbuild/brand` workspace）

**依赖：** 无（最先做，后续所有任务依赖它）

- [x] **Step 1: 取旧 fork 品牌资产原文**

```powershell
git show main:packages/brand/package.json
git show main:packages/brand/src/index.ts
git show main:script/brand/shared.ts
git show main:script/brand/bun.ts
git show main:script/brand/check.ts
git show main:script/brand/icons.ts
git show main:script/brand/shared.test.ts
git show main:script/brand/shared.fuzz.test.ts
```

`packages/brand/src/index.ts` 原文（冻结 `Brand` 常量，照搬）：

```ts
export const Brand = Object.freeze({
  productName: "myopenbuild",
  productNameDev: "myopenbuild Dev",
  productNameBeta: "myopenbuild Beta",
  appID: "cn.myopenbuild.desktop",
  appIDDev: "cn.myopenbuild.desktop.dev",
  appIDBeta: "cn.myopenbuild.desktop.beta",
  siteURL: "https://myopenbuild.com",
  updateBaseURL: "https://myopenbuild.com/update",
  updateAPIBaseURL: "https://myopenbuild.com/update/api",
  gatewayBaseURL: process.env.MYBUILD_GATEWAY_URL ?? "https://gw.myopenbuild.com",
} as const)
export type Brand = typeof Brand
```

`package.json`：`name "@myopenbuild/brand"`、`private true`、`type module`、`exports {".":"./src/index.ts"}`，无 deps、无 build。

- [x] **Step 2: 落盘 packages/brand + script/brand，按 v2.6.5 重derive scope/targets**

照搬 `shared.ts`/`bun.ts`/`icons.ts`/两测试。**两处必须适配**（不可盲抄 Electron 时代列表）：

1. `shared.ts` 的 `FORK_SOURCE` 与 `I18N_FILE` 包列表：删除已消亡包 `app|gui-plugins|session-ui`；`desktop` 从 TS 源码 scope 移除（v2.6.5 desktop 是 Rust workspace，其品牌化属 Phase 2）。保留幸存 TS：`ui|protocol|schema|cli|tui`（+ `data` 的 i18n）。**先 glob 实际 v2.6.5 树确认哪些 i18n 目录幸存**（`glob packages/*/src/**/i18n/**`、`packages/data/**/i18n/**`），按实际重derive，保持规则形状（Windows 分隔符 + Vite `?query` 后缀处理不变）。`core` 仍永不进 source scope（surgical edits）；`client/sdk/plugin-browser/plugin` 仍排除。
2. `check.ts` 默认 targets：删 `packages/app/dist/**`、`packages/desktop/out/**`（Electron 产物已不存在）；保留 `packages/cli/dist/**/*.js` + `packages/cli/dist/*/bin/*`（编译 CLI 二进制）。Rune `target/` 产物审计属 Phase 2，本阶段不加。`--require-targets` 反空洞逻辑保留。

`FUNCTIONAL_LITERALS`（6 条）与 `BINARY_ALLOWANCES`（22 条 anchored regex，须整段覆盖泄漏 span）照搬；若 v2.6.5 二进制出现新功能性 `OpenCode` 上下文，按整段覆盖原则新增 allowance 并在 registry 记录（不放宽 LEAK_PATTERN）。

- [x] **Step 3: 注册 workspace 并验证测试**

```powershell
bun install --registry https://registry.npmjs.org   # 注册 @myopenbuild/brand workspace，最小 lock diff（npmmirror 会重写整 lock）
# 从 script/brand 目录跑（根 guard 阻止 bun test）：bun test   # shared.test + shared.fuzz.test 必须绿
bun script/brand/check.ts   # 新鲜树扫描 ~0 文件，应 pass（非 --require-targets）
```

预期：`bun install` 绿、lock 仅新增 brand workspace 条目；`bun test script/brand/` 全绿（fuzz 用 `Bun.Transpiler` + `typescript` AST 骨架比对，证明只改字面量值不改结构）；brand check `brand check passed (N files scanned)`。

- [x] **Step 4: 提交**

```powershell
git add packages/brand script/brand bun.lock
git commit -m "chore(brand): port brand infrastructure to v2.6.5 with re-derived scope"
```

**Merge checkpoint：** `shared.ts` scope 与 `check.ts` targets 是上游每次 merge 后必须重derive 的点；`LEAK_PATTERN`/`FUNCTIONAL_LITERALS`/`BINARY_ALLOWANCES` 为功能真源，放宽须显式决策。

---

### Task 2: ① 网关提供商重放（structural）

**Files:**
- 新增 `packages/core/src/plugin/provider/myopenbuild.ts`、`packages/core/test/plugin/provider-myopenbuild.test.ts`
- 修改 `packages/core/src/plugin/provider.ts`（import + 2 array entries）、`packages/core/package.json`（+`@myopenbuild/brand`）

**依赖：** Task 1（`@myopenbuild/brand`）

**已核验兼容（可近乎原样重放）：** v2.6.5 `createLocalProviderPlugin({id,providerID,name,origin,stripPathSuffix?,discover,model})` → `make(origin?,interval?)` → `define` 签名未变；`ctx.integration.transform` + `editor.method.update` 仍在；测试 helper `PluginTestLayer`/`testEffect`/`eventually`/`Config.Test`/`Config.testLayer()`/`config.setEntries` 全部存在（参照 `packages/core/test/plugin/provider-vllm.test.ts`，与旧测试同构）。

- [x] **Step 1: 加 brand dep + 落盘 provider 源码**

`packages/core/package.json` dependencies 加 `"@myopenbuild/brand": "workspace:*"`。

`provider/myopenbuild.ts` 照搬旧 fork（`git show main:packages/core/src/plugin/provider/myopenbuild.ts`），**清洁重写注释里的 em-dash**（旧文件经编码管道有 mojibake）。要点：
- `providerID="myopenbuild"`，显示名 `"myopenbuild Console"`，plugin ids `opencode.provider.myopenbuild` / `opencode.provider.myopenbuild.key`。
- `gatewayBaseURL = Brand.gatewayBaseURL`（模块加载读一次）。
- `make = createLocalProviderPlugin({id,providerID,name:"myopenbuild Console",origin:gatewayBaseURL, discover, model})`。
- **key-gated discovery**：`client.apiKey === undefined ? Effect.succeed([]) : Effect.map(client.getJson("/v1/models", Response), r => r.data.filter(m=>m.id.length>0).toSorted((a,b)=>a.id.localeCompare(b.id)))`。`Response = Schema.Struct({data: Schema.Array(Schema.Struct({id: Schema.String, owned_by: Schema.optional(Schema.NullOr(Schema.String))}))})`。
- `model: (item) => ({id: item.id, tools: true})`（blanket tools:true，listing 不报 per-model 能力——注册 residual）。
- `MyopenbuildPlugin = make(gatewayBaseURL)`（显式 origin，server/local-only 环境也保远程网关默认）。
- `MyopenbuildKeyPlugin = define({id:"opencode.provider.myopenbuild.key", effect: Effect.fn(function*(ctx){ yield* ctx.integration.transform(editor => { editor.update(providerID, i => { i.name = "myopenbuild Console" }); editor.method.update({integrationID: providerID, method: {type:"key", label:"myopenbuild API key"}}) }) })})`。

- [x] **Step 2: 注册（顺序检查点）**

`provider.ts`：import 按字母序插在 `modal.js`（L25）后、`neon.js`（L26）前：

```ts
import { MyopenbuildKeyPlugin, MyopenbuildPlugin } from "./provider/myopenbuild.js"
```

array 插在 `ModalPlugin`（L60）后、`NeonPlugin`（L61）前，**factory 紧邻 key 之前**：

```ts
  ModalPlugin,
  MyopenbuildPlugin,
  MyopenbuildKeyPlugin,
  NeonPlugin,
```

> 顺序承重：transform 按注册序应用，factory 在无 credential 连接时会移除 integration，key plugin 必须在其后重assert sign-in。`OpencodePlugin`（L64）保留不动（fork 新增 myopenbuild provider，不替换上游 opencode）；`internal.ts` 的 `guarded` set 无需改。

- [x] **Step 3: 落盘测试（TDD 断言）**

`provider-myopenbuild.test.ts` 照搬旧 fork（`git show main:packages/core/test/plugin/provider-myopenbuild.test.ts`），imports 与 vllm 测试同构。三用例断言：
1. bearer discovery + key sign-in 保留：`registered.indexOf("opencode.provider.myopenbuild") < indexOf("...myopenbuild.key")`；`requests` 含 `{authorization:"Bearer secret", path:"/v1/models"}`；`providers.get(providerID)` = `{name:"myopenbuild Console", package:"@opencode/ai/providers/openai-compatible", settings:{baseURL:`${origin}/v1`, provider:"myopenbuild", apiKey:"secret"}, activation:"enabled"}`；model `capabilities:{tools:true,input:["text"],output:["text"]}`；integration `methods` 含 `{type:"key",label:"myopenbuild API key"}`。
2. key-gated no-probe：无 config 无 connection 时 `requests` = `[]`，integration key method 仍在。
3. baseURL override reload：`config.setEntries` + `bus.publish(Event.Updated,{})` 后旧 model 消失、新 model 出现。

`addPlugin` 须同时跑 `make(origin,interval).effect(host)` 与 `MyopenbuildKeyPlugin.effect(host)`。

- [x] **Step 4: 验证**

```powershell
# 从 packages/core
bun test test/plugin/provider-myopenbuild.test.ts
bun run script/provider-packages.ts --check   # lint 子门：新 provider 不得破坏 provider-package 校验
```

预期：三用例绿；provider-packages check 绿（myopenbuild 用既有 `@opencode/ai/providers/openai-compatible` package）。若 provider-packages.ts 枚举 provider ID 需登记，按其模式补 myopenbuild 条目。

- [x] **Step 5: 提交**

```powershell
git add packages/core/src/plugin/provider/myopenbuild.ts packages/core/src/plugin/provider.ts packages/core/package.json packages/core/test/plugin/provider-myopenbuild.test.ts bun.lock
git commit -m "feat(core): replay myopenbuild gateway provider with key-gated discovery"
```

**Merge checkpoint：** 上游改 `ProviderPlugins` 数组或 `createLocalProviderPlugin` 签名时，保 factory-before-key 顺序与 Modal→Neon 字母槽；key-gated discovery 与 `tools:true` residual 不可丢。

---

### Task 3: ② 首位排序重放（structural，1–4 行 pin）

**Files:**
- cli：`src/commands/handlers/auth/login.ts`、`shared.ts` + `test/auth-login-choices.test.ts`、`test/auth.test.ts`
- tui：`src/component/dialog-integration.tsx`、`model-options.tsx` + `test/cli/cmd/tui/integration-options.test.ts`、`model-options.test.ts`
- cli-rs：`crates/cli/src/commands/auth.rs`、`crates/tui/src/dialogs/integration/mod.rs`、`crates/tui/src/dialogs/model.rs`

**依赖：** Task 1（无强依赖，但统一在 foundation 后）

**意图：** myopenbuild 置顶。v2.6.5 上游数组仍 8  entry、opencode-go/opencode 领头 → 干净 re-pin。**桌面排序（`features/connect/view.rs` POPULAR / opencode-pickers）属 Phase 2，本阶段不动。**

- [x] **Step 1: 先改/补断言测试（TDD）**

各测试加 myopenbuild-first 断言（cli auth-login-choices/auth、tui integration-options/model-options、cli-rs auth.rs 单测 ~L1708-1747、integration/mod.rs 单测）。

- [x] **Step 2: cli 排序 pin**

`login.ts` `integrationPriority` Map prepend `["myopenbuild", -1]`（置顶不改其余编号）。
`shared.ts` 新增 `integrationRank(id) = id==="myopenbuild"?0 : id==="opencode-go"?1 : 2`；`loadIntegrations` 改 `response.data.toSorted((a,b)=>integrationRank(a.id)-integrationRank(b.id))`（原仅 opencode-go）。`connectMethods` key-last 不变。

- [x] **Step 3: tui 排序 pin**

`dialog-integration.tsx` `INTEGRATION_PRIORITY` prepend `myopenbuild: -1`。
`model-options.tsx` `sortModelOptions` 在 opencode-go 项前 prepend `Number(b.providerID==="myopenbuild")-Number(a.providerID==="myopenbuild")`。

- [x] **Step 4: cli-rs 排序 pin**

`auth.rs`：`load_integrations` `sort_by_key` match `myopenbuild=>0, opencode-go=>1, _=>2`；`PRIORITY [&str;8]→[&str;9]` 头插 `"myopenbuild"`。
`dialogs/integration/mod.rs`：`PRIORITY 8→9` 头插 `"myopenbuild"`。
`dialogs/model.rs`：`POPULAR_PROVIDERS` prepend `"myopenbuild"`。

- [x] **Step 5: 验证**

```powershell
# 从 packages/cli
bun test --timeout 30000 test/auth-login-choices.test.ts test/auth.test.ts
# 从 packages/tui
bun test test/cli/cmd/tui/integration-options.test.ts test/cli/cmd/tui/model-options.test.ts
# 从 packages/cli-rs（cargo PATH 前置 ~/.cargo/bin）
cargo test -p opencode-cli auth   # 排序单测
cargo test -p opencode-tui -- integration model   # cargo 1.99 只收一个 positional TESTNAME；-- 后多 filter 由 libtest OR 匹配
```

> cli-rs 排序改动会影响 help/parity fixtures（Task 9 再生成）；本步只跑排序单测，fixture 字节比对留到 Task 9。

- [x] **Step 6: 提交**

```powershell
git add packages/cli/src/commands/handlers/auth packages/cli/test packages/tui/src/component packages/tui/test packages/cli-rs/crates
git commit -m "feat(cli): pin myopenbuild first in auth and model ordering"
```

**Merge checkpoint：** 排序分散在 8+ 独立表（无共享模块）；上游每次改 priority 数组须逐表 re-pin。app catalog `order.ts` 已死 → 桌面排序 Phase 2 移植 Rune pickers。

---

### Task 4: ⑤ OAuth 客户端元数据（mechanical-brand，功能值）

**Files:**
- `packages/core/src/mcp/oauth.ts`、`packages/core/src/plugin/provider/litellm.ts`、`packages/core/test/mcp/oauth.test.ts`

**依赖：** Task 1

- [x] **Step 1: 改测试断言（TDD）**

`oauth.test.ts` 断言三值改为 myopenbuild。

- [x] **Step 2: oauth.ts 元数据块**

`clientMetadata`（v2.6.5 ~L244-246）：

```ts
client_name: "myopenbuild",
client_uri: "https://myopenbuild.com",
logo_uri: "https://myopenbuild.com/web-app-manifest-512x512.png",
```

> **决策已解除（控制器核验旧 fork diff，870B）**：旧 fork 仅改 clientMetadata 三值；`CLIENT_METADATA_URL`（CIMD client_id URL，L38）与 `initialize` probe `clientInfo.name`（L676）**不改**——属 opencode.ai 服务 URL / 协议 token，功能白名单保留。其余 oauth 显示串归 Task 8 brand-check 扫荡。**站点须serve `/web-app-manifest-512x512.png`**（发版管线职责，registry 记录）。

- [x] **Step 3: litellm.ts**

动态注册 POST `client_name:"opencode"→"myopenbuild"`（v2.6.5 L435）；instructions "approve OpenCode"→"approve myopenbuild"（L456，亦属 Task 8 扫荡）。

- [x] **Step 4: 验证 + 提交**

```powershell
# 从 packages/core
bun test test/mcp/oauth.test.ts
git add packages/core/src/mcp/oauth.ts packages/core/src/plugin/provider/litellm.ts packages/core/test/mcp/oauth.test.ts
git commit -m "feat(core): rebrand OAuth client metadata to myopenbuild"
```

**Merge checkpoint：** 上游改 OAuth 元数据块须保 myopenbuild 三值；logo_uri 依赖站点资产。

---

### Task 5: ③ CLI 发布身份（structural，clean rename）

**Files:**
- `packages/cli/package.json`、`bin/opencode.cjs`→`bin/myopenbuild.cjs`（rename）、删 `bin/opencode2.cjs`
- `script/build.ts`、`script/build-node.ts`、`script/pack.ts`、`script/service-smoke.ts`（binary 名一行，旧 fork publish commit 意图，初版清单遗漏已补）、`vite.node.config.ts`、`dev/{entry,refresh,route.tsx,tui}.ts`、`Dockerfile`
- `src/commands/commands.ts` **仅 L73 fallback 一行**（例外：测试从源码跑无 define，help-usage 断言须 fallback 改名才过；控制器批准。description 串仍归 Task 8）
- 根 `turbo.json`
- `packages/desktop/scripts/fetch-cli.mjs`（desktop 拉 CLI 子包口径，跨阶段耦合见边界注）
- 测试：`test/{debug-config,debug-paths,default-directory,login-alias,mcp-auth-choices,server-connection}.test.ts`

**依赖：** Task 1（`@myopenbuild/brand` dep）。上游 bin 未被 fork 动过 → 干净 rename。

- [x] **Step 1: package.json + bin**

`cli/package.json`：`name "@opencode/cli"→"myopenbuild"`；`bin {opencode,opencode2}→{"myopenbuild":"./bin/myopenbuild.cjs"}`；dependencies 加 `"@myopenbuild/brand":"workspace:*"`；`pack:docker` chmod 路径 `bin/myopenbuild`（tar 名 `opencode-image.tar` 为 residual，保留）。
`git mv packages/cli/bin/opencode.cjs packages/cli/bin/myopenbuild.cjs`；删 `bin/opencode2.cjs`（fork 单 bin）。
`myopenbuild.cjs` 内容：`nodeBuild = command==="myopenbuild-node"`；`sourceCommand = nodeBuild?"myopenbuild-node":"myopenbuild"`；平台包 base `myopenbuild-cli${nodeBuild?"-node":""}-<platform>-<arch>[-baseline][-musl]`（原 `@opencode/cli[-node]-...` scope 串改）。

- [x] **Step 2: build.ts / build-node.ts / pack.ts / vite.node.config.ts**

`build.ts`：`const binary="myopenbuild"`（L21）；`define.OPENCODE_CLI_NAME="'myopenbuild'"`（L242，env 名保持 `OPENCODE_*`）；compile execArgv `--user-agent=myopenbuild/${Script.channel}/${Script.version}/cli`（L235）；per-target subpkg `name:"myopenbuild-${name}"`（`name=target.replace(binary,"cli")`）；Scalar/Swagger stub 串改。**brandTransform 挂载在 Task 6**（本步只改身份）。
`build-node.ts`：binary `myopenbuild-node(.exe)`；subpkg `name:"myopenbuild-${name}"`。⚠️ `assertTextImportsInlined` 标记 `"You are an AI agent running in OpenCode"`（L84）→ 改为 `"You are an AI agent running in myopenbuild"`，**与 Task 8 系统提示扫荡一致**（交叉引用）。
`pack.ts`：`command/binary="myopenbuild"`、`packagePrefix:"myopenbuild-cli-"`、**删 `legacyCommand:"opencode2"`**；node leg `name:"myopenbuild-node"`、prefix `myopenbuild-cli-node-`、regex `.replace(/^myopenbuild-/,"")`。
`vite.node.config.ts`：`OPENCODE_CLI_NAME:"myopenbuild-node"`。

- [x] **Step 3: dev host imports + Dockerfile + turbo**

`dev/{entry,refresh,route.tsx,tui}.ts`：import host `"@opencode/cli/vite-host"→"myopenbuild/vite-host"`（package exports `./vite-host` 随 name 改）。
`Dockerfile`：COPY/ENTRYPOINT `myopenbuild`；**删 `opencode2` symlink**。
根 `turbo.json`：`@opencode/cli#typecheck:tsc → myopenbuild#typecheck:tsc`（保 tracks cli package name）。

- [x] **Step 3b: desktop fetch-cli.mjs 拉品牌化 CLI 子包**

`packages/desktop/scripts/fetch-cli.mjs`（已核验存在）：target 表 `pkg "@opencode/cli-<os>-<cpu>"` → 与 Task 5 build.ts/pack.ts 产出的子包名一致（unscoped `myopenbuild-cli-<os>-<cpu>[-baseline]`，按 pack.ts `packagePrefix:"myopenbuild-cli-"`）；`bin "opencode[.exe]"` → `"myopenbuild[.exe]"`（子包内 binary 名）；`destName "opencode-cli[.exe]"` → `"myopenbuild-cli[.exe]"`；`destVer "opencode-cli.version"` → `"myopenbuild-cli.version"`；tmp 前缀 `opencode-cli-` → `myopenbuild-cli-`；注释口径同步。

> 子包名须与 build.ts per-target `name:"myopenbuild-${name}"`（`name=target.replace(binary,"cli")`）及 install 链 unscoped 口径精确一致。destName 改动的跨阶段耦合（Phase 2 Rust `GUI_EXE_NAMES`/`EXCLUDED_SIBLING_BINARIES`/spawn）见边界注——本阶段改口径，Phase 2 闭合 Rust 侧。

- [x] **Step 4: 改 identity 测试 + 验证**

测试断言 name/bin/commands 改 myopenbuild（help-usage `myopenbuild …`）。

```powershell
bun install --registry https://registry.npmjs.org   # 更新 lock：cli name/bin/brand dep（npmmirror 会重写整 lock）
# 从 packages/cli
bun run script/build.ts --single --skip-install   # 验证品牌化构建产出
bun test --timeout 30000 test/debug-config.test.ts test/debug-paths.test.ts test/default-directory.test.ts test/login-alias.test.ts test/mcp-auth-choices.test.ts test/server-connection.test.ts
# 从仓库根（只验 turbo 入口解析，避免全 monorepo 编译）
bun run typecheck --filter=myopenbuild
```

- [x] **Step 5: 提交**

```powershell
git add packages/cli turbo.json packages/desktop/scripts/fetch-cli.mjs bun.lock
git commit -m "feat(cli): rename publish identity to myopenbuild"
```

**Merge checkpoint：** 上游改 Bun build pipeline 须保 binary/define/user-agent/subpkg name 与 turbo `myopenbuild` 入口；build-node 内容标记须与系统提示扫荡同步；上游 bin launcher 包_scope 串随 rename 改。

---

### Task 6: ④ 变换挂载 + updater 端点（structural mounts + Brand endpoints）

**Files:**
- `packages/cli/script/build.ts`（brandTransform 挂载）、`packages/core/script/generate-api-skill.ts`（transformBrandText 挂载）
- `packages/core/src/plugin/skill/opencode/api.md` + `api/*.md`（**再生成产物**，控制器预核增补：test/opencode-api-skill.test.ts 逐字节比对 render() 与已提交文件，挂载后必须 `bun run generate:api-skill` 重生成并提交变更文件；旧 fork 303c52aeb2 同 commit 再生成了 api.md + api/session/index.md）
- `packages/cli/src/services/updater.ts`、`packages/cli/test/updater-install.test.ts`
- `packages/tui/src/component/usage.tsx`（动态 plan 名外科 hoist，见 Step 1 ⚠️ 注）

**依赖：** Task 1（script/brand）、Task 5（build.ts 已 rename）

- [x] **Step 1: build.ts brandTransform 挂载**

```ts
import { brandTransform } from "../../../script/brand/bun"
```

`Bun.build` plugins 数组（L207-218）**插在 `solidPlugin` 之前**（Bun onLoad first-match-wins；brand plugin 先认领 in-scope `.tsx`，自跑 solid transform 再品牌化 JS）：

```ts
plugins: [
  appAssetsPlugin,
  brandTransform(),   // 必须在 solidPlugin 前
  solidPlugin,
  parcelWatcherPlugin, irohBindingPlugin, opencodePtyPlugin, ripgrepPlugin,
  pluginRuntimePlugin, wsReexportPlugin, simulationGraphPlugin, modelsSnapshot,
],
```

> **⚠️ 挂载前必处理（Task 1 质量审查 Important #1，反向过度替换隐患）**：`tui/src/component/usage.tsx`（~L359/370/373/375/380）用 `` `OpenCode ${plan}` `` 组合标题，`plan` 来自 `schema/src/go-refusal.ts` `planName()`（返回 "Go"/"Go Plus"/"Go Teams"）。lexer 逐静态段替换看不到插值值，挂载后这些会渲染成 **"myopenbuild Go…"**，腐蚀保留的上游集成显示名（OpenCode Go/Go Plus/Go Teams 属功能白名单）；**brand check 抓不到**（构建后字面量已无 OpenCode）。这是 v2.6.5 新上游代码（旧 fork usage.tsx 只有静态 "OpenCode Go" 字面量，受 lookahead 保护）。**修法（控制器已预核可行性）**：在 usage.tsx 内 `plan` 计算处旁新增完整字面量选择 `const goName = plan === "Go Teams" ? "OpenCode Go Teams" : plan === "Go Plus" ? "OpenCode Go Plus" : "OpenCode Go"`，把 5 处标题模板（L359/370/373/375/380）的 `OpenCode ${plan}` 替换为 `${goName}`——lexer 看到完整保留名，lookahead 保护生效。**不改 schema `planName()`**（L383/384 body 单独用 `${plan}`，改返回值会腐蚀语义）；L383/384 无 OpenCode 前缀不受影响；L350 静态 "OpenCode Go limit used up" 已受保护不动。或经显式决策记为 documented residual。Task 8 扫荡同样抓不到此反向隐患，须在此外科处理。tui AGENTS.md：experiments 基础设施不可动（本 hoist 不涉及）。
>
> **新鲜二进制复审**：Task 1 的 brand check 13 文件是旧 fork stale dist（gitignored）。本任务构建出 v2.6.5 品牌化 cli dist 后，重跑 `bun script/brand/check.ts --require-targets` 对**新**二进制审计；新上游功能上下文可能需按整段覆盖规则新增 anchored allowance（不放宽 LEAK_PATTERN）。

- [x] **Step 2: generate-api-skill.ts transformBrandText 挂载 + 再生成**

旧 fork 303c52aeb2 的精确形态（faithful port）：头部注释块说明 brand transform（openapi.json 已提交副本保持上游，渲染输出经 transform 品牌化）；`import { transformBrandText } from "../../../script/brand/shared"`；`INDEX_HEADER "# OpenCode HTTP API"→"# myopenbuild HTTP API"`；render() 返回处 `"api.md": transformBrandText(...)` + 每个 group `transformBrandText(content)`。
然后从 packages/core 跑 `bun run generate:api-skill` 再生成，提交变更的 md 文件（api.ts 仅文件集变化时才动）。门：`bun test test/opencode-api-skill.test.ts`（逐字节比对 + 8192 上限）。

- [x] **Step 3: updater.ts Brand 端点 + manifest + curl bin**

`src/services/updater.ts`：
- manifest regex `^myopenbuild(?:-node)?$`（原 `^opencode...`）。
- version-check `${Brand.updateAPIBaseURL}/${channel}/${OPENCODE_ARTIFACT}/${distribution}?current=…`（import Brand）。
- curl method 安装器 `${Brand.siteURL}/install`（原 `https://opencode.ai/v2/install`）；curl bin `~/.opencode/bin/myopenbuild(.exe)`；`-node` endsWith 判定。
- managed/error 显示串 "OpenCode"→"myopenbuild"（④扫荡的一部分，此处随 updater 改）。
- `INSTALL_DIR` 仍 `~/.opencode/bin`（功能路径不改）。

- [x] **Step 4: 改 updater-install 测试 + 验证**

`updater-install.test.ts` 断言 `${Brand.siteURL}/install` + myopenbuild bin/pkg/commands。

```powershell
# 从 packages/core
bun test test/opencode-api-skill.test.ts
# 从 packages/cli
bun test --timeout 30000 test/updater-install.test.ts
bun run script/build.ts --single --skip-install
# 从仓库根（品牌审计独立门）
bun script/brand/check.ts --require-targets   # 对 cli dist 文本 + 二进制审计
```

预期：updater-install 绿；build 产出品牌化二进制（--help USAGE myopenbuild）。**brand check 门序语义（控制器核定）**：check 扫的是二进制裸字节（`binaryBrandLeaks`），而 core/server/plugin-browser 等非 transform 包的显示串要到 **Task 8 才扫荡**——本任务的新鲜二进制审计**预期会暴露待扫荡泄漏**，不可为过门而放宽 LEAK_PATTERN 或给显示串加 allowance。逐条三分类：
1. **功能/上游上下文**（协议值、wire 串、保留集成名池条目等）→ 按整段覆盖规则新增 anchored `BINARY_ALLOWANCES`（Task 1 #23 先例），LEAK_PATTERN 不动；**每条新 allowance 须在 `script/brand/shared.test.ts` binaryBrandLeaks 块加正/负测试用例**（整段覆盖放行 + 扩展词/邻近串不放行，Task 1 纪律），门：从 script/brand 目录 `bun test`；
2. **transform 范围内漏网**（ui/protocol/schema/cli/tui 源码显示串构建后仍泄漏）→ 真 bug，修挂载/transform（本任务职责）；
3. **非 transform 包显示串**（core/server/plugin-browser/plugin/data 等，Task 8 扫荡目标）→ **记录 pending-sweep 清单**（文件+串+上下文）交 Task 8，不加 allowance、不在本任务扫荡。

门绿判据：无第 2 类泄漏；第 1 类 allowance 整段覆盖且不过度放行；第 3 类清单完整记录。Task 8 扫荡+重建后 brand check 须清零。

- [x] **Step 5: 提交**

```powershell
git add packages/cli/script/build.ts packages/core/script/generate-api-skill.ts packages/core/src/plugin/skill/opencode packages/cli/src/services/updater.ts packages/cli/test/updater-install.test.ts packages/tui/src/component/usage.tsx script/brand/shared.ts script/brand/shared.test.ts
git commit -m "feat(cli): mount brand transform and point updater at myopenbuild endpoints"
```

**Merge checkpoint：** brandTransform 必须保持在 solidPlugin 前；api-skill transformBrandText 挂载幸存；updater 端点恒读 Brand；上游改 updater 方法须保 curl/bin/manifest 品牌。

---

### Task 7: ⑥ 安装链（structural + brand，在上游新 base 上重apply）

**Files:**
- 根 `install`、`packages/cli/src/services/retained-image.ts`（+test，**仅 2 行**，见 Step 3 修正）
- `packages/desktop/plugins/ssh/command.js`、`packages/desktop/plugins/wsl/runtime.js`（+service.js 注释；Rune JS 插件远程链。**ssh/bootstrap.js L8 TARBALL_RE 须扫荡**——控制器预核「零身份引用」**误**：v2.6.5 新增 `@opencode/cli-…` tarball 信任 allowlist（L55 校验 npm `dist.tarball`，非上游功能标识乃 fork 自身 tarball URL 校验），改 `myopenbuild-cli-…` 模式匹配 command.js L507 archiveUrl（follow-up commit `fix(cli): rebrand ssh bootstrap tarball allowlist`；`OPENCODE_REMOTE_TARGET` sentinel L132 功能保留）；view/row/model/dialog/locales 显示面归 Phase 2，见 Step 4 边界）
- `packages/cli/src/commands/handlers/pair.ts`（+pair-remote-consent.test.ts）。**ssh-askpass.ts 移除**：控制器核验零身份引用（仅 OPENCODE_SSH_ASKPASS_* env 键，功能白名单），无需改动。

**依赖：** Task 1（Brand）、Task 6（updater curl）

**⚠️ 上游漂移决策点（已预解除，见 Step 1 七条决策）：** v2.6.5 `install` 新增 **CPU-feature 检查块**（SSE4.2/POPCNT/AVX，"OpenCode needs an x86-64 CPU…"，`opencode.ai/docs/troubleshooting` 链接）与 **v1 legacy 包逻辑**（`is_v1`、`opencode-$target` / `@opencode-ai/cli-$target` fallback）。旧 fork diff 删了 `@opencode-ai` fallback；在新 base 上须**重新决策** fork 的 unscoped `myopenbuild-cli-$target` 与上游新 v1 分支如何交互（不可盲 merge）。

- [x] **Step 1: 读上游新 install + 旧 fork diff，定 v1 分支处置**

```powershell
git show main:install   # 旧 fork 品牌化版本
git diff d98c6c183c...main -- install   # fork 意图
# 读当前 install（v2.6.5 新 base，含 CPU 检查 + v1 分支）
```

决策（**控制器已预解除**，核验旧 fork diff 7387B + v2.6.5 新 base 全文）：
1. **is_v1 分支（L237-244）移除**——fork 无 v1 历史包；该分支会装上游 `opencode-$target` tarball，其内 binary 名 `opencode` 与 fork `binary_name=$SOURCE_APP=myopenbuild` 不匹配 → **主动损坏而非 inert**，不可保留。registry 记录。
2. **@opencode-ai 404 fallback（L246-250）移除**——旧 fork 意图；错误品牌上游包 fallback（且注释明言该包无 opencode binary）。is_v1 移除后其 gate 一并消失。
3. **package_scope 机制（L198/202/208/235）移除**——旧 fork 意图：直接 `package_name="myopenbuild-cli-$target"`；metadata 只解析 version（删 `package` 字段解析与校验）。
4. **CPU 检查块（L165-183）保留 + 品牌化**——功能性安全检查（Bun illegal instruction）。"OpenCode needs an x86-64 CPU"→"myopenbuild needs…"；注释 "Bun, which runs OpenCode"→"…myopenbuild"；troubleshooting 链接→`https://myopenbuild.com/docs/troubleshooting#illegal-instruction-at-startup`（与旧 fork docs rebrand 一致；**站点资产依赖**记 registry，与 OAuth logo 同桶，Phase 4/5 站点职责）。
5. **INSTALL_DIR 保持 `$HOME/.opencode/bin`**（功能路径白名单）。
6. 其余显示串照旧 fork diff：APP/SOURCE_APP、banner "myopenbuild Installer"、usage `myopenbuild.com/install`（非 /v2/）、metadata `myopenbuild.com/update/api/latest/cli/npm`、filename `myopenbuild-cli-$target-$version.tgz`、`opencode_path`→`installed_path`、tmp_dir `myopenbuild_install_$$`、**删 install_legacy_shim（opencode2）及其调用**、add_to_path 注释/消息、zshrc 注释、"includes free models"、"Run command"、docs `myopenbuild.com/docs`。
7. **ASCII art banner（控制器预核误，已纠正）**：v2.6.5 base **仍有** block-letter "opencode" wordmark（上游未删，预核「已无」误）；旧 fork 替换为 `echo -e "${MUTED}myopenbuild${NC}"`（`git show main:install` banner 确证）——faithful 替换为简单 wordmark，不留品牌 ASCII art。implementer 已正确 re-derive。

- [x] **Step 2: install 品牌化（新 base 上）**

`APP=myopenbuild`、`SOURCE_APP=myopenbuild`；`package_name="myopenbuild-cli-$target"`（unscoped，删 `package_scope`/`@opencode-ai` fallback）；metadata `myopenbuild.com/update/api/latest/cli/npm`；filename `myopenbuild-cli-…tgz`；**删 `install_legacy_shim`（opencode2）**；banner/docs/tmp-dir 品牌化；usage `curl -fsSL https://myopenbuild.com/install | bash`。**`INSTALL_DIR` 保持 `$HOME/.opencode/bin`**（功能路径）。

- [x] **Step 3: retained-image.ts 探测（控制器修正：faithful 2 行，pattern 保留）**

旧 fork diff 核验（源+测试各 1 行）：`installed(home)` curl-install 探测 `path.resolve(home,".opencode","bin","myopenbuild.exe")`（原 opencode.exe，L64）；配套 test L70 probe case 同步。**hard-link pattern `/^opencode-(?:service|upgrade)-…/` 与 target 名保留 opencode- 前缀**——旧 fork 未改（内部工件名非显示串；且改 pattern 会使旧 fork 安装遗留的 opencode-* 链接失配、sweep/relocate 漏清，过渡期孤儿风险）；test 链接名 fixture/tmp 前缀 `opencode-retained-`/node_modules fixture 路径（测 node_modules 分支，名字无关）均保留。registry 记 residual。

> 整体移动约束：install + updater curl（Task 6）+ retained-image 探测必须同步，否则 Windows 升级/卸载断。

- [x] **Step 4: ssh/wsl 远程链移植到 Rune JS 插件（控制器已逐行映射 v2.6.5 落点）**

旧 `gui-plugins/src/{ssh,wsl}/remote-cli.ts` 源已消亡（旧 diff 存档 t7-old-remote-diff.txt：ssh 12+/12−、wsl 3+/3−、bootstrap binaryPath 1 行、bootstrap.test archiveUrl 断言 1 行、retained-image 1 行）。v2.6.5 落点映射：

**ssh/command.js**（**bootstrap.js L8 TARBALL_RE 另须扫荡**——见 Files 修正，follow-up commit；其余 bootstrap.js 逻辑不动）：
- L445-448 discoverScript：`command -v opencode`→`myopenbuild`；`$HOME/.opencode/bin/opencode`→`…/myopenbuild`；cache glob `.opencode/desktop-ssh/*/opencode`→`*/myopenbuild`
- L476 binaryPath：`desktop-ssh/${version}/opencode`→`…/myopenbuild`
- L507 archiveUrl：`registry.npmjs.org/myopenbuild-cli-${target}/-/myopenbuild-cli-${target}-${version}.tgz`（unscoped tarball 名=包名，与 Task 5 pack.ts/install 口径一致）
- L514 latest：`registry.npmjs.org/myopenbuild-cli-${target}/latest`
- L519 destination + L525 installScript：`.opencode/desktop-ssh/${version}/myopenbuild`；`package/bin/myopenbuild` chmod/verify/mv
- L3 注释 "its OpenCode service"→myopenbuild（注释准确性）
- **L418 state 路径 `opencode/service*.json` 保留**（CLI 功能 state 目录）

**wsl/runtime.js**（v2.6.5  discovery 面远大于旧 fork 单候选——re-derive 全候选 binary 名随 rename）：
- L74-100 DISCOVER_SCRIPT：全部候选 binary 名 opencode→myopenbuild（~/.opencode/bin、PATH 扫描、~/.local/bin、/usr/local/bin、/usr/bin；目录结构保留。fork 无 package-managed 发行，/usr/bin 等候选为 parity 死候选，无害；registry 记录「不再发现上游 opencode 安装」语义）
- L195 installScript：`raw.githubusercontent.com/anomalyco/opencode/v2/install`→`https://myopenbuild.com/install`（旧 fork 意图）；L197 verify `$HOME/.opencode/bin/myopenbuild --version`
- 注释 binary/产品名随 rename（L3/L15/L71/L188/L203/L329/L471/L682 等，准确性）；**L281 PATH-prepend 循环纯目录名保留**
- **保留**：state/config 路径 `opencode`（L114-115 XDG_CONFIG_HOME/opencode、L527/531 state opencode/service*.json）、`__oc_` 内部前缀、函数参数名 `opencode`（内部标识符，脚本引用传入路径）、OPENCODE_* env 键
- **wsl/service.js**：L19 basicAuth user "opencode" **保留**（协议凭据）；L1/L55 注释产品名随 rename

**Phase 2 边界（本任务不动）**：plugins/{ssh,wsl} 的 view/row/model/dialog.js UI 显示串与 locales/*.json 显示值（"Install OpenCode" 等）、updater/whatsnew.js changelog URL、context/sprites.js 注释——桌面显示面品牌化归 Phase 2。**内部标识符永久保留**：`install-opencode` action ID、`opencodeChecks` state 键、i18n 键名（如 onboarding.distroStatus.opencodeMissing——键保留值 Phase 2 品牌化）。desktop AGENTS.md：JS 插件 CommonJS Psychoscript、零 Rust 改动、desktop 无测试不加测试。
> **spec review 补充 Phase 2 pending（Task 7 scope 外，正确未动，控制器归 Phase 2 桌面品牌扫荡）**：ssh/app.js:4（"the host's OpenCode service"）、wsl/app.js:250/505-506（"distro's OpenCode…"、"`opencode serve --service`"）、wsl/machine.js:3（"update OpenCode"）产品名注释；ssh/wsl `plugin.toml:6` description（"OpenCode servers…" UI 显示元数据）。**功能/内部标识保留**：`require("@opencode/plugin")`/`("@opencode/ui")` 模块 specifier、`installOpencode` job kind（wsl/app.js:747）。decode.js（两目录）零身份引用。

**CLI 侧 pair.ts**（控制器已核测试断言）：L77 "This will expose your OpenCode server to the internet." **surgical**（pair-remote-consent.test.ts L114 断言）→ myopenbuild server；lowercase 命令词 7 处 re-derive（L19/69/79/109/114/148/150 `opencode service/pair …`→`myopenbuild …`，binary 已 rename、transform 不触 lowercase；L79 同时被 test L116 断言）；test L114/116 同步。`OpenCode` client import/make 标识符保留。ssh-askpass.ts 零改动。

- [x] **Step 5: 验证 + 提交**

```powershell
# 从 packages/cli
bun test --timeout 30000 test/retained-image.test.ts test/pair-remote-consent.test.ts test/updater-install.test.ts
bash -n install   # Git bash 语法检查（C:\Program Files\Git\bin\bash.exe；无则 WSL）
# JS 插件语法门（desktop 无测试；brand check 只扫 cli dist，对 JS 插件无意义——控制器修正）
node --check packages/desktop/plugins/ssh/command.js
node --check packages/desktop/plugins/wsl/runtime.js
node --check packages/desktop/plugins/wsl/service.js
# 品牌核对：grep 改动文件确认安装链无残留 opencode identity（功能白名单除外）
git add install packages/cli/src/services/retained-image.ts packages/cli/test/retained-image.test.ts packages/cli/test/pair-remote-consent.test.ts packages/desktop/plugins/ssh/command.js packages/desktop/plugins/wsl/runtime.js packages/desktop/plugins/wsl/service.js packages/cli/src/commands/handlers/pair.ts
git commit -m "feat(cli): rebrand install chain and port remote cli to rune plugins"
```

**Merge checkpoint：** 上游每次改 `install`（CPU 检查/v1 分支/legacy fallback）须在新 base 上重apply 品牌并重新决策 v1 交互；retained-image 模式与 INSTALL_DIR/binary 名同步；ssh/wsl 落点随上游 Rune 插件演进。

---

### Task 8: ④ 显示扫荡（mechanical-brand，brand-check 重derive，不盲抄）

**依赖：** Task 1（brand check）、Tasks 2-7（结构性改动先就位，扫荡见最终态）

**原则：** 一个意图——替换 build-time transform 够不到的上游显示名（core/server/plugin/client/plugin-browser/prompts/skill-docs/cli-rs/tests）+ 指向已 rename binary 的 lowercase 命令词（re-derive，旧 fork 全局遗漏）。**用 `bun script/brand/check.ts` + 源码 grep 对 v2.6.5 重derive，不盲抄旧清单**。功能白名单不变。**控制器预核已逐行闭合范围/测试同步/保留边界（下方决策块 BINDING）；implementer 按块执行，块外新发现报告控制器。**

**parity 耦合决策（控制器预核确证，BINDING）：**

cli-rs parity fixtures 由 **未 transform 的 TS 源码**生成（`parity/cli/client.ts command("ts")` = `bun src/index.ts`，sandbox `OPENCODE_CLI_NAME=opencode`；component/oracle/scenario 脚本直接 import TS 源）。故 cli-rs 显示串扫荡分两类：

- **fixture 耦合**（Rust 测试比对 TS 生成的 fixture：output.rs help/errors 字节比对、system.rs assert_dialog E.18b、tool_info_oracle U.5、scenario/pty 帧）→ **必须同步 surgical 改对应 TS 源码**（即使 transform-covered），使 Task 9 再生成的 fixture 与扫荡后 Rust 一致。这是**对旧 fork 的 re-derive 改进**：旧 fork 扫了 Rust args/update/title 却未改 TS commands.ts L79/96/111/421、tool-display.ts、footer.tsx、dialog-update L113/127。**控制器已确证旧 fork 机制**（`git show 46282aaf07`）：该 publish commit 的 commands.ts 源仅改 ROOT（L73 fallback + L74 description），directory/upgrade/uninstall/run 源仍 "OpenCode"，但同 commit 提交的 help fixture 全 5 描述均 "myopenbuild"。brandTransform 是 **build plugin**（`builder.onLoad`，非 runtime preload；parity/cli/bunfig 仅 solid+tui preload，`fixtures` 脚本无 brand preload），fixture 生成跑未 transform 源码 → 旧 fork 全品牌 fixture 必为 **build 派生**（transform 后产物或临时品牌化源码状态），**非源码可复现**：`bun run fixtures` 从源码再生成会产出 "OpenCode" 而打破字节比对（再生成管线潜在红/不可复现，committed fixture 与 Rust 比对虽绿但 stale）。我们须源码同步使 parity **真绿且源码可复现**。
- **直接断言自包含**（Rust 测试硬编码期望/wait_for/contains/json!，无 TS fixture 比对）→ 仅改 Rust + 同步 Rust 测试；对应 TS 源若 transform-covered 且 bun-test-pinned 则按 bun 驱动 surgical 或留 transform，无 parity 约束。

**已确证 fixture 耦合 → TS 源 additions（全 surgical，Task 9 regen）：**

| Rust 扫荡 | TS 源同步 | bun 测试同步 | fixture |
|---|---|---|---|
| args.rs 5 描述 | commands.ts L74/79/96/111/421 | 无 pin | cli/help/*.txt + errors.json |
| update.rs 5 状态 | dialog-update.tsx L88/113/118/123/127 | dialog-update.test L51/52（L113/127 无 bun pin） | E.18b/update-* |
| system.rs L884 Homebrew | **parity/component/E.18b-system.tsx L240 注入串** | — | E.18b/update-unavailable |
| tool_info.rs L250 | tool-display.ts L123 | tool-display.test L30 | U.5/tool-info.json（helper + toolInlineInfo title） |
| sidebar_footer.rs L78 | footer.tsx L57 | sidebar-footer.test L93 | E.14/sidebar+overlay、E.15a/viewer、E.15b/turn、script/counter、rs-theme-colors/*sidebar |

**已确证直接自包含（串不在任何 fixture）：** title.rs L48/91/92（home/fallback 标题无 fixture 比对、title.rs 无内嵌测试）、mini/shell.rs L1995（Linux-only set_title）、permission.rs L647 + footers/permission.rs L243/262（"Tell OpenCode"）、mini/prompt/complete.rs L97（"close OpenCode"）、pane.rs L418（"restart OpenCode" 终端错误，区别于 dialog-update 的 "prompted to restart"）、error_details.rs L172/178（mcp.rs 直接）、machine.rs L363、pair.rs、upgrade.rs L47、service/{stop,ensure,connect}.rs、acp/service.rs、npm.rs L20。

**fixtures 中受保护保留（绝不扫）：** E.16/E.17a 集成目录显示名（"OpenCode"/"OpenCode Console"/"Sign in with OpenCode"/"OpenCode Go"——上游集成 catalog 数据，与 myopenbuild 集成并存）、P.3/corpus.json mermaid 语料源文本（"OpenCode async task/session/client"、"X-OpenCode-Ticket"——渲染器输入数据非产品显示）、E.16/usage-go "OpenCode Go"（keep-list）。

**Files（控制器预核核定，v2.6.5 实际落点）：**

*core src（非 transform scope，全 surgical）：*
- `artifact.ts` L262、`codemode/tool.ts` L376（L197/366/367 注释保留）、`machine/driver.ts` L48（"update OpenCode on this server"；**"opencode-worker" 保留**——legacy worker 名，旧 fork 同）、`mcp/index.ts` L1449/1473、`snapshot.ts` L145、`session/to-session-error.ts` L43 显示 + L44 命令词（L39/67/187 OpenCode Go/Console 受保护保留；注释保留）
- `oauth/page.ts`：全部显示 span（success/error/cancelled messages+footnote、title 后缀、bootstrapScript 内联 fail/ok 副本、WORDMARK aria-label；**SVG path 几何 + L267 注释保留**——旧 fork 同；v2.6.5 span 多于旧 fork 18 行，重derive）
- `plugin/host.ts` L345（`||"OpenCode"` 默认标题；L352 注释保留）、`push/watcher.ts` L75、`plugin/skill.ts` L24 OpencodeDescription（5 处）+ L41 `Skill.Name.make`（**Skill.ID "opencode" 保留**；REPORT_DESCRIPTION lowercase "opencode issue" 保留——旧 fork + test L63 pin）
- `tool/plugin/env-secret.ts` L18/148/195/217、`tool/plugin/opencode.ts` L124（L1/101 标识符保留）、`tool/plugin/websearch.ts` permission description（"Allow OpenCode to search the web…"；**"OpenCode Web Search" provider 名 + 402 消息保留**——allowance）
- `plugin/provider/claude-agent`：tools/server.ts L29、tools/pending.ts L42、language-model/system-prompt.ts L15/20、sync/catch-up.ts L14、claude/sessions.ts L276（**该目录其余 OpenCode 全为注释——保留**）
- skill docs 手扫：`plugin/skill/opencode.md`（大写显示 ~7 处）、`opencode-api.md`（2 处）、`report.md`（2 处）——**opencode.ai/docs URLs、lowercase 命令引用（opencode.md L104/147、report.md L43）、`tools.opencode.*`/`opencode:///`/`opencode.json`/`opencode.log`/`gh --repo anomalyco/opencode` 全保留**（旧 fork 意图：docs 指向上游；registry residual：fork docs 站点上线后复查）
- `plugin/command/initialize.txt` L3 + L15（"repo-local OpenCode config"；`opencode.json` 保留）
- system prompts 5 文件 L1：`plugin/system-prompt/{gpt,gpt-astra,gpt-astra-6.3,gpt-6.2}.txt` + `session/runner/prompt/system.txt`（"running in OpenCode"→myopenbuild；**build-node.ts L84 marker 已期望 myopenbuild**——Task 5；kimi.txt 无 OpenCode 不动）
- **生成产物 `skill/opencode/api.md` + `api/*.md` 归 Task 6 挂载所有，绝不手改**；若 brand check 仍报其泄漏，查生成器而非改 md

*server：* `src/routes.ts`（"The OpenCode API is not ready yet."；无测试断言）
*plugin：* `src/runtime.ts` L32（"not provided by OpenCode"→myopenbuild；**"effect"/"@opencode/plugin" 模块名保留**；无测试断言）
*client：* `src/service-contender.ts` L22（CPU 消息+链接 → myopenbuild.com/docs/troubleshooting#illegal-instruction-at-startup——与 Task 7 install/postinstall 同桶；test/service.test.ts L465 regex 只 pin anchor，无需同步）
*plugin-browser：* `src/machine.ts` L654、`skill.ts` L19/28/44、`tools.ts` L205（**proxy.ts "OpenCode Browser Proxy" realm 功能保留**；package.json description/README/注释保留；无测试断言）

*tui（transform scope 内——**bun-test-pinned 行 + fixture 耦合行 + lowercase 命令词 surgical**，其余大写串留 build transform）：*
- `component/dialog-update.tsx` **L88/113/118/123/127 全 5 行 surgical**（fixture 耦合 E.18b update-available/installing/installed/current；见 parity 块）：L88 "Updating OpenCode"、L113 "restart OpenCode"、L118 installing 模板、L127 "OpenCode is already up to date"→myopenbuild；**L123 "Restart closes OpenCode" 显示 + 同行 lowercase "run opencode"→"run myopenbuild" re-derive**。bun 测试仅 dialog-update.test L51/52 pin L88/118（L113/123/127 无 bun pin，但 fixture 耦合须改源）
- `util/tool-display.ts` **L123 surgical**（`if (provider === "opencode") return "OpenCode"`→"myopenbuild"；fixture 耦合 U.5 webSearchProviderLabel + toolInlineInfo title；**tool-display.test.ts L30 同步** "Web Search via OpenCode"→"Web Search via myopenbuild"；Rust tool_info.rs L250 镜像）
- `feature-plugins/sidebar/footer.tsx` **L57 surgical**（"OpenCode includes free models"→myopenbuild；sidebar-footer.test.tsx L93 pin；**fixture 耦合** E.14/E.15a/E.15b/counter/rs-theme-colors 多场景；Rust sidebar_footer.rs L78 镜像）
- `util/error-details.ts` L11/18 surgical（dialog-mcp.test.tsx L65 pin；Rust error_details.rs 镜像——**直接断言非 fixture 耦合**，mcp.rs 自包含）
- `component/error-component.tsx` **源不动**——L242 issue head 模板与 L121/214/233 均 transform-covered（无 parity fixture import、无 Rust 镜像、无测试断言；旧 fork 对 L242 的 surgical 改动冗余；Task 6 新鲜二进制审计证实此处无泄漏）
- **app.tsx L689/696、attention.ts L35、mini/runtime.lifecycle.ts L183：transform-covered 源不动**（app-lifecycle L259/L460 pin 源 "OpenCode"；终端 home 标题 "OpenCode" 不在任何 parity fixture——title.rs 扫荡自包含，无需改 app.tsx）

*cli（transform scope 内，同 surgical 原则）：*
- `commands/commands.ts` **L74/79/96/111/421 全 5 描述 surgical**（fixture 耦合 cli/help/*.txt + errors.json，见 parity 块；旧 fork 仅改 L74 致 parity 红——re-derive 补全）：ROOT description + directory/upgrade/uninstall/run→myopenbuild；**L73 fallback Task 5 已改勿重复**；无 bun 测试 pin 这些描述
- `commands/handlers/upgrade.ts` **仅 L27 log.warn**（旧 fork faithful；L20 transform-covered）
- `acp/service.ts` L133 description 命令词 + L134 name "Login with opencode"→"Login with myopenbuild" + L140 terminal-auth command/label（**re-derive：旧 fork acp diff 为零——全局遗漏**；AuthMethodID "opencode-login" 协议标识保留；`acp/agent.ts` `agent({name:"opencode"})` 保留；basic-auth username "opencode" 保留；Effect service keys 保留）
- `commands/handlers/machine/common.ts` L33 命令词（re-derive；无测试断言；同文件 "update OpenCode on this server" transform-covered 不动）
- `services/service-config.ts` L367/398 usage errors → myopenbuild（与品牌化 TS USAGE 一致；无测试断言；**Rust service_config.rs usage 保留 opencode——Rust spec 命令词未改，Task 9 决策**）
- `commands/handlers/mcp/auth.ts` L32（`opencode mcp add`→myopenbuild；opencode.json 保留）、`services/port-owner.ts` L56/57 + `server-process.ts` L204（**测试同步见下**）、`services/remote-tunnel.ts` L45 log 命令词（均 re-derive）
- `script/postinstall.mjs` L14/30/210 错误串 + L172 注释 + L197 CPU 消息/链接（同桶）；**L137 tmp 前缀 `opencode-install-` + L15 `opencodeSourceBinary` 键保留**
- `commands/handlers/uninstall.ts` **L159 cleanShellConfig marker 修复**（Task 7 quality review Minor #1，re-derive 旧 fork 遗留缺口：install 写 `# myopenbuild` 但 cleanShellConfig 仅剥 `# opencode` marker → uninstall 后留孤儿注释；PATH entry 经 `.opencode/bin` 仍正确移除故纯 cosmetic，旧 fork 同态）：L159 接受双 marker `((line.trim() === "# opencode" || line.trim() === "# myopenbuild") && entry(lines[index + 1] ?? ""))`；**新增 cleanShellConfig 测试**（现无 uninstall 测试；导出该纯函数 unit-test 字符串变换，TDD red→green）；**install 不动**（faithful，quality review 明示）。stats.ts 等其余 transform-covered 不动（无测试断言）

*cli-rs（**无 build transform——全显示面重derive**；旧 fork 仅扫 args/update/title+排序，v2.6.5 面远大于旧清单）：*
- `cli/src/args.rs`：ROOT description + directory/upgrade/uninstall/run 5 处（**Spec::new("opencode",…) 命令词保留**——Task 9 决策；**fixture 耦合 cli/help+errors → commands.ts L74/79/96/111/421 同步**，见 parity 块）
- `cli/src/commands/pair.rs` L21/23/29/137（display+命令词→myopenbuild；TS pair.ts Task 7 已扫，Rust 镜像）、`machine.rs` L363（"update OpenCode on this server"；**L361/367 "opencode-worker" 保留**——legacy worker 名；同文件内嵌测试 L610 同步）、`upgrade.rs` L47（`opencode upgrade --method`→myopenbuild；**opencode-native 保留**——Rust binary 名未改；TS 侧无此消息镜像；cli/tests/delegate.rs L207-208 同步）
- `tui/src/dialogs/update.rs` 5 处（旧 fork faithful 含 lowercase "then run myopenbuild"；**fixture 耦合 E.18b → dialog-update.tsx L88/113/118/123/127 + parity/component/E.18b-system.tsx L240 注入串同步**）、`features/title.rs` L48/91/92 + doc L88（**"OC | " 保留**；is_fallback 时间戳形状不动；**直接自包含**——home 标题无 fixture 比对、无内嵌测试）、`dialogs/error_details.rs` L172/178（**直接** mcp.rs）、`routes/session/permission.rs` L647（**直接** permission.rs）、`plugins/sidebar_footer.rs` L78（**fixture 耦合 → footer.tsx L57 同步**）、`terminal/pane.rs` L418（**直接**）、`dialogs/pair.rs` L139（命令词，TS pair.ts Task 7 镜像）
- **parity/component/E.18b-system.tsx L240**（Homebrew 注入串 "OpenCode was installed with Homebrew. Run `brew upgrade opencode`"→"myopenbuild was installed…brew upgrade opencode 保留"；fixture 生成器输入，与 system.rs L884 同步；**属 Task 8 源改动非 fixture**）
- `mini/src/shell.rs` L1995（+L1989 输出描述注释；**直接自包含** Linux-only set_title，无 fixture）、`footers/permission.rs` L243/262（**直接**）、`prompt/complete.rs` L97（**直接**，"close OpenCode" 无 fixture）
- `ui/src/tool_info.rs` L250 web_search_provider_name → "myopenbuild"（**fixture 耦合 U.5**：须同步 TS tool-display.ts L123 + tool-display.test L30，见 parity 块；非仅 oracle regen——fixture 由 TS 源生成，源不改则 regen 仍 "OpenCode" 致 parity 永久红）
- `service/src/stop.rs` L43、`ensure.rs` L208、`connect.rs` L599（"opencode service stop"→myopenbuild——指向 TS 背景服务命令）
- `acp/src/service.rs` L64 description 命令词 + L65 name "Login with opencode"→myopenbuild + **L70 terminal-auth**（`command:"opencode"`→myopenbuild 命令词 + `label:"OpenCode Login"`→"myopenbuild Login"；TS acp/service.ts L140 镜像）；**直接自包含**（acp/tests/acp/session.rs L44/48/54/55 硬编码 json!，无 parity fixture——grep 确证）；**L91 agentInfo name "OpenCode" 保留**（ACP 协议身份——与 TS agent({name:"opencode"}) 同决策；TS↔Rust 大小写分歧 upstream-owned）
- `plugin/src/loader/npm.rs` L20（"opencode's package cache"→myopenbuild's；opencode-native 命令保留）
- **保留**：service_config.rs L322/326 usage + L230/281/318/471 docs（Rust spec 命令词 opencode）、local.rs L1020 测试用例标签（测试数据）、usage.rs L268/338（Console/Go 受保护）、其余注释（除 title.rs L88/mini shell.rs L1989 两处输出描述）、测试 fixture 集成 JSON（models/integrations/sidebar/session_view/review_ms34/perf 的 "name":"OpenCode"/"OpenCode Console"/"OpenCode Go"——上游集成模拟数据）、ui/tests dialogs.rs L1079-1095 search fixture、生成文件（opencode-plugin.d.ts、全部 fixtures——Task 9 所有）、crate/import 标识符、mermaid/store/plugin-abi 注释
- **Task 3 已完成、Task 8 无需动**（控制器 grep 确证）：`cli/src/commands/auth.rs`（仅 L661 注释 + L1721/1722 集成测试数据 "OpenCode Console"/"OpenCode Go"——保留）、`tui/src/dialogs/integration/mod.rs`（仅 L172/1518 注释 + L1554-1577 "OpenCode Zen"/"OpenCode Go" 集成 catalog 测试数据——保留）、`cli/src/commands/models.rs`（无 OpenCode）。Task 3 已落排序 pin，剩余 OpenCode 全为受保护上游集成名/注释，无显示扫荡

**测试同步映射（控制器已核断言点）：**
- core：machine-frames L793（仅 "update OpenCode on this server" leg）、mcp/quirks L298 + mcp/resilience L436、oauth-page L9、tool-websearch L241（L471/483 保留）、claude-agent/claude/tools.test L403、**plugin/skill.test L53 name + L55 description（旧 fork 改源未同步测试——曾破坏；re-derive 修复）**、**session-error.test L69/80/92（"opencode service restart"→myopenbuild）**；snapshot.test 无同步（行为断言）
- cli：**test/acp/session.test L40（name+description）/L43（terminal-auth）/L49（description）**、**test/service.test L331/334 + test/service-lifecycle.test L108（port hint）**、**新增 uninstall cleanShellConfig 测试**（双 marker 剥离 + PATH entry 移除 + 无关行保留；Minor #1）；pair-remote-consent Task 7 已同步
- tui：**dialog-update.test L51/52**（L113/127 无 bun pin）、**tool-display.test L30**（"Web Search via OpenCode"→myopenbuild）、**cli/tui/dialog-mcp.test L65**、**feature-plugins/sidebar-footer.test L93**；app-lifecycle/dialog-open/usage-limits 不动（源 pin/受保护/fixture）
- cli-rs：tui/tests/all/system.rs L827/828/884（brew upgrade opencode formula 保留）、permission.rs L202/243/789、mcp.rs L276/278；service/tests/lifecycle.rs L535；cli/tests/service.rs L309、cli/tests/delegate.rs L207-208；acp/tests/acp/session.rs L44/48/54/55（**L38 agentInfo + opencode-login id 保留**）；**parity/component/E.18b-system.tsx L240 注入串**（fixture 输入，非断言）；machine.rs 内嵌测试 L610
- client/plugin/plugin-browser/server：无需同步

**已知 transient（接受，Task 9 消解）：** cli-rs 源扫荡后，**fixture 耦合**测试（output.rs help/errors、system.rs assert_dialog E.18b、tool_info_oracle U.5、E.14/E.15/counter/theme scenario 帧、parity machines）在 Task 9 再生成前红——fixtures 仍旧 "OpenCode" 而 Rust+TS 源已 myopenbuild。**直接断言**测试（permission/mcp/acp/service/delegate/machine 内嵌）同步 Rust 测试后即绿，无红窗。Task 9 `bun run fixtures` 从**已扫荡的 TS 源**再生成 → fixture 变 myopenbuild → parity 真绿（前提：parity 块所列 TS 源 additions 全部就位，否则 regen 仍 "OpenCode" 致永久红）。旧 fork 扫荡+再生成同 commit 但 TS 源未同步（fixture build 派生、源码再生成不可复现，见 parity 块确证）；本计划拆两任务并补 TS 源同步使源码可复现。**绝不手改 fixtures 凑绿**。Task 8 cargo 门按 crate 跑，记录哪些 fixture 耦合用例 transient-red（预期）vs 直接断言用例须绿。

- [x] **Step 1: brand check 定位 + 源码 grep 交叉核（cli-rs 不在二进制扫描内——源码 grep 为准）**

```powershell
# 从仓库根（dist 为 Task 6 构建；Task 7 的 cli 改动在 transform scope 内不影响定位）
bun script/brand/check.ts
```

**Task 6 交接的 99 条 pending-sweep 清单是本步主要输入**（oauth/page.ts ~24 span、skill.ts、system prompts、initialize.txt、opencode-api.md、claude-agent、tool/plugin/*、driver.ts、to-session-error、codemode/tool、mcp/index、artifact、snapshot、push/watcher+plugin/host 默认标题、server/routes、plugin/runtime、plugin-browser、client/service-contender）。按上方 Files 决策块执行；块外新泄漏：功能串→报告控制器定 allowance/registry，显示串→扩扫荡并报告。

- [x] **Step 2: surgical 扫荡（按 Files 决策块逐文件）**

TDD：有测试同步的点先改断言看红，再改源。core/server/plugin/client/plugin-browser 全 surgical；tui/cli surgical 范围 = bun-test-pinned 行 + **fixture 耦合行（见 parity 块：commands.ts 5 描述、dialog-update 5 行、tool-display L123、footer L57）** + lowercase 命令词（其余大写留 transform）；cli-rs 全显示面（无 transform），**fixture 耦合者须同步 TS 源 + parity/component/E.18b-system.tsx L240**。skill docs 手扫对象 opencode.md/opencode-api.md/report.md（**生成 api.md/api/*.md 绝不手改**）。system prompts 5 文件与 build-node marker 一致。cli-rs title.rs 保 `"OC | "`。lowercase 命令词边界见决策块（Rust spec usage/文档命令引用/skill-docs 上游引用保留）。

- [x] **Step 3: 同步配套测试断言（按测试同步映射）**

core 7 文件 + cli 3 文件 + tui 3 文件 + cli-rs 7 文件（映射已列精确行号）。client/plugin/plugin-browser/server 无需同步。

- [x] **Step 4: 验证**

```powershell
# 从 packages/core
bun test test/machine-frames.test.ts test/mcp test/oauth-page.test.ts test/tool-websearch.test.ts test/plugin/skill.test.ts test/session-error.test.ts test/snapshot.test.ts test/plugin/provider/claude-agent/claude/tools.test.ts
# 从 packages/cli
bun test --timeout 30000 test/acp/session.test.ts test/service.test.ts test/service-lifecycle.test.ts test/updater-install.test.ts test/retained-image.test.ts test/pair-remote-consent.test.ts test/uninstall.test.ts
# 从 packages/tui（renderer 测试——先读 .opencode/skills/tui-tests/SKILL.md）
bun test test/component/dialog-update.test.tsx test/cli/tui/dialog-mcp.test.tsx test/feature-plugins/sidebar-footer.test.tsx
# 从 packages/client
bun test test/service.test.ts
# cli-rs（cargo 经包脚本——安装 OpenTUI native；crate 名以 Cargo.toml 为准；fixture 依赖 transient-red 记录不视为失败）
bun run --cwd packages/cli-rs cargo test -p opencode-cli -p opencode-tui -p opencode-tui-ui -p opencode-service -p opencode-acp
# 扫荡后重建 cli dist（600000ms 或 background+输出文件），再品牌审计
# 从 packages/cli: bun run script/build.ts --single --skip-install
# 从仓库根
bun script/brand/check.ts --require-targets   # 预期零泄漏（99 pending 全消解；功能 allowance 覆盖）
# 迭代期受影响包目录 bun typecheck（core/server/tui/plugin-browser/cli/client/plugin）；全量 bun run check 留 Task 10
```

- [x] **Step 5: 提交**

```powershell
git add packages/core packages/server packages/tui packages/plugin-browser packages/client/src/service-contender.ts packages/plugin/src/runtime.ts packages/cli/src packages/cli/script/postinstall.mjs packages/cli/test packages/cli-rs/crates packages/cli-rs/parity/component/E.18b-system.tsx
git commit -m "feat(core): sweep residual display branding across surviving packages"
```
（cli-rs **fixtures** 不动——Task 9 所有；**parity/component/E.18b-system.tsx 是 fixture 生成器脚本（源），属 Task 8**。cargo test 若产生非 fixture 工件变更须调查。不 stage docs/ 计划文件。）

**Merge checkpoint：** 扫荡每次上游 merge 后用 brand check + 源码 grep 重derive（文件移动/新增）；surgical 文件只改断言行 + lowercase 命令词；`"OC | "` 前缀、transform-covered 源串、skill-docs 上游 URL/命令引用、Rust spec 命令词为已知 residual。

---

### Task 9: cli-rs fixtures 再生成（regenerate，绝不手改）

**Files:**
- `packages/cli-rs/crates/cli/tests/fixtures/cli/help/*.txt`、`errors.json`、`commands.json`
- `packages/cli-rs/parity/fixtures/**`（含 E.18b update-* 等）
- `packages/cli-rs/parity/deviations/**`（如需）

**依赖：** Tasks 3/5/6/8（品牌化 + 排序后的 TS CLI 与 cli-rs 源码就位）

**原则：** fixtures 由**未 transform 的 TS 源码**生成（`cli-output.ts`/`parity/fixtures.ts` 跑 `bun src/index.ts` + 直接 import TS 源，**非品牌化构建**——见 Task 8 parity 块确证）。Task 8 已 surgical 扫荡 fixture 耦合的 TS 源（commands.ts 5 描述、dialog-update 5 行、tool-display L123、footer L57、parity/component/E.18b-system.tsx L240）+ cli-rs 排序/品牌，故本任务从**已扫荡的 TS 源**再生成即产出品牌化 fixture，与扫荡后 Rust 字节比对绿。v2.6.5 fixture 集远大于旧 4 help + 6 parity（新增 auth.*/service.*/pair/plugin.* 等）→ 再生成须覆盖全集。**前提**：Task 8 的 TS 源 additions 全部就位，否则 regen 仍产 "OpenCode" 致 output.rs/system.rs 永久红（**绝不手改 fixture 凑绿**）。旧 fork fixture 为 build 派生、源码不可复现；本计划源码同步使再生成可复现。

> **Task 9 预检阻塞解除（控制器决策，BINDING）**：implementer 升级两阻塞，控制器独立核验确证并解除：
> - **Blocker 2（USAGE/root-name 冲突，真实设计矛盾）**：Task 5 改 commands.ts **L73 source fallback="myopenbuild"**（`Spec.make(typeof OPENCODE_CLI_NAME === "string" ? OPENCODE_CLI_NAME : "myopenbuild", …)`，OPENCODE_CLI_NAME 是 build-time declare const）；fixture 从未 transform 源码生成（无 build define），sandbox env `OPENCODE_CLI_NAME:"opencode"`（client.ts L93）是 **process.env，TS 侧从不读**（仅 Rust binary 经 help::name() 读）→ regen 产 USAGE/root-name=**myopenbuild**，而 Rust output.rs PROGRAM/args.rs ROOT=**opencode**（Task 9 决策保留）→ 字节比对 USAGE 行红（DESCRIPTION 已两侧 myopenbuild 匹配）。**计划 L706「commands.json name:opencode 保留」前提与 Task 5 L73 fallback 矛盾**——旧 fork fixture USAGE=opencode+品牌描述乃 build 派生（build define OPENCODE_CLI_NAME=opencode），非源码可复现。**解除=选项 (a) 生成期 define**：给**所有** fixture 录制的 TS-CLI spawn（client.ts command("ts") L24-30 + script/gen/cli-output.ts + commands.ts + generate/drift/fixtures/oracle drivers）加 `--define OPENCODE_CLI_NAME='"opencode"'`（argv 元素 JS 串 `OPENCODE_CLI_NAME="opencode"` 带字面双引号）→ identifier 解析为字面 "opencode"，typeof==="string" true → USAGE/root-name=opencode 匹配 Rust spec；DESCRIPTION 保持 myopenbuild（Task 8 surgical 源串不受 define 影响）。**保全所有 binding 决策**：Rust spec=opencode、TS dev/build fallback=myopenbuild（Task 5）、fixture USAGE/name=opencode（Task 9）、描述品牌（Task 8）、源码可复现（define 是录制命令一部分）。实现 sandbox 既定意图「both sides name themselves opencode」（此前 TS 侧未生效）。**不改** commands.ts L73、**不改** Rust output.rs/args.rs/tree.rs。否决选项 (b) TS env-read override（触 Task 5 产品行+需 deviation）/(c) 反转 Task 9 决策（Rust spec rename，违 binding）/(d) Linux regen（Blocker 2 平台无关仍在）。
> - **Blocker 1（Windows URL.pathname）**：~35 upstream infra 文件（generate.ts/drift.ts/fixtures.ts/script/gen/*/parity/oracle/*/parity/lib/component.tsx/scenarios.test.tsx）用 `new URL(...).pathname` 取文件路径——**标准 URL spec 行为非 Bun bug**（`file:///D:/x`.pathname=`/D:/x`，Linux 无盘符故 `.pathname` 恰对，upstream Linux-centric）；Windows Bun 1.4.5 下 Bun.Glob/Bun.write/node:fs 均 ENOENT/EPERM。**解除=fileURLToPath 机械修复**：`new URL(...).pathname`→`fileURLToPath(new URL(...))`（import node:url），**Linux 字节一致**（fileURLToPath(file:///home/x)=/home/x=.pathname），跨平台正确。属必需环境适配（本机 Windows regen + 未来每次 merge-checkpoint regen），upstream-owned infra 机械修复，记 registry residual。cli-output.ts 用 import.meta.dir 已 Windows-safe（故可独跑）。
> - **commit 结构**：infra A `fix(cli-rs): use fileURLToPath for cross-platform fixture generation`（~35 文件）+ infra B `fix(cli-rs): pin parity cli name to opencode via generation define`（client.ts+gen drivers）+ 纯 regen C `test(cli-rs): regenerate fixtures against branded cli`（fixtures+parity）+ Minor #1 D `test(cli-rs): add positive myopenbuild-first ordering coverage`（Rust test 源）。infra 与 fixture regen 分离。

> **Task 3 质量审查 Minor #1（折入本任务）**：Rust 侧 `auth.rs` `load_integrations` match 与 `model.rs` `POPULAR_PROVIDERS` 两处 pin 缺正向 myopenbuild-first 覆盖（现有 fixtures/tests 无 myopenbuild 行，仅回归保护）。再生成时给现有 tests/all 用例（如 `models.rs` `lists_every_provider_of_the_integration_just_connected`）经 `support::Fake` harness 加一条 myopenbuild provider/integration 行并断言其置顶。

> **Task 9 执行中计划修正（控制器决策，BINDING）——录制环境 + moving-master 选择性采纳**：
> - **Windows 录制环境污染确证**：本机 `bun run fixtures` 全集重录产生远超品牌的环境损伤（U.4b×26 tree-sitter 高亮丢失、P.3/C.3 CRLF、F.8 Windows 路径、E.10a 24h locale、E.11a 选区漂移）。**用户裁定路径 A：WSL Ubuntu 干净 Linux 再生成**（否决路径 B 外科手改 fixture）。WSL 环境控制器去风险：bun 1.5.0 经 npm 免 sudo、bun ICU 默认 en-US（12h 无需 locale-gen）、web-tree-sitter WASM 免编译、grammar 缓存自 Windows 复制（PARITY_GRAMMAR_CACHE）、TZ=UTC、fixtures.ts 纯 TS 无需 cargo。
> - **v2.6.5 committed fixtures 非完全源码可复现（moving-master 陈旧，上游所有）**：WSL 干净重录 delta 含 73 个 .app.json 新增 `GET /api/experimental/flag` 请求（客户端 #66469 晚于 2026-11-22 录制 #63477）、E.11a 选区/E.12 tab 序/P.1 status 行漂移、P.2 CJK 宽度（WSL 环境性）。**修正「再生成须覆盖全集」为选择性采纳**：只 copy-back 严格 branding-only 文件（CLI 6 + E.14×4 + E.15a×2 + E.15b×1 + rs-theme-colors×3 + E.18b×8 + U.5×1 =25，另 counter.json 1 文件 Windows 重录，累计 26）；其余留 HEAD——fork 不采纳上游 moving-master churn（clean re-fork + merge-surface 会计）。drift.ts 本就只覆盖 script/gen+P-ORACLE（app/component fixtures 上游无 drift 门），选择性采纳不违 drift 门。「绝不手改 fixture」原则保持（采纳文件全部机器录制）。
> - **E.14/sidebar + rs-theme-colors light-sidebar 内容分歧**：TS 即使 new-designs:true 仍渲染 MCP-auth-at-top（WSL 重录与 committed 布局字节一致），Rust 渲染 new-designs Context/tokens → 疑似 pre-existing 上游 TS↔Rust 结构漂移（非品牌）。**v2.6.5 基线对照实验裁定**（worktree 224ee6e2b7 跑 app::scenarios）：基线红=上游所有记 registry residual（Task 8「1203 绿」计数复核）；基线绿=fork 引入须查。E.15a/E.15b 纯 footer 品牌陈旧由 regen 消解。
> - **counter.json 冻结轨迹无 TS 录制器**（parity:machines 不写它——交接误称纠正）：经临时 env-gated dump（OPENCODE_TWIN_OUT，仿 OPENCODE_SMOKE_OUT 惯例）从真实 Rust 测试行为重录，branding-only 验证后移除临时码（commit cc3b8eb36b）。
> - **dialog-pair.tsx L71 = Task 8 漏扫 fixture 耦合源**（预检误分类 pair.rs 为直接自包含；E.18b 渲染真实 DialogPair 组件确证）→ 扫荡 commit c13b376457；Rust dialogs/pair.rs L139 + cli pair.rs L137/203 按 plan L601/L602 正确不动。
> - **组合 drift 门（跨环境）**：WSL check:drift 预期仅 plugin-schema.ts 失败（无 cc/cargo，生成 crates/plugin-abi/schema/v2.json 品牌无关协议面）+ P.2 若 locale 不可修；**Windows 侧 plugin-schema.ts 独跑已验证 v2.json 字节不变（143 definitions exit 0）**。两环境合计=完整 drift 覆盖。
> - **git 状态注**：本地 rune-upgrade 跟踪 github/rune-upgrade ahead 23/behind 1——远端多出 d84b6b41d2 乃 Task 5 amend 前旧版（中途取消前推送）。按「分支不推」不动；未来推分支须 force-push 覆盖（公开动作，先经用户确认）。

- [x] **Step 1: 再生成 help/errors/commands fixtures**

```powershell
# 从 packages/cli-rs
bun run generate   # script/generate.ts 跑所有 script/gen/*：cli-output.ts（TS CLI help+usage-error）、commands.ts（命令树）
```

- [x] **Step 2: 再生成 parity fixtures**

```powershell
# 从 packages/cli-rs
bun run fixtures   # parity/fixtures.ts 跑 oracle/component/scenarios，写 parity/fixtures/<step>/
```

- [x] **Step 3: drift 门 + Rust 字节比对**

```powershell
# 从 packages/cli-rs
bun run check:drift   # 重跑生成器+oracle，任何已提交文件变更即 fail；--all 加网络/ICU 依赖生成
cargo test -p opencode-cli output   # help/errors 字节比对（含 color-stripped）
cargo test -p opencode-tui system   # parity dialog 文本/span
```

预期：check:drift 绿（再生成后无漂移）；output.rs/system.rs 字节比对绿。USAGE 命令词在 Rust spec 保持 `opencode`（binary 名未改 Rust spec）——DESCRIPTION/arg 串品牌化，commands.json `"name":"opencode"` 保留（**经生成期 `--define OPENCODE_CLI_NAME='"opencode"'` 实现，非 source fallback——见上方 Blocker 2 解除；TS dev/build fallback 仍 myopenbuild**）。

- [x] **Step 4: 提交**

```powershell
git add packages/cli-rs/crates/cli/tests/fixtures packages/cli-rs/parity
git commit -m "test(cli-rs): regenerate fixtures against branded cli"
```

**Merge checkpoint：** 上游再生成 fixtures → 对 fork 构建再生成，不手 merge；覆盖 v2.6.5 扩展 fixture 集。

---

### Task 10: registry 重写 + 出口核验

**Files:**
- `docs/fork/registry.md`（重写）

**依赖：** Tasks 1-9 全部

- [x] **Step 1: 重写 registry（基线推进 + 显式处置）**

基线从 `v2.5.1`（`d98c6c183c`）推进到 `v2.6.5`（`224ee6e2b7`）。记录本次"栈替换例外"（D6 干净重 fork：意图重放 + 后续 `git merge -s ours main` 接历史），此后恢复"只 merge release tag + rerere"。每条旧意图给显式处置：

| 旧意图 | 处置 |
| --- | --- |
| ① core provider | 移植到 v2.6.5 `provider.ts` Modal→Neon 槽 + `provider/myopenbuild.ts`（createLocalProviderPlugin 兼容）|
| ② ordering（cli/tui/cli-rs）| 移植 re-pin；app catalog `order.ts` 上游已删废弃 → 桌面排序 Phase 2 移植 Rune pickers |
| ③-desktop identity | 上游已删废弃（Electron）→ Phase 2 Rune `win-install/product.rs`/`updater/config.rs` 重建 |
| ③-CLI publish | 移植（name/bin/build/pack/turbo/updater 端点）|
| ④ mounts | cli Bun + core api-skill 移植；Vite mounts 上游已删废弃；Rust transform Phase 2 新方案 |
| ④ sweep | 变换形态——brand-check 对 v2.6.5 重derive |
| ⑤ icons | 二进制/Electron-ui 表面 → Phase 2 Rune icons.ts 再生成（同一 master）|
| ⑤ OAuth | 移植（oauth.ts/litellm.ts 三值）|
| ⑥ install | 移植到上游新 base（CPU 检查/v1 分支重新决策）；ssh/wsl 移植到 `desktop/plugins/*.js` + CLI pair/ssh-askpass；Electron desktop-cli/app i18n 上游已删废弃 |
| ⑦/⑨ release pipeline | Phase 4/5 重建（rune_update 契约见 `docs/fork/rune-feed-contract.md`）|
| cli-rs fixtures | 变换形态——对 fork 构建再生成 |

更新功能白名单段、`BINARY_ALLOWANCES` 计数（**实测更正：26**——Task 1 移植止于 23，Task 6 实增 3（X-OpenCode-Directory/HTTP 402/windows-x64 池邻近），经 import+git 历史验证；执行记录 Task 6「4 条」为计数误，registry 记实测 26=12 functional+10 provider+4 pool）、已知 residual（`"OC | "` 前缀、tar 名 `opencode-image.tar`、dev-mode 上游品牌、lowercase 命令词、lexer 已知盲点、provider 空串 apiKey 绕过 `=== undefined` gate、blanket tools:true、**TS↔Rust model picker 既有 parity 分歧**——TS sortModelOptions pin 3 provider+name 排序，Rust model.rs 11 POPULAR_PROVIDERS 无 name tiebreak（google/openai 序不同）；myopenbuild 两侧一致置顶，upstream-owned 非 fork 回归；model.rs:73 doc comment 引已死 app catalog order.ts 亦 upstream-owned；**协议/内部标识保留**：acp/agent.ts `agent({name:"opencode"})` ACP 身份、standalone/server-connection basic-auth username "opencode"、Effect service keys "@opencode/cli/…"；**re-derive 改进**：acp/service.ts terminal-auth command 词随 rename（旧 fork 遗漏，Task 8 补）；postinstall.mjs 安装期错误串/CPU 消息（旧 fork 遗漏，Task 8 补）；updater.ts retry 命令词 7 处随 rename（旧 fork 遗漏，Task 6 补）；pair.ts lowercase 命令词 7 处随 rename（Task 7）；**包装残留（Task 5 质量审查发现，faithful 保留+追踪）**：`nix/opencode.nix` 装 `dist/cli-*/bin/opencode`（rename 后失配，旧 fork 未动，后续包装任务处置）、`patches/install-korean-ime-fix.sh`（上游已陈旧，引不存在的 packages/opencode 路径）、`.github/workflows/check-test.yml` turbo filter `@opencode/cli^...` 与 `.github/release/*`（publish-npm.sh expected-name gate、opencode2-node archive 名、package/bin/opencode 解包）——Codeup 上 inert 白名单，若回 GitHub CI 须随 rename；`pack.ts opencodeSourceBinary` 死条件（command===binary 两腿皆然，postinstall 泛化回退兼容，继承死代码可选后续清理）；**Task 7 预核 residual**：retained-image hard-link pattern/target `opencode-` 前缀保留（内部工件名，旧 fork 意图，避免过渡期旧链接孤儿）；WSL DISCOVER_SCRIPT 全候选改名后不再发现上游 opencode 安装（fork 远程链只管 myopenbuild，/usr/bin 等成 parity 死候选）；ssh-askpass.ts 零身份引用无需改动；**Phase 2 桌面显示面边界**：plugins/{ssh,wsl} view/row/model/dialog UI 串+locales 显示值、updater/whatsnew changelog URL、Rust features/connect 品牌化——内部标识符（install-opencode action、opencodeChecks、i18n 键名）永久保留）。剔除陈旧行 `plugin/src/gui/vite.ts` 挂载（**更正：main 上存在**（blob 55c5df15），v2.6.5 上游整 gui 树删除——剔除理由为上游已删非 main 不存在）。merge-surface 会计按 `git diff v2.6.5...HEAD` 重算。

- [x] **Step 2: 出口判据逐项核验**

```powershell
# 从仓库根
bun run check                          # 判据 1：lint + typecheck 绿
# 判据 2：品牌审计须对最终源码的新鲜构建——先从 packages/cli 跑
#   bun run script/build.ts --single --skip-install（Task 9 若已重建且此后无源码改动可复用）
bun script/brand/check.ts --require-targets   # 判据 2：品牌审计绿（零泄漏）
# 判据 2：shared + fuzz 绿——从 script/brand 目录跑 bun test（根 guard 阻止显式路径）
# 定向测试（判据 3）
# packages/core: bun test test/plugin/provider-myopenbuild.test.ts test/mcp/oauth.test.ts
# packages/cli: bun test --timeout 30000 test/updater-install.test.ts test/auth-login-choices.test.ts test/auth.test.ts
# packages/tui: bun test test/cli/cmd/tui/integration-options.test.ts test/cli/cmd/tui/model-options.test.ts test/component/dialog-update.test.tsx
# packages/cli-rs: cargo test -p opencode-cli auth output; cargo test -p opencode-tui integration model system
# 从 packages/cli-rs（判据 4）
bun run check:drift
# 判据 5/6
git status --porcelain                 # 洁净
git log --oneline -12                  # 每任务组 conventional commit
```

- [x] **Step 3: 提交收尾 + 汇报**

```powershell
git add docs/fork/registry.md
git commit -m "docs(fork): rewrite registry for v2.6.5 baseline with intent dispositions"
```

向用户汇报出口判据结果 + Phase 2 待办（Rune 桌面身份/品牌、rust.ts 生成器、桌面排序 pickers、icons Rune 表面、scheme/publisher/binary 进 Brand）。然后以本阶段产出为输入，用 writing-plans 写 Phase 2。

**Merge checkpoint：** registry 是意图真源；每次上游 merge 后基线推进 + 逐组 reconcile + 重跑 brand check/check/定向测试。

---

## 建议 subagent 分组（DAG）

- **Group A**：Task 1（foundation，必须最先，solo）
- **Group B**：Tasks 2/3/4（provider/ordering/oauth，Task 1 后可并行；各自独立测试）
- **Group C**：Tasks 5→6（CLI 身份 → 挂载/updater，顺序，共触 build.ts）
- **Group D**：Task 7（install + 远程链）
- **Group E**：Task 8（显示扫荡，结构性改动就位后）
- **Group F**：Task 9（fixtures 再生成）
- **Group G**：Task 10（registry + 出口）

每组：fresh implementer（携带对应 Task 全文 + 设计第 2 节 + 探索结论）→ spec-compliance review（只读）→ 必要时 quality review。环境/机械步骤控制器可 inline 接管。

## 风险与决策点

1. **install 上游漂移**（Task 7）：v2.6.5 新增 CPU 检查 + v1 legacy 分支；fork unscoped 包名与 v1 分支交互须显式决策，不盲 merge。
2. **build-node 内容标记**（Task 5/8 交叉）：`assertTextImportsInlined("You are an AI agent running in OpenCode")` 须与系统提示扫荡同步改 myopenbuild，否则 build-node 断。
3. **provider-packages lint 子门**（Task 2）：`bun run lint` 含 core `provider-packages.ts --check`；新 provider 须满足，必要时登记。
4. **brand check scope 重derive**（Task 1/8）：不盲抄 Electron 包列表；按 v2.6.5 实际树 glob 重derive，desktop TS scope 移除（Rust 属 Phase 2）。
5. **测试 helper 兼容**（已核验）：provider 测试 helper 与 vllm 同构，可近乎原样重放；若上游改 helper 按 vllm 参照适配。
6. **fixtures 全集**（Task 9）：v2.6.5 fixture 集远大于旧 fork，再生成须覆盖新增 auth.*/service.*/pair/plugin.* 等。
7. **站点资产依赖**（Task 4）：OAuth logo_uri 须站点 serve `/web-app-manifest-512x512.png`（发版管线职责）。
8. **fetch-cli 跨阶段耦合**（Task 5 Step 3b）：`fetch-cli.mjs` destName 改 `myopenbuild-cli[.exe]` 后，Phase 2 须对齐 Rust `updater/config.rs` `GUI_EXE_NAMES`/`EXCLUDED_SIBLING_BINARIES`（含 `opencode-cli`）与 spawn 名；Phase 1 出口不重建桌面，transient 不一致可接受但 Phase 2 必须闭合。
9. **动态 plan 名反向过度替换**（Task 1 质量审查 Important #1，Task 6/8 处理）：`tui/usage.tsx` `` `OpenCode ${plan}` ``（plan=Go/Go Plus/Go Teams）挂载 brandTransform 后静态段被改成 "myopenbuild Go…"，腐蚀保留集成名且 brand check 抓不到。Task 6 挂载时外科 hoist 成完整字面量（"OpenCode Go"/"OpenCode Go Plus"/"OpenCode Go Teams"）使 lookahead 生效，或显式决策记 residual；registry 记录。
10. **Brand 常量陈旧注释 + 新鲜二进制复审**（Task 1 Minor #3）：`packages/brand/src/index.ts` `updateBaseURL` 注释仍写 "Desktop electron-updater feed root"（Electron 已死）——Task 1 照搬正确，Phase 2 Rune updater 落地时更新注释并记 registry。Task 6 构建 v2.6.5 新 cli dist 后须重跑 `brand check --require-targets`（Task 1 的 13 文件是旧 fork stale dist）。

## 探索证据存档

三份 explore 报告 + 原始 diff 捕获 under `C:\Users\Administrator\AppData\Local\Temp\opencode\`：`fork-stat.txt`、`fork-names.txt`、`g1-provider.txt`、`g2-order.txt`、`g3-publish.txt`、`g4-brand.txt`、`g4c-sweep.txt`、`g56-oauth-install.txt`、`fixture-sample.txt`、`install-upstream.txt`、`current-landing.txt`、`survival*.txt`、`final-checks.txt`、`old-myopenbuild-provider.ts`、`old-myopenbuild-provider.test.ts`。implementer 需要原始 hunk 时取用。

## 执行记录

- **Task 1 ✅**（commit `64fd316470`，9 文件 +1223）：packages/brand + bun.ts + fuzz.test 与 main 字节一致；scope 重derive（FORK_SOURCE→ui|protocol|schema|cli|tui，I18N_FILE→+data；ui i18n 63 文件、data/app i18n 17）；check targets 仅留 cli dist；allowance #23 新增（musl 池 `"OpenCode account"`+可打印尾字节，整段覆盖、不过度放行，spec+quality 双审判定可接受）。门：bun install --registry npmjs 最小 lock +5；script/brand 目录 bun test 58 pass/0 fail/149 expects；brand check 13 files passed；--require-targets 反空洞验证过。spec review ✅、quality review Yes（无 Critical）。Important #1（usage.tsx 动态 plan 名反向过度替换）已记风险 #9 交 Task 6/8；Minor #2（prose 负例补 pin）由 implementer 跟进；Minor #3（Brand 陈旧注释）记风险 #10 交 Phase 2。环境教训（npmmirror registry、根 test guard）已入执行约定。
- **Task 1 跟进 ✅**（commit `2c8cf7f8cb`）：prose 负例 `"\x00OpenCode account is required\x00"` 补 pin（仍泄漏），58 pass/150 expects。Minor #2 闭合。
- **Task 2 ✅**（commit `04480a5f51`，5 文件 +244）：provider/myopenbuild.ts + 测试与 main blob 字节一致（6353272…/e33acea…）；注册 Modal→Myopenbuild(factory)→MyopenbuildKey→Neon，OpencodePlugin/internal.ts 不动；dep 字母序、lock +1。门：3 pass/0 fail/11 expects + provider-packages --check exit 0 + rerun-each 5 随机序 15 pass。spec ✅（18 项证据）、quality Yes（生产激活路径 traced：plugin.ts 顺序激活 + state.ts 注册序 transform + integration.ts ensure() 重建，factory-before-key 不变量真实成立）。**Task 10 registry residual 须记**：空串 apiKey 绕过 `=== undefined` gate（探测无 bearer 收 401，继承 fork 行为，无害）；blanket tools:true（设计 residual）。未来覆盖建议（非本阶段）：default origin make() 路径、/connect connection credential 路径。
- **Task 3 ✅**（commit `45c1f494bf`，11 文件 +59/−15）：7 处排序 pin（cli login/shared、tui dialog-integration/model-options、cli-rs auth/integration/model）+ 6 测试面 TDD red→green（mid-input 放置须 pin 才过）。门：cli 14 pass（--timeout 30000）、tui 15 pass、cargo cli auth 11 pass、cargo tui lib 12 + tests/all 76 pass/3 ignored（perf by design）、cargo fmt --check 绿。spec ✅、quality Yes（TS↔Rust 全序 parity 成立、stable sort 一致、fallback 语义保持、`// fork:` marker 可 grep）。适配：help rebrand hunk 留 Task 5；cargo 1.99 单 positional filter → `-- integration model`；PRIORITY 竖排（rustfmt max_width=120）。Minor #1（Rust load_integrations/POPULAR_PROVIDERS 缺正向覆盖）折入 Task 9；上游既有 model picker parity 分歧 + model.rs 陈旧 doc comment 记 Task 10 registry（upstream-owned）。环境教训：cli 测试须 --timeout 30000（既有 subprocess 测试本机临界 5s），已入执行约定并更新全部 cli 门命令。
- **Task 4 ✅**（commit `6c07b64a79`，3 文件 8+/8−）：oauth.ts clientMetadata 三值 + litellm.ts client_name/instructions + oauth.test.ts 断言（TDD red 44/1→green 45 pass/133 expects）。白名单确认未动：CLIENT_METADATA_URL（opencode.ai/oauth/opencode/client.json）、clientInfo.name。litellm sanity 15 pass。spec ✅ 含轻量质量判定（字符串精确、断言 pin 真实 DCR payload、无越界扫荡）——机械任务按计划「必要时 quality review」条款免独立质量审。**Group B（2/3/4）闭合。**
- **Task 5 预检（控制器）**：vite-host 消费者恰为计划 4 dev 文件；无其他 workspace 包依赖 @opencode/cli（改名封闭）；旧 fork commands.ts 改 fallback+description（归 Task 8）；**增补 Task 8**：acp/service.ts terminal-auth command 词随 rename（旧 fork 遗漏）；acp/agent.ts ACP name、basic-auth username、Effect service keys 保留（协议/内部标识）。Task 7 install 七条决策已预解除（is_v1 移除——非 inert 乃主动损坏；fallback/package_scope 移除；CPU 检查保留+品牌化；INSTALL_DIR 保持）。
- **Task 5 ✅**（commit `03cce1231c`，24 文件 +142/−182；中途取消一次，原会话续接补齐测试/lock/门后 amend 闭合）：CLI 发布身份 clean rename——package.json name/bin/brand-dep、bin git mv+opencode2 删、build/build-node/pack/vite.node.config、4 dev imports、Dockerfile、turbo、fetch-cli.mjs、service-smoke 一行（旧 fork publish 意图，初版清单遗漏经跟进补入并 smoke 全生命周期 exit 0）、commands.ts 仅 L73 fallback（控制器批准例外：测试从源码跑无 define）、6 identity 测试 TDD red 9/6→green 15 pass/101 expects。门：build --single --skip-install 产出 dist/cli-windows-x64/bin/myopenbuild.exe（276MB，subpkg name myopenbuild-cli-windows-x64，--version/--help USAGE 品牌化，DESCRIPTION 仍 OpenCode 属预期 pre-Task 6/8）；turbo --filter=myopenbuild 1/1 绿（2336 文件无类型错）；lock 经 spec+quality 双重程序化证明身份级惰性（1361 specs 零增减、sha512 零变化、1479→1461 纯 hoist 去重、6 linux-gnu 包 libc 元数据、无 mirror URL）。spec ✅（10 项证据）、quality **Yes**（零 Critical/Important；命名契约五面机械一致、legacyCommand 删除超旧 fork 完整度、白名单外科保留且 basic-auth 仍被积极断言）。Minor 处置：nix/opencode.nix+patches/install-korean-ime-fix.sh+.github CI/release 脚本包装残留记 registry 追踪（faithful 保留）；pack.ts opencodeSourceBinary 死条件继承保留；postinstall.mjs 显示串增补入 Task 8（不入二进制 brand check 抓不到，旧 fork 亦遗漏）；build-node 标记 transient 与 acp terminal-auth transient 由 Task 8 闭合；fetch-cli destName↔Rust 耦合 Phase 2 闭合（代码现场已注释）。commit 混入 5 行计划文档编辑（已发生，接受；后续任务指示 implementer 不 stage 控制器计划编辑）。
- **Task 6 预检（控制器）**：brand check 门序语义核定——check 扫二进制裸字节（binaryBrandLeaks），非 transform 包显示串 Task 8 才扫荡 → Task 6 新鲜二进制审计预期暴露待扫荡泄漏，三分类门（功能→anchored allowance+正/负测试；transform 漏网→必修 bug；非 transform 显示串→pending-sweep 清单交 Task 8，不加 allowance 不越界）。Task 8 扫荡后重建再审计须清零；Task 10 出口对新鲜构建审计。api-skill 再生成缺口补入：opencode-api-skill.test.ts 逐字节比对 render() 与已提交 md，挂载后必须 generate:api-skill 再生成并提交（旧 fork 303c52aeb2 精确形态已核：注释块+import+INDEX_HEADER+render 返回双 wrap；该 commit 再生成 api.md+api/session/index.md）。Brand 导出面确认（siteURL/updateAPIBaseURL），cli 已有 @myopenbuild/brand dep。usage.tsx hoist 方案预核（goName 完整字面量，5 处标题模板，不动 planName/body/experiments）。updater 旧 fork 10 hunks 精确核（t6-old-updater-diff.txt）：大写未改串归 transform（L52/248/413/544/553，测试不断言）；lowercase retry 命令词 7 处 re-derive（L249/334/381/462/545/584/602）；brew formula/URL/installedFormula 检测功能保留。test diff 65+/65−（t6-old-updater-test-diff.txt）：node define gate opencode2-node→myopenbuild-node 双侧；brew 引用与 opencode-ai@1.0.0 负 fixture 保留。build.ts 挂载精确形态核（import+首匹配注释+appAssetsPlugin 后 solidPlugin 前；旧 fork 仅 build.ts 挂载，build-node/vite.node 零挂载）。
- **Task 7 预检（控制器）**：旧 fork 远程链 diff 全核（t7-old-remote-diff.txt 7550B：ssh remote-cli 12+/12−、wsl 3+/3−、bootstrap binaryPath+test 各 1、retained-image 源+test 各 1）。v2.6.5 落点逐行映射：ssh/command.js L445-448/476/507/514/519/525（bootstrap.js 零引用）；wsl/runtime.js DISCOVER_SCRIPT L74-100 全候选+installScript L195/197（L281 纯目录保留；state/config opencode 路径保留；service.js basicAuth user 保留）。**计划修正**：retained-image pattern opencode- 保留（旧 fork 未改，内部工件名+过渡期孤儿风险）仅 2 行 faithful；ssh-askpass.ts 零身份引用移除清单；pair.ts L77 surgical（pair-remote-consent.test.ts L114/116 断言）+lowercase 命令词 7 处；Step 5 门修正（brand check 对 JS 插件无意义→node --check 语法门+grep 核对；补 retained-image/pair-remote-consent 测试）。Phase 2 边界：插件 UI 显示串/locales 值/whatsnew changelog URL；内部标识符（install-opencode/opencodeChecks/i18n 键）永久保留。desktop AGENTS.md 约束注入：CommonJS Psychoscript、零 Rust 改动、desktop 无测试。
- **Task 6 ✅**（commit `9cd20a72e7`，9 文件 +125/−93）：build.ts brandTransform 挂载（appAssetsPlugin 后、solidPlugin 前，首匹配注释）；usage.tsx hoist（goName 完整字面量 "OpenCode Go"/"OpenCode Go Plus"/"OpenCode Go Teams"，5 处标题模板 L359/370/373/375/380 改 `${goName}`，不动 planName/body/experiments——风险 #9 闭合）；generate-api-skill.ts transformBrandText 挂载（注释块+import+INDEX_HEADER+render 双 wrap，旧 fork 303c52aeb2 faithful）+ generate:api-skill 再生成提交 md；updater.ts 10 hunks（manifest regex/version-check Brand.updateAPIBaseURL/curl install+bin/managed 显示串）+ 7 lowercase retry 命令词 re-derive（L249/334/381/462/545/584/602）；updater-install.test blob 字节一致；4 条新 anchored BINARY_ALLOWANCES（整段覆盖、fail-closed）。门：script/brand 目录 bun test 58 pass/0 fail/154 expects；updater-install 绿；build --single --skip-install 产出品牌化二进制；**brand check exit 1 含 99 条 category-3 泄漏（预期 pre-Task-8）+ 零 category-2**（门序语义符合 Task 6 预检三分类）。spec review ✅（所有门独立重跑；allowance fail-closed 健全；99 泄漏全 category-3 pending-sweep 清单完整交 Task 8）。quality review：1 Important（shared.ts 池邻近注释 "8-byte length field" 误——实为 u32 字段值 8）+ 2 Minor（re-triage 指引子句；usage.tsx hoist 机制/防简化注释）。
- **Task 6 跟进 ✅**（commit `91dcd3bbb2`，comment-only 2 文件 +6/−3，无 amend）：控制器批准全部 3 项 quality 发现，修复轮提交（shared.ts 池邻近注释 L79-82 纠正 u32 字段值 8；re-triage 指引；usage.tsx hoist 防简化注释）。58 pass/154 expects 不变。控制器 git show 核验 comment-only。**Task 6 全闭合。**
- **Task 8 预检（控制器）**：全落点逐行核（旧 cli-rs diff 全读 t8-old-clirs-diff.txt、旧 cli/tui diff、skill-docs diff）：machine.rs L363 显示 + L610 内嵌测试同步（L361/367 opencode-worker 保留）；upgrade.rs L47（opencode-native 保留，无 TS 镜像，cli/tests/delegate.rs L207-208 同步）；dialogs/pair.rs L139；acp service.rs L64/65/**L70 terminal-auth**（L91 agentInfo "OpenCode" 保留——协议身份）；auth.rs/integration/mod.rs/models.rs **Task 3 已完成无 Task 8 工作**（grep 确证仅受保护集成名/注释）；error-component.tsx **源不动**（L242 transform-covered，无 parity consumer/无 Rust 镜像/无测试 pin，旧 fork surgical 冗余）。**parity 耦合调查（关键新发现，已确证）**：fixture 由未 transform TS 源生成（client.ts command("ts")=bun src/index.ts；parity/cli/root bunfig 仅 solid+tui preload；brandTransform 是 build plugin 非 runtime；fixtures 脚本无 brand preload）。`git show 46282aaf07` 确证旧 fork publish commit 源仅改 ROOT 但同 commit help fixture 全 5 描述品牌化 → 旧 fork fixture **build 派生、非源码可复现**（再生成管线潜在红）。**分类**：fixture 耦合（须同步 TS 源）= args.rs↔commands.ts L74/79/96/111/421、update.rs↔dialog-update.tsx L88/113/118/123/127、system.rs L884↔parity/component/E.18b-system.tsx L240 注入串、tool_info.rs L250↔tool-display.ts L123（+test L30）、sidebar_footer.rs L78↔footer.tsx L57（+test L93）；直接自包含（串不在任何 fixture，grep 确证）= title.rs/mini shell.rs/permission.rs/footers permission.rs/complete.rs/pane.rs/error_details.rs/machine.rs/pair.rs/upgrade.rs/service/{stop,ensure,connect}.rs/acp service.rs/npm.rs。受保护 fixture 保留 = E.16/E.17a 集成 catalog 名、P.3 mermaid 语料、OpenCode Go。**计划修正写入**：parity 耦合决策块（BINDING）、tui 段（dialog-update 全 5 行 + tool-display 移入 surgical + footer fixture 耦合标注）、commands.ts 全 5 描述、cli-rs 段（args/update/sidebar fixture 耦合标注 + tool_info 纠正 + E.18b 脚本源改动 + title/mini 自包含）、测试同步映射（tool-display.test L30 + E.18b L240 + delegate L207-208 + machine L610）、known-transient 语义澄清（fixture 耦合 transient-red vs 直接断言即绿）、git add 增 parity/component/E.18b-system.tsx（源非 fixture）、acp L70、Task 3 无工作注。**Task 8 范围/测试同步/保留边界全闭合，待 implementer。**
- **Task 7 ✅**（主 commit `064bf04319`，8 文件 +65/−108）：install 品牌化（APP/SOURCE_APP=myopenbuild、banner "myopenbuild Installer"、usage myopenbuild.com/install 无 /v2/、metadata myopenbuild.com/update/api/latest/cli/npm 仅解析 version、filename myopenbuild-cli-$target-$version.tgz、opencode_path→installed_path、tmp_dir myopenbuild_install_$$、add_to_path/zshrc 注释、includes free models/Run command/docs myopenbuild.com/docs）；**结构移除** package_scope 机制→直接 unscoped package_name、is_v1 分支、@opencode-ai 404 fallback、install_legacy_shim（opencode2）def+call；**CPU 检查块保留+品牌化**（决策 4，troubleshooting 链接 myopenbuild.com/docs/troubleshooting#illegal-instruction-at-startup）；**INSTALL_DIR=$HOME/.opencode/bin 保留**；http_status URL 简化（unscoped 无 %2f）。retained-image.ts **仅 L64** probe opencode.exe→myopenbuild.exe + test L70 同步（**L12 pattern/L28 target opencode- 前缀保留**）。pair.ts L77 display surgical + 7 lowercase 命令词（L19/69/79/109/114/148/150）+ test L114/116 同步（OpenCode import/make 标识保留）。ssh/command.js discoverScript（command -v/.opencode/bin/cache glob）+binaryPath+archiveUrl/latestMetadataUrl（unscoped myopenbuild-cli tarball）+installScript destination/package/bin ×3+L3 注释（state 路径 opencode/service*.json + OPENCODE_SSH_* sentinel 保留）。wsl/runtime.js DISCOVER_SCRIPT 全候选 binary 名（目录保留）+installScript URL→myopenbuild.com/install+verify binary+注释（config/state 路径/__oc_/函数参数 opencode/OPENCODE_* env/PATH-prepend 目录保留）。wsl/service.js L1/L55 注释（**L19 basicAuth user "opencode" 保留**）。ssh-askpass.ts 独立核验零身份（仅 OPENCODE_SSH_ASKPASS_* env）无改动。门：cli **48 pass/4 skip（平台条件）/0 fail/231 expects EXIT 0**（retained-image hard-link 测试须同卷 temp——Windows 跨卷 EXDEV，TMP/TEMP 置 D: 后真验行为，CI 同卷正常）；bash -n install EXIT 0；node --check ssh/command.js+wsl/runtime.js+wsl/service.js 全 EXIT 0；grep 8 文件仅白名单残留。
- **Task 7 跟进 ✅**（commit `f5d2b16a6f`，1 文件 1+/1−，无 amend）：**控制器决策——bootstrap.js L8 TARBALL_RE 扫荡**。implementer 升级发现预核「bootstrap.js 零身份引用」**误**：v2.6.5 新增 `@opencode/cli-…` tarball 信任 allowlist（L55 校验 npm dist.tarball，匹配则直用否则 fallback command.archiveUrl）。**非上游功能标识**（区别于 winget Anomaly.OpenCode/basic-auth username），乃 fork 自身 tarball URL 校验 → 改 `myopenbuild-cli-[A-Za-z0-9-]+/-/myopenbuild-cli-[A-Za-z0-9.+-]+\.tgz`（镜像原结构 + unscoped 命名，匹配 command.js L507 archiveUrl）。门：node --check EXIT 0；grep 仅 L132 OPENCODE_REMOTE_TARGET sentinel（功能保留）；**regex 语义经 CommonJS sandbox 对真实 archiveUrl 输出验证：12 canonical fork URL（6 target×2 version 形）全匹配，上游 @opencode/off-host 全拒→fallback，allowlist 防御语义不变**（消除 always-fallback 死路）。OPENCODE_REMOTE_TARGET 其余逻辑不动。
- **Task 7 三 concern 控制器处置**：①bootstrap TARBALL_RE→扫荡（跟进 commit，预核误纠正）；②**ASCII art RATIFIED**——预核决策 7「base 已无 ASCII art」**误**，v2.6.5 仍有 block-letter "opencode" wordmark，implementer 替换 `echo -e "${MUTED}myopenbuild${NC}"` 经 `git show main:install` banner 确证 **faithful 旧 fork**（计划决策 7 已纠正）；③测试 temp 跨卷 ACCEPTED（环境性非源问题）。**Task 10 registry residual 须记**：is_v1/@opencode-ai fallback/package_scope/install_legacy_shim 移除（fork 无 v1 历史，is_v1 主动损坏非 inert）；retained-image opencode- pattern/target 保留（内部工件名，避免过渡期旧链接孤儿）；WSL DISCOVER_SCRIPT 全候选改名后不再发现上游 opencode 安装（/usr/bin 等 parity 死候选）；bootstrap TARBALL_RE 品牌化（fork tarball 信任）；站点资产依赖 myopenbuild.com/install + /update/api/latest/cli/npm + /docs/troubleshooting#illegal-instruction-at-startup + /docs（Phase 4/5）。**spec review ✅**（独立逐行核 9 文件 + install 与 main:install 字节一致除 CPU 块/filename  cosmetic 移动 + 门重跑 48 pass/4 skip/0 fail/231 expects + bash -n/node --check ×4 EXIT 0 + bootstrap regex 经验证 24/24 canonical match/13/13 reject 含 spoof/traversal + 全非 Phase-2 插件 JS 残留扫荡无遗漏；ssh-askpass.ts 零改动、Phase 2 零侵入确证）。scope 外注释/description 残留归 Phase 2（见 Step 4 补充）。**quality review ✅ Ready to merge**（零 Critical/Important；结构移除无 dangling ref、error handling 全 edge case 保留、TARBALL_RE anchored 无 spoof/ReDoS、install↔pack↔ssh↔updater↔retained-image 契约端到端同步经真行为测试验证；filename cosmetic 移动 justified 匹配新 base 序）。**2 Minor 处置**：①install↔uninstall shell-config marker 失配（install 写 `# myopenbuild`、cleanShellConfig 仅剥 `# opencode` → 孤儿注释，PATH entry 仍正确移除纯 cosmetic，旧 fork 同态）→ **归 Task 8** cli re-derive（uninstall.ts L159 双 marker + 新增 cleanShellConfig 测试，install 不动）；②commit scope `fix(cli)` 仅触 desktop bootstrap.js（cosmetic，已提交不重提，未来注意）。**Rec 处置**：TARBALL_RE backreference 加固**decline**（理论 robustness——威胁需 registry/publisher 妥协攻击者已控包、上游同 looseness、faithful port，AGENTS.md 原则）；endpoints 已 tracked（Phase 4/5）；retained-link opencode- 前缀 load-bearing 已 registry。**Task 7 ✅ 闭合（Group D 完成）。**
- **Task 8 ✅**（commit `454f1a9cea`，99 文件 +235/−182）：显示扫荡按 BINDING Files 块全 8 包组执行（core 27 src+9 test、server/plugin/client/plugin-browser、tui 4 src+4 test、cli 11 src+postinstall+4 test 含新 uninstall.test.ts 6 测试、cli-rs 29 src+7 test+E.18b-system.tsx L240）。TDD 全程（断言先红后源）。**fixture 耦合 TS 源 additions 全就位**（commands.ts ×5、dialog-update ×5、tool-display L123、footer L57、E.18b L240 保 brew formula）供 Task 9 regen。uninstall.ts L159 双 marker 修复（Task 7 Minor #1）+ 新测试。门：core **299 pass/1 skip/0 fail**（300 测试 27 文件；implementer 报 309 为计数小差异，0 fail 确证）、cli 96/11 skip/0、tui 30/0、client 23/3 skip/0；7 包 typecheck 净；dist 重建 exit 0 新鲜 276MB myopenbuild.exe；**brand audit --require-targets 零泄漏 exit 0（99 条 Task-6 pending 全消解）**；cargo acp 22+66/cli 132 unit+13/service 43/tui 135 unit+1203 integration/tui-ui 54 unit+79 integration 绿。**12 fixture 耦合 transient-red**（cli output::help/usage_errors/tree::table ×3、tui app::scenarios/plugin_twins::counter/system::pair/home_notice/update_checks/update_choices/update_dialog ×7、tui-ui tool_info_oracle ×2）——逐 diff 核验仅扫荡串 mismatch（USAGE 两侧保 opencode），Task 9 regen 消解。**5 pre-existing 环境性**（complete::frecency 路径分隔符、media::kept_prompts file:// URI、plugin_pipe::fails_alone 日志渲染、settings::settings_writes+system_commands::toggles bun \\?\ 长路径解析）经 stash-baseline-pristine-HEAD 确证红非扫荡致；prompt::history 并发 EOF 隔离重跑绿；actions::export flake 隔离绿。0-test binaries（delegate/service/lifecycle/interop/discover/scratch）为 pre-existing #![cfg(unix)]/linux 平台门（源核非扫荡效）。**spec review ✅**（独立重跑全门；binding 块逐行核完整、transform-covered tui/cli 仅 pinned+fixture 耦合+命令词外科无越界、KEEP 白名单全 intact 含 agentInfo L91/L38+opencode-login+OC|+brew+service_config usage/docs+Web Search 402+Browser Proxy realm+winget+集成 catalog 名+skill-docs 上游引用；fixtures/生成 api.md/docs 零触；9 条块外扩展全 ratified 合法显示扫荡：mcp.rs L145/machine.rs L236/pair.rs L203 TS 镜像、contender.rs L11 CPU 同桶、acp/error.rs L192+translate.rs L292 P-WIRE live parity 核安全、update_notification.rs L85 D131 deviation 无 fixture、session-runner-retry L165+dialog-mcp L71 第二 pin、report.md 3 span re-derive）。**quality 折入 spec**（机械任务+spec 已含质量判断 P-WIRE/scope/grammar+全行为门绿，按计划「必要时」条款免独立质量审）。
- **Task 8 spec 发现处置**：①**notify.rs DEFAULT_TITLE KEEP = 漏扫（推理反转）→ 扫荡**（controller 独立确证：attention.ts L35 源 KEEP 因 transform-covered 构建为 myopenbuild，Rust 无 transform 故 KEEP 留 Rust 产品 OpenCode = 反向分歧；E.19a 唯一 OSC-notify 场景 session title "Fix the parser" 两通知路 title=None→session title 非 fallback，fallback 永不被 parity 比对；inline test L261/267 用 "OpenCode" 作 normalize_text 任意 fallback 参数非 DEFAULT_TITLE 常量故无需测试同步；同 title.rs 自包含显示类）→ follow-up commit 一行 L12 OpenCode→myopenbuild。②**grammar artifact "an myopenbuild" → residual 不修**（pending.ts L42 "an myopenbuild tool" surgical + port-owner.ts L59/63/64 transform-covered 构建 "an myopenbuild process"；brand transform 无 article 处理，Task 1 字节一致移植旧 fork 同机制 → faithful 机械 rename 后果非新缺陷；修需 transform article-awareness = scope 扩张，AGENTS.md 原则不扩；记 Task 10 registry residual，可选未来 transform 增强）。③块外报告步骤——implementer 终报已列全 9 条交控制器（spec reviewer 未见报告但控制器有），satisfied。④core 计数 309 vs 300 小差异 0 fail 确证无碍。**Task 10 registry residual 须记**：grammar "an myopenbuild"（port-owner/pending，faithful transform 无 article 处理）；attention/notify.rs DEFAULT_TITLE 扫荡（漏扫修复）；5 pre-existing Windows 环境性 cargo 失败（路径分隔符/file:// URI/\\?\ 长路径/日志渲染，非 fork 回归，Linux CI 绿）；delegate/service/lifecycle 集成断言 Windows 0-test 平台门仅 Linux CI 验证；E.14/sidebar scenario 含 color/layout drift 超品牌（plan L619 接受 theme/E.14 transient，Task 9 regen 若不清 color-only cell 则 pre-existing parity drift 另查）。**Group E 待 notify.rs follow-up 闭合。**
- **Task 8 跟进 ✅**（commit `8e13a6fb1c`，1 文件 1+/1−，无 amend）：notify.rs L12 DEFAULT_TITLE "OpenCode"→"myopenbuild"（spec 漏扫修复，推理反转纠正：源 KEEP under transform ≠ 产品 parity for untransformed Rust）。门：cargo -p opencode-tui --lib **135 pass/0 fail**（含 3 notify inline 测试）；grep parity 零 DEFAULT_TITLE/fallback 引用（E.19a attention.pty.ts session title 恒 "Fix the parser"，fallback 永不 exercised，OT1998 已记 non-empty-title 行为，无需 deviation 文件）；L261/267 normalize_text 任意 fallback 参数不动；DEFAULT_TITLE 仅 L98 title=None fallback 引用自包含。grammar nit 照 controller 决策保留 residual 不修。**Task 8 ✅ 闭合（Group E 完成）。**
- **Task 9 预检阻塞解除（控制器）**：implementer NEEDS_CONTEXT 升级两阻塞（尝试 question 两次被 server restart 中止，按指示 in-report 升级；诊断非破坏，55 regen 文件已 git restore 还原洁净树 HEAD 4ebb718adb 零提交）。控制器独立读 commands.ts L73 + client.ts command()/sandbox 确证：**Blocker 2** USAGE/root-name 真实设计矛盾（Task 5 L73 fallback myopenbuild vs fixture 未 transform 源生成 → USAGE myopenbuild，Rust spec opencode；sandbox env OPENCODE_CLI_NAME 是 process.env TS 不读仅 Rust 读；计划 L706 前提与 Task 5 矛盾，旧 fork fixture build 派生）→ **批准选项 (a) 生成期 --define OPENCODE_CLI_NAME='"opencode"'** 全 TS-CLI fixture spawn（client.ts+gen drivers），保全所有 binding 决策+源码可复现+实现 sandbox 既定意图；否决 b/c/d。**Blocker 1** Windows URL.pathname（标准 URL spec 非 Bun bug，upstream Linux-centric，~35 infra 文件）→ **批准 fileURLToPath 机械修复**（Linux 字节一致，必需环境适配记 registry）。commit 结构 infra A/B + 纯 regen C + Minor #1 D 分离。计划 Task 9 原则段+L706 已写入 BINDING 解除块。**implementer 续行中。**
- **Task 9 进行中（Windows 收尾三提交 + WSL 再生成）**：infra A/B 已落（fileURLToPath ~35 文件 + `628b9bd177` 生成期 define）。Windows 全集重录环境污染 → 用户裁定路径 A（WSL）。Windows implementer 收尾三提交：**`631c3d7c3f`** Minor #1 正向排序覆盖（models.rs +28/−6，support::Fake myopenbuild 行追加末尾断言置顶，红/绿双证明；auth.rs 已有 login_choices 正向覆盖无需改）；**`c13b376457`** dialog-pair.tsx L71 漏扫修复（1 行，Rust pair.rs 按 binding 不动，无 bun pin）；**`cc3b8eb36b`** counter.json 重录（临时 OPENCODE_TWIN_OUT dump，delta 恰 4 行 footer 屏幕文本+品牌词换行，plugin 段/reads/writes/steps 字节一致，临时码全移除，counter+title 6 测试绿）。Job 3 分类：app::scenarios fixture-backed，4 失败场景（E.15a/E.15b 纯 footer 品牌陈旧；E.14/rs-theme-colors 品牌+内容+color），10 条陈旧录制清单交 WSL。**WSL 线**：clone 同步 cc3b8eb36b、Linux 依赖 986 包免 sudo、34 WASM grammar 缓存验证（U.4b 高亮修复确证）、CLI fixtures branding-only 与 Windows 尝试字节一致、TZ=UTC；E.11a/palette-session-id ctrl+p 打不开（隔离，committed fixture 保留）。**WSL STOP 发现 moving-master 陈旧**（73 .app.json flag 请求/E.10a/E.11a/P.2 CJK/E.12/P.1 非品牌 delta；E.14 TS 重录布局与 committed 字节一致=MCP-auth-at-top，new-designs 分歧为真实 TS↔Rust 漂移疑似上游所有）→ **控制器裁定选择性采纳**（BINDING 修正块已写入 Task 9）：仅 ~26 branding-only 文件 copy-back，余留 HEAD；基线对照实验（224ee6e2b7 worktree app::scenarios）并行裁定 E.14 归属。**Windows plugin-schema.ts 独跑 exit 0（143 definitions）v2.json 字节不变**（phantom stat refresh 后树洁净）——组合 drift 门 Windows 半边闭合。机器教训更正：本机 cargo 在 rustup toolchain bin（.cargo\bin 不存在）。
- **Task 9 ✅ 闭合（Group F）**：提交链 `64d4612b4b`（infra A fileURLToPath 39 文件 +93/−46）→ `628b9bd177`（infra B 生成期 define 4 文件）→ `631c3d7c3f`（Minor #1 models.rs +28/−6）→ `c13b376457`（pair 漏扫 1 行）→ `cc3b8eb36b`（counter.json 重录 +4/−4）→ **`8dd1c92bb9`（纯 regen 25 fixture +78/−78，零源文件）**。WSL 干净再生成（用户路径 A）：clone 同步、bun 1.5.0 npm 免 sudo、34 WASM grammar 缓存（U.4b 高亮修复）、TZ=UTC、93 pass/1 fail（E.11a/palette-session-id ctrl+p 隔离）/1 skip；25 文件逐文件 branding-only 验证 + SHA-256 字节一致 copy-back。**最终门（控制器 + spec 独立重跑）**：12 transient-red 全绿；tui 1211/5（spec 1210/6 差=prompt::history 已知 flake 隔离 2×绿）/22 ignored；cli 135+13、tui-ui 54+81、service 43、acp 22+66 绿；5 环境性失败签名与 Task 8 基线一致。**组合 drift 门**：WSL check:drift 仅 plugin-schema 失败（无 cc），drift-skip 31 生成器/oracle exit 0（P.3 502 cases 复现 committed）；Windows plugin-schema 独跑 143 definitions v2.json 字节不变。**基线对照实验（决定性）**：pristine v2.6.5 app::scenarios **95/95 绿** + plugin_twins 3/3；fork-HEAD（regen 前）91/4 复现；**单串 revert-proof 95/95 绿**确证因果：Task 8 sidebar_footer.rs Getting-started 卡文本扫荡 → 帧不匹配 → settle() 烧满 10s deadline → MCP-auth toast 5s TTL（ui/src/toast.rs:11）中途过期 → overlay 消失 = 「内容漂移」（Context/tokens 暴露，基线 Rust 同样渲染只是被 toast 覆盖）+ 189 color-only cells（toast-bg→sidebar-bg，themes.json 字节一致非主题漂移）。**结构漂移/flag-gate/new-designs 假设全部否决**；E.15a/b 同卡文本 59 cells（Q01 allowance 外）。E.14 spec 稳定性 4 连绿。Task 8「扫荡前绿」计数成立；预期 transient 由 regen 消解，无需 deviation。**spec review PASS_WITH_MINOR**（8 binding 全验：commit scope/对称性程序化逆替换+span 完整性/保护集累计 diff 恰 26 文件/USAGE+name=opencode+define 全 spawn 路径/Minor #1 正向构造红证明/counter 4 screen 字段+临时代码零残留/独立门/ hygiene 无 push tag）。**5 Minor 处置**：①prompt::history flake 接受（已追踪）；②OPENCODE_TWIN_OUT 文档 2 处历史提及合法（代码零残留）接受；③E.18b×9→×8 文档计数已修；④**live parity wrapper 无 define（D.1/bin/opencode:4、acp/opencode-ts:5、acp/run.ts:72）= 块外 latent 观察**，D.1 输出 name-insensitive 无失败，记 registry 可选未来 uniformity 改进不修；⑤单次不可复现 silent death（重跑绿）记录不行动除非复现。**Task 10 registry 须记（Task 9 新增）**：moving-master 陈旧清单（73 .app.json flag 请求 #66469 晚于 #63477 录制、E.10a 仅 flag 行、E.11a 选区 #71012/#67779、E.12 tab 序 #67281、P.1 mask、compat.js churn——上游所有 fork 不采纳，未来 merge 随上游更新）；P.2 CJK WSL 环境性（locale 实验无效，width 16→8，不采纳）；E.14 transient 机制（settle×toast TTL）+ 基线绿 + revert-proof；WSL 再生成环境配方（bun npm 免 sudo/grammar 缓存/TZ=UTC/无 cc→plugin-schema Windows 侧验证）；组合 drift 门先例；选择性采纳裁定；github/rune-upgrade behind 1（d84b6b41d2 pre-amend Task 5，未来 force-push 须用户确认）；E.11a/palette-session-id + P.8/select-search WSL 输入时序隔离（committed fixture 保留）；live parity define uniformity 观察。**Group F 完成。**
- **Task 10 进行中（registry + 出口核验）**：implementer 提交 `9e41d924be`（registry.md 新建 478 行）+ `a99d180c5e`/`47ce05b99d`（registry-only 精确化：实测插入数、自稳定 commit 计数 pin）。**出口判据**：①bun run check 根全量绿（turbo 35/35，仅上游 ui warn-level anti-slop 预存，fork diff 零 ui 文件）；②新鲜构建 myopenbuild.exe 276MB + brand audit --require-targets **零泄漏 exit 0**；③script/brand 58 pass/154 expects；④core 48/0、tui 18/0、cargo cli auth+output 17+1 绿、cargo tui integration/model/system 117 pass/仅 system_commands::toggles 已注册环境性失败；⑤组合 drift 门最终 HEAD：Windows plugin-schema 143 definitions 字节不变 + WSL literal check:drift 恰停 plugin-schema（无 cc）+ 其余生成器/oracle 全 exit 0（终 diff 仅 compat.js moving-master + P.2 CJK 两条已注册拒绝 delta）+ **P.2 Windows 独跑 501 layouts 字节不变**（WSL delta 纯环境性确证）；⑥树洁净、50 线性 conventional commits 零 merge。**registry 内容**：基线推进 + D6 例外（merge -s ours main = Phase 5 公开动作须确认）、11 行意图处置表、逐意图外科表（commit-pin）、KEEP 白名单全集、LEAK_PATTERN/7 FUNCTIONAL_LITERALS/**26 BINARY_ALLOWANCES**（实测更正）、Tasks 1–10 累计 residual 全集、merge-surface **237 paths（218M+1R+1D+17A）**、上游跟踪政策、Phase 2 待办、CI/环境教训。**Concern 1 控制器裁定**：auth.test.ts L32/35/40 USAGE 断言 = Task 5 测试同步遗漏（latent，Task 8 cli 门 7 文件定向子集未含）→ **更新断言为 myopenbuild**（TS 源跑 fallback=发布二进制真实行为，与 6 identity 测试一致；否决 test-time define=opencode——那断言 Rust spec 而非 TS 发布行为）；跟进预批准同类 USAGE/identity 断言遗漏修复 + **cli 全套排查**；异类只报不修。**Concern 2 接受**：BINARY_ALLOWANCES 26 非 23（Task 6 实增 3 非 4，计划已更正）；gui/vite.ts main 存在/v2.6.5 上游删（计划剔除理由已更正）。Concern 3/4 接受（环境性已注册；force-push 须确认已注册）。
- **Task 10 ✅ 闭合（Group G 完成，Phase 1 完成）**：提交链 `9e41d924be`（registry.md 新建 478 行）→ `a99d180c5e`/`47ce05b99d`（registry-only 精确化：实测插入数、commit 计数命名 pin 自稳定）→ `cddef46665`（USAGE 断言同步恰 4 行：auth.test.ts L32/35/40 + mini.test.ts L132，红→绿 11/1→12/0/73 + mini 13/0/46，KEEP 零触）→ `8253f3f861`（registry 同步 13+/6−）。**出口判据全绿（implementer + spec 独立重跑精确匹配）**：①bun run check turbo 35/35 exit 0（仅上游 ui warn-level anti-slop 预存，fork diff 零 ui 文件）；②构建复用合规（build 后 commits 仅 docs+cli/test，plan L766 允许）myopenbuild.exe 276,111,872 B + brand audit --require-targets **零泄漏 exit 0**；③script/brand 58 pass/154 expects；④core 48/0/144、tui 18/0/27、**cli 全套 497 pass/18 skip/1 fail/1851 expects**（唯一 mini-config mktemp Unix-only 环境性已注册）、cargo cli auth+output 17+1、cargo tui integration/model/system 117 pass/仅 system_commands::toggles `\\?\` 注册环境性；⑤组合 drift 门最终 HEAD `8253f3f861`：Windows plugin-schema 143 definitions 字节不变 + WSL literal check:drift 恰停 plugin-schema（无 cc）+ 其余 13 生成器/17 oracle 全 exit 0（终 diff 仅 compat.js moving-master + P.2 CJK 两条注册拒绝）+ P.2 Windows 独跑 501 layouts 字节不变；⑥树洁净、53 线性 conventional 零 merge、无 push/tag。**spec review PASS_WITH_MINOR**（零 Critical/Important；registry 实测核对全过：基线 hash 精确、11 行意图表逐项匹配、KEEP 24 项源抽验、LEAK_PATTERN 字节一致、FUNCTIONAL_LITERALS 7、BINARY_ALLOWANCES 26=12+10+4 逐条计数、residual 全集对执行记录逐项在场含 Task 9 全部新增、merge-surface pin 数字在命名 commit 全复现（area 表 9 行+dirstat 精确）、gui/vite.ts 剔除理由正确（上游 7aceb4b1c5 删）、4 行断言修复 scope 精确、hygiene 全过）。**2 Minor 控制器处置**：①merge-surface 路径数 live 措辞 stale（237@pin→238@HEAD，新增恰 mini.test.ts 1 路径；auth.test.ts Task 3 已 M）→ **刷新并改命名 commit pin `8253f3f861`**（238=219M+1R+1D+17A、5032+/735−、53 commits、cli 面积 44→45、dirstat cli/test 6.3%/oracle 5.8%；自稳定：后续 docs-only commits 不改路径数）；②「6 Phase-0 + 42 task」措辞 → **7 Phase-0/plan docs + 41 task = 48@9e41d924be，+5 收尾 = 53**（phase-1 plan commit 53bfd7e051 属 pre-Task-1 docs，实测确证）。**Phase 1 出口判据全部满足，Group A–G 完成。**
