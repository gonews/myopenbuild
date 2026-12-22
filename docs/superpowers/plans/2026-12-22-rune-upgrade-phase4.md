# myopenbuild → opencode v2.6.5 Rune 迁移 · Phase 4 实施计划（发版管线 / CI / runbook）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. 控制器内联完整任务文本派 fresh implementer，绝不让 implementer 读本计划。

**Goal:** 把 Phase 3 的本地更新链/引擎镜像能力落到真实发布基础设施——Flow CI/release 门禁适配 Rune、runbook 全量重写为 Rune 口径并 win-x64 实测、全平台引擎镜像确证。

**Architecture:** fork 的 origin 是 Codeup，上游 `.github/workflows` 惰性；真实 CI 载体是 `.aliyun/flow/myopenbuild-{ci,release}.yml`（从 main 取回适配），真实发版是单机一条龙 runbook（`script/mb/release.ts` + OSS + 手工站点部署）+ Flow 纯门禁。Phase 3 已交付 script/mb（plan/feed/engine/release，28 测试）与 Ed25519 信任链；Phase 4 不重写这些，只适配 CI/runbook 并实测。

**Tech Stack:** Aliyun Flow (Pipeline as Code YAML)、Bun、script/mb（dependency-free）、Rune cargo release-thin profile、apps/installer/scripts/package.ps1、ossutil。

**出口判据（设计 §阶段骨架 Phase 4 行）：** mb 单测绿；Flow gates 干跑过；runbook 全命令实测（win-x64 全量；win-arm64/linux 受环境前置阻塞，登记升级）。

---

## 已确证事实（侦察，implementer 不需重新核验）

- `script/mb/release.ts` 子命令全集：`plan|feed|npm|npm-visible|upload|verify|engine-mirror`。
  - `feed --tag --out --desktop <dir>(可重复) [--sequence N] [--prev-manifest <file>] [--key-file <seed>|--key-env <NAME>] [--binary-origin <url>] [--manifest-base <file>]`；artifact 必须命名 `myopenbuild-<version>-*`；签名经 pinned `rune-update-sign`（`MB_RUNE_UPDATE_SIGN` 覆盖二进制路径，`MB_UPDATE_KEY_FILE`/`MB_UPDATE_KEY` env 兜底）；强制 `docs/fork/CHANGELOG-my.md` 有 `## <tag>` 小节。
  - `engine-mirror --out --channel latest|dev --artifact browser-engine|office-engine|both --platforms <逗号列表> --binary-origin <url>`；**已支持全 6 平台**（windows-x64/arm64、macos-arm64/x64、linux-x64/arm64，无白名单）；`ENGINE_REVISIONS browser=69 office=11`；上游 `https://opencode.ai/update/api`；镜像 URL 重写 `<binaryOrigin>/engines/<name>/<version>/<file>`、history 清空、sha256 校验。
  - `upload --out [--publish]`（默认 dry）；ossutil `MB_OSSUTIL`，bucket `MB_OSS_BUCKET ?? oss://myopenbuild`，`.published` 守卫；上传 `releases/<v>/` + `engines/`，immutable 头。
  - `verify --tag --out [--binary-origin <url>] [--site-origin <url>]`；本地存在性硬门 + 首个 installer 远程 GET。
  - tag 形状（plan.ts）：`v<X.Y.Z>-my.N`→stable/npm latest/publishNpm=true；`v<X.Y.Z>-mbN`→dev/npm dev/publishNpm=false。**beta 已退役（Phase 3 T2）。**
- 构建口径（`.github/workflows/build-installers.yml` 现行可用配方）：
  - env `OPENCODE_RUNE_BUILD_CHANNEL=dev`、`OPENCODE_RUNE_VERSION=<ver>`；`apps/desktop/scripts/set-crate-version.sh "$PWD" "$OPENCODE_RUNE_VERSION"` 设 crate 版本。
  - CLI：`cd packages/cli && OPENCODE_TARGET=<target> bun run build --skip-web-ui`（headless）；全量发版含 wasm：先 `cd packages/desktop && pwsh scripts/web.ps1 -NoServe` 产 `target/web`，CLI 构建不带 `--skip-web-ui`（或 `OPENCODE_WEB_DIR` 指预构建）。
  - desktop win：`cd packages/desktop && pwsh apps/installer/scripts/package.ps1 -Out <out> -Arch x64|arm64 -Profile release-thin -NoPgo`；产 `myopenbuild-<ver>-windows-<arch>.{tar.zst,zip,-setup.exe}`（thin exe→myopenbuild-desktop.exe + dll→myopenbuild-desktop.dll）；`--version` 必须报 `myopenbuild <ver> (<channel>)`。
  - linux：`apps/desktop/scripts/package-linux.sh`（AppImage/deb/rpm/tar.zst）；mac：`apps/desktop/scripts/build-app.sh`（需 macOS 机器）。
  - cargo profiles：`release-thin`（inherits release, lto=thin, codegen-units=16）存在。
- Flow 测试路径存在性：core `test/plugin/provider-myopenbuild.test.ts` ✅、cli `test/{auth-login-choices,updater-install,auth}.test.ts` ✅、tui `test/cli/cmd/tui/{integration-options,model-options}.test.ts` ✅；**desktop Electron 测试已删**（electron-builder.config/electron.vite.config/src/main/identity，packages/desktop 零自动化测试，guardrails 强制）。
- `bun.lock` brand 条目**已在**（`packages/brand`→`@myopenbuild/brand` workspace）；cli/core 消费 `workspace:*`；script/brand 用相对路径引 brand 源码。
- `.github/release/verify-signatures-windows.sh` 只验 exe/node Authenticode Valid（无 publisher pin）；publisher/时间戳检查在 release.yml 内联 L1135-1139；`engine-feed.sh --verify-linux-pins` 校验 linux 引擎 sha pin。
- `windows.rs` L7 `EXPECTED_PUBLISHER = "Anomaly Innovations, Inc https://anoma.ly/"`（Phase 3 保留；desktop 信任已 Ed25519 Required + OS pin Disabled，此常量仅剩惰性 release.yml 消费）；`ACCEPTED_PUBLISHERS`（引擎 Authenticode 信任，保留 Anomaly 正确）。
- `docs/fork/CHANGELOG-my.md` 已有 `## v2.6.5-mb1`（练习）+ v2.5.1-my.1/2/3；格式 `## v<版本> — <日期>` + `### Highlights` + `- **标题**: 描述`。
- 测试基线：script/mb 28（changelog 3/engine 7/feed 13/plan 5）；script/brand 118（5 文件）。
- **环境前置（控制器已实测确证）**：Rust targets aarch64-pc-windows-msvc/wasm32/x86_64 已装；**MSVC ARM64 组件未装**（vswhere VC.Tools.ARM64 空，VS 18 Community）→ win-arm64 链接阻塞；**WSL Ubuntu 已装但 sudo 需密码**（用户 paul）→ linux setup 阻塞。docker daemon 未起。

---

## 文件结构

| 文件 | 责任 | 动作 |
| --- | --- | --- |
| `.aliyun/flow/myopenbuild-release.yml` | Flow 纯门禁（tag 形态/mb 单测/plan/changelog） | 从 main 取回 + beta 退役适配 |
| `.aliyun/flow/myopenbuild-ci.yml` | Flow CI（install/check/目标测试/brand） | 从 main 取回 + 删 desktop Electron 测试 + 加 mb 单测 |
| `docs/fork/release-runbook.md` | 单机一条龙发版手册（Rune 口径） | 从 main 取回基座 + 全量重写 |
| `docs/fork/registry.md` | 意图账本 | Phase 4 处置 + residual 裁定 + merge-surface |
| `docs/fork/CHANGELOG-my.md` | 发布说明 | 加 v2.6.5-mb2 练习小节（runbook 实测用） |
| 本计划 | 执行记录 + Phase 5 交接 | 勾选 + 记录 |

**不改**：script/mb（Phase 3 已就绪）、script/brand、packages/desktop Rust（零代码改动）、bun.lock（brand 条目已在）。`.github/workflows/release.yml` 惰性上游工作流不做 unsigned 大改（T4 裁定登记 Phase 5）。

---

### Task 1: Flow release 门禁取回 + beta 退役

**Files:**
- Create: `.aliyun/flow/myopenbuild-release.yml`（从 main 取回 + 适配）

- [x] **Step 1: 从 main 取回基座**

```pwsh
# repo root；cmd 重定向保字节（YAML 基本 ASCII）
cmd /c "git show main:.aliyun/flow/myopenbuild-release.yml > .aliyun/flow/myopenbuild-release.yml"
```

（`.aliyun/flow/` 目录若不存在先 `New-Item -ItemType Directory -Force .aliyun/flow`。）

- [x] **Step 2: beta 退役适配（2 处编辑，commit 6302b27e42）**

resolve_tag 步骤的 tag 形态 case（原 L84-89）：

```yaml
                case "$TAG" in
                  v*-my.[0-9]*|v*-beta-my.[0-9]*) ;;
                  *) echo "release pipeline needs a v<upstream>-my.N / v<upstream>-beta-my.N tag, got '${TAG:-none}'" >&2; exit 1 ;;
                esac
                # Practice tags (v2.5.1-mb4 style) fall out above: they are dev-channel markers
                # that never publish, per script/mb/plan.ts.
```

改为：

```yaml
                case "$TAG" in
                  v*-my.[0-9]*) ;;
                  *) echo "release pipeline needs a v<upstream>-my.N tag, got '${TAG:-none}'" >&2; exit 1 ;;
                esac
                # Practice tags (v2.6.5-mb1 style) fall out above: they are dev-channel markers
                # that never publish, per script/mb/plan.ts. Beta channel retired (Phase 3 T2).
```

头部注释 L15 `tagPush of v<upstream>-my.N / v<upstream>-beta-my.N` 改为 `tagPush of v<upstream>-my.N`。其余（bootstrap/resolve_tag/tooling_tests/plan_gate）逐字保留——gates-only 零凭据不变。

- [x] **Step 3: YAML 解析校验 + commit**

```pwsh
bun -e "const y=require('yaml');const fs=require('fs');y.parse(fs.readFileSync('.aliyun/flow/myopenbuild-release.yml','utf8'));console.log('release yml parses')"
git add .aliyun/flow/myopenbuild-release.yml
git commit -m "feat(mb): retrieve flow release gates and retire beta tag shape"
```

（若 `yaml` 包不在 dependency-free 环境，用 `bun -e "import('yaml')..."` 或 js-yaml；解析通过即可。）

---

### Task 2: Flow CI 取回 + 目标测试集更新

**Files:**
- Create: `.aliyun/flow/myopenbuild-ci.yml`（从 main 取回 + 适配）

- [x] **Step 1: 从 main 取回基座**

```pwsh
cmd /c "git show main:.aliyun/flow/myopenbuild-ci.yml > .aliyun/flow/myopenbuild-ci.yml"
```

- [x] **Step 2: 删 desktop Electron 测试步骤 + 加 mb 单测（commit 8b7d4703a7）**

删除整个 `test_desktop` 步骤（原 L147-154，引用已删的 electron-builder.config.test.ts/electron.vite.config.test.ts/src/main/identity.test.ts）。在原位置替换为 mb 单测步骤：

```yaml
          test_mb:
            step: Command
            name: script/mb release-tooling tests (dependency-free)
            with:
              run: |
                export PATH="$HOME/.bun/bin:$PATH"
                # script/mb is dependency-free; the release tooling tests its own logic.
                bun test ./script/mb/
```

头部注释 L16 `desktop electron-builder.config.test.ts ...` 行改为 `mb      script/mb/ (release tooling; desktop is Rune Rust with zero automated tests)`。L9-11 注释保留（Rust crates 单独 cargo check）。core/cli/tui 测试步骤逐字保留（路径已确证存在）。brand_check + release_audit 保留。

- [x] **Step 3: YAML 解析校验 + commit**

```pwsh
bun -e "const y=require('yaml');const fs=require('fs');y.parse(fs.readFileSync('.aliyun/flow/myopenbuild-ci.yml','utf8'));console.log('ci yml parses')"
git add .aliyun/flow/myopenbuild-ci.yml
git commit -m "feat(mb): retrieve flow ci and swap deleted desktop tests for mb tests"
```

---

### Task 3: runbook 全量重写为 Rune 口径

**Files:**
- Create: `docs/fork/release-runbook.md`（从 main 取回基座后全量重写）

- [x] **Step 1: 取回基座（留作对照，随后整体覆盖）**

```pwsh
cmd /c "git show main:docs/fork/release-runbook.md > D:\tmp\p4-runbook-base.md"
```

- [x] **Step 2: 全量重写 `docs/fork/release-runbook.md`**（逐字落盘 122 行，commit 0efb863d81）

```markdown
# myopenbuild 客户端发版手册（Rune · 两源架构 · 单机一条龙）

管线定义：`script/mb/release.ts`（工具，单机执行）+ 自建服务器（站点与 feed，手工部署）+
`.aliyun/flow/myopenbuild-release.yml`（Flow **纯门禁**，不写任何东西）。
设计依据：`docs/superpowers/specs/2026-12-20-rune-upgrade-design.md` §4/§5；feed 契约真源
`docs/fork/rune-feed-contract.md`。Rune 迁移 Phase 3 落地更新链 + 引擎镜像，本手册 Phase 4 重写。

## 两源架构

| 源 | 地址 | 承载 | 写入方式 |
| --- | --- | --- | --- |
| 自建服务器 | `https://myopenbuild.com`（待 ICP） | 站点 HTML、`/install`、`/update/api/<channel>/<artifact>/<distribution>`、`/manifest.json`、`/changelog.json` | feed 目录拷入站点仓 `public/`，随站点构建**整站手工部署** |
| 阿里云 OSS | `https://myopenbuild.oss-cn-beijing.aliyuncs.com`（桶 `myopenbuild`，public-read） | 安装包 `releases/<v>/**` + 引擎 `engines/<name>/<version>/**`（immutable，跨 app 版本共享） | `release.ts upload --publish`（本机 ossutil 直传，immutable 头） |

品牌常量 `siteURL`/`updateBaseURL`/`updateAPIBaseURL` 指 `myopenbuild.com`——app 内嵌 URL 零改动，
feed 到位即自动更新生效。安装包直链不走 CDN（备案后如需，`--binary-origin` 换域名重跑 feed，产物路径不变）。

## channel 语义（tag 驱动，`script/mb/plan.ts`；beta 已退役）

| tag 形态 | channel | npm dist-tag | 发 npm | Flow gates |
| --- | --- | --- | --- | --- |
| `v<up>-my.N` | stable（feed wire `latest`） | latest | 是 | 触发 |
| `v<up>-mbN` | dev | dev | 否 | 不触发（tag 形态直接拦下） |

## 信任与签名（Phase 3 落地）

- 桌面更新信任 = **fork Ed25519 公钥 + Required + 单调 sequence**（`features/updater/src/config.rs`）；
  OS 发布者钉 Disabled（证书位预留）。公钥链：种子 `%USERPROFILE%\.myopenbuild\update-signing-seed.b64`
  （**绝不入库/打印**）→ `Brand.updateSigningPublicKey` → `crates/brand/lib.rs`。
- 签名工具 `rune-update-sign`（pinned rune checkout 内构建，`MB_RUNE_UPDATE_SIGN` 指二进制）；
  feed 经 `--key-file <种子>` 或 `--key-env`/`MB_UPDATE_KEY_FILE` 供密钥。
- **引擎镜像信任 = 上游 OS 发布者钉**（`Anomaly Innovations, Inc https://anoma.ly/`，Authenticode；
  引擎字节不动、复用上游签名）——与桌面 Ed25519 是**两层独立信任**。
- sequence 政策：显式 `--sequence`（正整数且 > 已发布）> `--prev-manifest` sequence+1 > 首发 1；
  回滚守卫只对比 `--prev-manifest` 传入的 manifest。已发布 feed 文件即计数器。

## 一次发版（本地发版机，按序执行）

前置：`bun`（package.json packageManager 钉版）、`tar`（Git for Windows 自带，`$env:TAR_OPTIONS='--force-local'`
避免 GNU tar 把 D:\ 当远程主机）、Rust 钉版 1.99.1 + 对应平台 target/链接库、发版 RAM 凭据、npm 登录、
站点仓与自建服务器可达。**构建环境前置见文末「已知环境项」。**

```bash
# 0) 发布说明必须有本 tag 小节，否则 feed 直接失败
#    docs/fork/CHANGELOG-my.md：`## v<版本> — <日期>` + `### Highlights` + `- **标题**: 描述`

# 1) 构建（win 本机；mac 需 macOS 机器；linux 走 WSL/docker。缺某平台 feed 只跳该平台小节）
# 1a) wasm web bundle（全量发版 CLI 内嵌桌面 web 资产；headless 可 --skip-web-ui 跳过）
cd packages/desktop && pwsh scripts/web.ps1 -NoServe   # 产 target/web（index.html/boot.js/app.js/app_bg.wasm）
# 1b) CLI（12 target；OPENCODE_TARGET 选单平台，--single 仅本机）
cd ../cli
bun run script/build.ts        # 全量 → dist/cli-<target>/；内嵌 target/web（OPENCODE_WEB_DIR 可覆盖）
bun run script/pack.ts         # dist/npm/*.tgz + dist/archives/*.tar.gz
# 1c) 桌面 Rune（release-thin profile；先设 crate 版本 + channel/version env）
cd ../desktop
apps/desktop/scripts/set-crate-version.sh "$PWD" "2.6.5-my.1"
OPENCODE_RUNE_BUILD_CHANNEL=latest OPENCODE_RUNE_VERSION=2.6.5-my.1 \
  pwsh apps/installer/scripts/package.ps1 -Out <out> -Arch x64 -Profile release-thin -NoPgo
#   → myopenbuild-2.6.5-my.1-windows-x64.{tar.zst,zip,-setup.exe}（--version 报 myopenbuild 2.6.5-my.1 (latest)）
OPENCODE_RUNE_BUILD_CHANNEL=latest OPENCODE_RUNE_VERSION=2.6.5-my.1 \
  pwsh apps/installer/scripts/package.ps1 -Out <out> -Arch arm64 -Profile release-thin -NoPgo   # 需 MSVC ARM64 组件
#   linux：apps/desktop/scripts/package-linux.sh（AppImage/deb/rpm/tar.zst，需 WSL sudo/docker）
#   mac：apps/desktop/scripts/build-app.sh（需 macOS 机器，后补）

# 2) 引擎镜像（拉上游引擎 feed+产物 → sha256 验 → 重写 URL → 出引擎 feed；跨 app 版本共享）
bun script/mb/release.ts engine-mirror --out feed-out --channel latest \
    --platforms windows-x64,windows-arm64,linux-x64 --binary-origin https://myopenbuild.oss-cn-beijing.aliyuncs.com

# 3) 本地预演（feed 算哈希写文件 + Ed25519 签名；upload/npm 默认 dry 不写）
bun script/mb/release.ts feed --tag v2.6.5-my.1 --out feed-out \
    --desktop <win产物目录> --desktop <linux产物目录> \
    --key-file "$USERPROFILE/.myopenbuild/update-signing-seed.b64" \
    --binary-origin https://myopenbuild.oss-cn-beijing.aliyuncs.com \
    --manifest-base <线上 manifest.json，首版省略> [--sequence N --prev-manifest <旧 manifest>]
bun script/mb/release.ts upload --out feed-out          # 干跑：releases/<v>/** + engines/** immutable 键
bun script/mb/release.ts npm    --tag v2.6.5-my.1       # 干跑：看发布顺序

# 4) 真实动作（公开/不可逆——每项执行前必须需求方确认；顺序即语义）
OSS_AK_ID=… OSS_AK_SECRET=… MB_OSSUTIL=<ossutil路径> bun script/mb/release.ts upload --out feed-out --publish
bun script/mb/release.ts npm --tag v2.6.5-my.1 --publish   # leaf→轮询可见→wrapper
cp feed-out/manifest.json feed-out/changelog.json <站点仓>/public/
cp feed-out/update/* <站点仓>/public/update/ -r   # 坑：拷 update/ 的**内容**不是目录本身（避免 update/update/ 嵌套）
cd <站点仓> && bun run build && <整站部署 rsync/scp 上自建服务器>
git tag -a v2.6.5-my.1 -m "…" && git push origin v2.6.5-my.1   # 触发 Flow gates（纯校验）
bun script/mb/release.ts verify --tag v2.6.5-my.1 --out feed-out   # 二进制段：upload 后即可跑
bun script/mb/release.ts verify --tag v2.6.5-my.1 --out feed-out --site-origin https://myopenbuild.com   # 站点上线后
```

## 重试与回滚

- **产物半途失败**：未写 `.published` 前允许同版本整目录重传（同字节 `-f` 覆盖）；已发布拒改，只能升版本
  ——不可变双保险 = 账号无删权限 + `release.ts` `.published` 应用层护栏。
- **feed 错误/坏版本回滚**：站点仓 git revert + 重新部署即把线上 feed 指回旧版；OSS 旧版安装包不可变一直可下。
  Rune 更新器**单调向前不自动降级**（sequence 守卫），需公告说明。
- **npm 回滚**：72h 内 unpublish，超时 deprecate + 升版本重发。

## 自建服务器 nginx 要点

| 路径 | Cache-Control | 说明 |
| --- | --- | --- |
| `/manifest.json`、`/changelog.json`、`/update/**`、`/install` | `no-cache` | 发布即生效 |
| `_astro/*` 等带 hash 站点资源 | `public,max-age=31536000,immutable` | 与旧口径一致 |

TLS + HTTP→HTTPS 跳转；yml/json 开 gzip；部署为 dist 整份替换。feed 是站点 `public/` 带出的静态文件，
**没有独立 feed 部署通道**。

## 已知环境项

- `myopenbuild.com` ICP 备案与自建服务器搭建是**端到端验收前置**；在此之前真实发布演练只验「OSS 二进制可达 + feed 内容正确」。
- 安装包 URL host 是 OSS **桶域名**（public-read 匿名 GET）；OSS 原生 Range GET 支持差分。
- **win-arm64**：Rust aarch64 target 已装，但需 VS Installer **MSVC ARM64 组件**（`VC.Tools.ARM64`）才能链接。
- **linux**：WSL Ubuntu 已装，需 sudo 密码跑上游 `setup-linux-zig-cc.sh`（glibc 2.31 口径）或 docker daemon。
- **mac**：无机器，后补；feed 跳 mac 小节。
- 引擎不本地构建 CEF/Office——镜像上游产物；上游 bump 引擎钉版（ENGINE_REVISION）→发版前必须重镜像（verify 硬校验）。
- Flow runner 拉 bun 用 npmmirror 二进制镜像；gates **不需要** bun install/ossutil/任何私密变量。
- 构建会重写 `bun.lock` → 提交前 `git checkout -- bun.lock`（brand workspace 条目已固化）。

## 实测记录

### Phase 4（Rune 口径，win-x64）

- （T6 实测后由控制器补记：build/feed/engine-mirror/upload-dry/verify 结果 + Flow gates 干跑。）
```

- [x] **Step 3: commit**

```pwsh
git add docs/fork/release-runbook.md
git commit -m "docs(fork): rewrite release runbook for rune pipeline"
```

---

### Task 4: release.yml verify-windows 处置裁定（登记 Phase 5）

**Files:**
- Modify: `docs/fork/registry.md`（residual 裁定）

**裁定（控制器已定）**：`.github/workflows` 在 Codeup 惰性，fork 真实发版走 runbook + Flow gates。
release.yml 的 verify-desktop Windows 步骤（L1114-1143）仍是上游口径，**不做惰性上游工作流的 unsigned 大改**，
登记 Phase 5 真发版时适配。`EXPECTED_PUBLISHER`（windows.rs L7）在 desktop 信任转 Ed25519 后仅剩惰性消费，
保留不动（`ACCEPTED_PUBLISHERS` 引擎 Authenticode 信任保留 Anomaly 正确）。

- [x] **Step 1: registry 登记裁定 + 精确适配点位**（T7 registry 闭合统一落盘：Phase 3 residual release.yml 适配点位 + EXPECTED_PUBLISHER 保留 + Phase 4 T4 裁定）

在 registry Phase 4 residuals 段追加（控制器记账时落盘，implementer 不需改）：
release.yml unsigned 适配点位 = L970 `-Payload opencode-desktop-win-$env:ARCH.tar.zst`、L1122-1123 产物名
`opencode-desktop-win-*`→`myopenbuild-<ver>-windows-*`、L1135-1139 Authenticode publisher/时间戳检查→Ed25519
feed 签名验证、L1142-1143 版本串 `opencode-rune …`→`myopenbuild <ver> (<channel>)`。EXPECTED_PUBLISHER 保留（惰性）。

（本任务无代码改动，仅裁定登记；控制器在 T7 记账时统一落盘 registry。）

---

### Task 5: Flow gates 干跑 + frozen-lockfile + 全平台引擎镜像确证

**Files:** 无入库改动（验证任务）

- [x] **Step 1: Flow release gates 本地干跑**（真实两层门：resolve_tag glob + plan_gate）

release.yml 有两层 tag 门，语义不同，干跑须分别建模（控制器已实测确证 ground truth）：
- **resolve_tag**（shell glob `v*-my.[0-9]*`，宽松）：`v*` 贪婪，故 `my.1` ACCEPT、`beta-my.1` ACCEPT、`mb1` REJECT（无 `-my.`）。练习 tag 在此即被拦，永不触发 release 管线。
- **plan_gate**（`release.ts plan` → plan.ts 严格正则 `^v<X.Y.Z>-my\.N$` / `^v<X.Y.Z>-mbN$`）：`my.1` ACCEPT(stable)、`mb1` ACCEPT(dev)、`beta-my.1` **REJECT**（抛错）。beta 退役由此层生效。
- **端到端**：`my.1` 通过；`mb1` 止于 resolve_tag（正确，练习不发版）；`beta-my.1` 过 glob 但 plan_gate 拒（正确，beta 已退役）。

```pwsh
# repo root；bun PATH prepend
# plan_gate 真实行为（纯函数，无写入）：逐 tag 调 release.ts plan，看 exit code
foreach ($t in @('v2.6.5-my.1','v2.6.5-mb1','v2.6.5-beta-my.1')) {
  bun script/mb/release.ts plan $t *> $null
  if ($LASTEXITCODE -eq 0) { "plan ACCEPT  $t" } else { "plan REJECT  $t" }
}
# 预期：plan ACCEPT v2.6.5-my.1；plan ACCEPT v2.6.5-mb1；plan REJECT v2.6.5-beta-my.1
# resolve_tag glob 层用解析推理确证（Windows 裸 bash 落 WSL 不可靠，勿用）：
#   my.1 ACCEPT / beta-my.1 ACCEPT（v* 贪婪）/ mb1 REJECT —— 与 plan_gate 合成即端到端语义。
# tooling_tests
cd script/mb; bun test   # 28 pass
# plan_gate changelog 门：stable tag 需对应小节（mb1 练习小节已在，验 grep 命中）
cd ../..; Select-String -Path docs/fork/CHANGELOG-my.md -Pattern '^## v2.6.5-mb1' -Quiet   # True
```

- [x] **Step 2: frozen-lockfile 验证**（EXIT=0，no changes，bun.lock 零变化）

```pwsh
# repo root
bun install --frozen-lockfile   # brand workspace 条目已在，应绿
git status --short bun.lock      # 应无变化
```

- [x] **Step 3: 全平台引擎镜像干跑**（确证 engine.ts 非 x64 平台支持，真实下载 + sha256）

```pwsh
$env:TEMP="D:\tmp"; $env:TMP="D:\tmp"
bun script/mb/release.ts engine-mirror --out D:\tmp\p4-engine-multi --channel dev --platforms windows-arm64,linux-x64 --binary-origin http://127.0.0.1:47992
```

预期：windows-arm64（cef/wrapper/engine）+ linux-x64（cef/wrapper/engine）+ office 各 target sha256 ok；
若上游某平台无对应 target，如实记录（selectTargets 零匹配才报错）。**网络下载数百 MB，timeout 给足/background。**

- [x] **Step 4: 记录结果**（证据 D:\tmp\p4-engine-multi：8 归档 589.5MB sha256 ok，feed history=[] URL 重写；发现并修复 engine.ts arrayBuffer 停滞 bug，commit 56debd2e9f）

---

### Task 6: runbook win-x64 全命令实测（练习 tag v2.6.5-mb2）

**Files:**
- Modify: `docs/fork/CHANGELOG-my.md`（加 v2.6.5-mb2 练习小节）

**前置**：win-x64 可达（Phase 2 T12 已证 package.ps1 可用）。用 dev 练习 tag mb2（channel dev），不触真实 stable。

- [x] **Step 1: 加 CHANGELOG 练习小节**（mb2 — 2026-12-23，mb1 之前）

在 `docs/fork/CHANGELOG-my.md` 顶部版本区（v2.6.5-mb1 小节之前）加：

```markdown
## v2.6.5-mb2 — 2026-12-22

### Highlights

- **Runbook 实测**: Phase 4 发版手册 Rune 口径 win-x64 全命令干跑练习版（不发布）。
```

- [x] **Step 2: 构建 win-x64（runbook 口径，release-thin）**（13m21s EXIT=0，三产物，--version=myopenbuild 2.6.5-mb2 (dev)，BUNDLE_CLI=0，构建戳还原 0.0.1）

```pwsh
$env:TEMP="D:\tmp"; $env:TMP="D:\tmp"; $env:TAR_OPTIONS="--force-local"
# bun PATH prepend；cargo PATH（C:\Users\Administrator\.rustup\toolchains\1.99.1-x86_64-pc-windows-msvc\bin）
# cwd=packages/desktop
apps/desktop/scripts/set-crate-version.sh "$PWD" "2.6.5-mb2"   # 经 bash；或 pwsh 等价
$env:OPENCODE_RUNE_BUILD_CHANNEL="dev"; $env:OPENCODE_RUNE_VERSION="2.6.5-mb2"
pwsh apps/installer/scripts/package.ps1 -Out D:\tmp\p4-t6-pkg -Arch x64 -Profile release-thin -NoPgo
```

（CLI bundle：package.ps1 经 fetch-cli.mjs 取 CLI；若需先构建 CLI `cd packages/cli && bun run build --skip-web-ui`，
或 `OPENCODE_RUNE_BUNDLE_CLI=0` 跳过——如实记录采用方式。**release-thin 全量重编译耗时长，background + 等通知。**）
预期：D:\tmp\p4-t6-pkg 产 `myopenbuild-2.6.5-mb2-windows-x64.{tar.zst,zip,-setup.exe}`；`--version` 报 `myopenbuild 2.6.5-mb2 (dev)`。

- [x] **Step 3: feed + engine-mirror + upload-dry + verify（runbook 链）**（engine-mirror 4 targets sha256 ok；feed sequence=1 Ed25519×3；upload-dry 8 immutable 键；verify 本地门 PASS 远程 ECONNREFUSED dry 预期）

```pwsh
# repo root；bun PATH；MB_RUNE_UPDATE_SIGN 指 pinned rune-update-sign；种子 %USERPROFILE%\.myopenbuild\update-signing-seed.b64
bun script/mb/release.ts engine-mirror --out D:\tmp\p4-t6-feed --channel dev --platforms windows-x64 --binary-origin http://127.0.0.1:47992
bun script/mb/release.ts feed --tag v2.6.5-mb2 --out D:\tmp\p4-t6-feed --desktop D:\tmp\p4-t6-pkg --key-file "$env:USERPROFILE\.myopenbuild\update-signing-seed.b64" --binary-origin http://127.0.0.1:47992
bun script/mb/release.ts upload --out D:\tmp\p4-t6-feed   # 干跑，不 --publish
bun script/mb/release.ts verify --tag v2.6.5-mb2 --out D:\tmp\p4-t6-feed   # 本地存在性硬门；远程 GET 未上传应 404（预期 dry 行为）
```

预期：feed 产 desktop feed（dev channel）+ changelog.json + manifest.json + CLI api + release.json，Ed25519 签名；
upload 干跑列出 releases/2.6.5-mb2/** + engines/** immutable 键；verify 本地门过、远程 404（未上传，正确）。

- [x] **Step 4: 证据归档 + commit**（D:\tmp\p4-t6-evidence 16 文件；commit 8d907864c1 仅 CHANGELOG）

证据复制 `D:\tmp\p4-t6-evidence\`（构建产物清单 + --version 输出 + feed 输出 + release.json + upload-dry 键集 + verify 输出）。

```pwsh
git add docs/fork/CHANGELOG-my.md
git commit -m "docs(fork): add v2.6.5-mb2 practice section for runbook dry run"
```

**红线**：绝不 `--publish`（upload/npm 均 dry）；绝不推 tag；绝不触 dev2（pid 10136）/真实客户端（pid 12116）；
种子绝不打印/入库；构建产物在 D:\tmp，绝不入库。

---

### Task 7: 出口门 + 闭合记账

**Files:**
- Modify: `docs/fork/registry.md`、本计划

- [x] **Step 1: 测试门 + 同步门 + 根门**（mb 28 + brand 118 + rust.ts 30 strings+1 byte arrays + brand check 3123 files EXIT=0 + 根门 35/35 EXIT=0；对当前 HEAD 重基线，外部 brand 改动未移数值）

```pwsh
cd script/mb; bun test          # 28
cd ../brand; bun test           # 118
cd ../..; bun script/brand/rust.ts --check   # 30 strings + 1 byte arrays
bun script/brand/check.ts       # exit 0
bun run check                   # 35/35
```

- [x] **Step 2: guardrails（仅出口跑）**（14/14 EXIT=0，101.1s）

```pwsh
# cwd=packages/desktop；cargo PATH prepend
pwsh scripts/guardrails.ps1     # 14/14
```

- [x] **Step 3: registry 闭合 + merge-surface 重算 + Phase 5 交接**（merge-surface 1357 文件/139 commits；Phase 4 dispositions + residuals + 环境 BLOCKED 升级 + Phase 5 交接简报落 registry）

- Phase 4 处置表（T1–T6 逐条 commit）；T4 裁定登记（release.yml unsigned 适配点位 + EXPECTED_PUBLISHER 保留）。
- merge-surface pin 重算（`git diff v2.6.5..HEAD --stat` + `git rev-list --count`）。
- **环境 BLOCKED 升级**：win-arm64（MSVC ARM64 组件未装）+ linux（WSL sudo 密码）→ runbook 跨平台实测延期，带细节交需求方裁定。
- Phase 5 交接简报：真 my.1→my.2 更新链 + 浏览器渲染 §6.5 必验 + release.yml unsigned 适配 + 全平台引擎镜像实测 + 公开动作清单。

- [x] **Step 4: 计划闭合 commit**

```pwsh
git add docs/superpowers/plans/2026-12-22-rune-upgrade-phase4.md docs/fork/registry.md
git commit -m "docs: close phase 4 plan and registry"
```

---

## Self-Review（撰写时已执行）

1. **Spec 覆盖**：设计 §5（script/mb 改造 Phase 3 已交付；runbook 重写→T3；CI Flow ci/release→T1/T2；bun.lock brand→T5 Step 2 已在确证）；§阶段骨架 Phase 4 出口（mb 单测→T7；Flow gates 干跑→T5；runbook 全命令实测→T6 win-x64，跨平台 BLOCKED 升级）。release.yml verify-windows residual→T4 裁定登记 Phase 5。
2. **占位符扫描**：无 TBD/TODO；runbook 全文落盘；yml 适配给精确 old→new；构建/feed 命令精确。
3. **类型一致性**：release.ts 子命令/参数与侦察一致；tag 形态 stable/dev（beta 退役）贯穿 T1/T5/T6；channel dev（mb2 练习）/latest（stable）口径与 build-installers.yml 一致；产物命名 myopenbuild-<ver>-windows-<arch> 贯穿。

---

## Phase 4 执行记录（控制器）

### T1+T2 Flow 管线（spec review PASS）
- T1 `6302b27e42`：release.yml 从 main 取回 + beta 退役 2 处编辑。
- T2 `8b7d4703a7`：ci.yml 取回 + test_desktop（已删 Electron 测试）→ test_mb。
- diff vs main 恰 10 ins/10 del；YAML 独立解析通过（yaml@2.9.1）；core/cli/tui/brand_check/release_audit/gates-only 逐字保留。
- **真实两层 tag 门 ground truth**：resolve_tag glob `v*-my.[0-9]*`（宽松，v* 贪婪放过 beta-my.1，拦 mb1）+ plan_gate（plan.ts 严格 `^v<X.Y.Z>-my\.N$`/`^v<X.Y.Z>-mbN$`，拒 beta-my.1）。端到端：my.1 通过、mb1 止于 resolve_tag（练习不发版）、beta-my.1 过 glob 但 plan_gate 拒（beta 退役生效）。T5 Step 1 干跑口径已据此修正。

### T3 runbook（spec review PASS）
- `0efb863d81`：122 行/8816 字节/CR=0 逐字落盘，全锚点命中。

### T5 干跑确证
- Step 1：mb 28 pass + changelog mb1 门 True + 真实两层门 ground truth。
- Step 2：frozen-lockfile EXIT=0，"no changes"，bun.lock 零变化（brand workspace 条目已在）。
- Step 3：**发现并修复 engine.ts 真实 bug**（systematic-debugging 四阶段）：
  - 症状：首跑 engine-mirror windows-arm64/linux-x64 600s 零输出 SIGTERM。
  - 取证：diag1 上游可达 + 目标全在 + ranged GET ~3MB/s；diag2 office 14.4MB `arrayBuffer()` 60s 未完 vs cef 128.6MB **流式 getReader() 76s 完成**；diag3 office `arrayBuffer()` 28s（间歇）vs 流式 14s。
  - 根因：`fetchVerified` 用 `await response.arrayBuffer()`，Bun/Windows 对大引擎归档间歇停滞（cef >600s 未解析）；流式读取稳定。增 timeout 治标不治本。
  - 修复：`fetchVerified` 改流式 `response.body.getReader()` + 增量 sha256 + `Buffer.concat` 写盘（兼降峰值内存）。28 单测绿（fetchVerified 私有无单测，纯函数测试不受影响）。
  - 端到端确证：重跑 EXIT=0，8 目标 sha256 ok（browser 6 + office 2），feed version 158.0.7-69/0.5.1-11、history=[]、URL 重写至 binaryOrigin/engines/...，8 归档 589.5MB。
  - 修复 commit `56debd2e9f`（外部并行会话提交工作树编辑，内容逐字是控制器修复）。此修复亦解真发版非 x64 平台镜像阻塞。

### T6 runbook win-x64 全命令实测（spec review PASS）
- commit `8d907864c1`（仅 CHANGELOG +6 行，父 d1817c0709）：mb2 — 2026-12-23 练习小节。
- 构建：release-thin -NoPgo channel dev，13m21s EXIT=0（cargo 主库 12m42s）；`OPENCODE_RUNE_BUNDLE_CLI=0` 跳过 CLI bundle（练习简化路径）；Git Bash 显式路径跑 set-crate-version.sh 接受 2.6.5-mb2；三产物 D:\tmp\p4-t6-pkg（zip 87152542/tar.zst 82944344/setup.exe 83910656）；`--version`=myopenbuild 2.6.5-mb2 (dev)（package.ps1 内置冒烟 + 解包取证）；构建期戳 Cargo.toml/Cargo.lock 还原 0.0.1，bun.lock 未改。
- engine-mirror windows-x64 EXIT=0（流式修复版）：browser 158.0.7-69 3 targets（cef/wrapper/combined）+ office 0.5.1-11 1 target，~353MB sha256 全 ok，URL 重写。
- feed EXIT=0：desktop feed `update/api/dev/desktop/myopenbuild`（**顶层 sequence=1**，channel dev，Ed25519×3，sha256 匹配产物）+ changelog.json + manifest.json（channels.dev 2.6.5-mb2/upstream 2.6.5，3 assets）+ CLI api + release.json。
- upload-dry EXIT=0：8 immutable 键（releases/2.6.5-mb2/{zip,tar.zst,setup.exe,.published} + engines/browser×3 + engines/office×1），max-age=31536000,immutable。
- verify EXIT=1（**dry 预期**）：本地硬门 6 feed 文件 PASS；远程 GET 47992 ECONNREFUSED（无监听，与预期 404 同类「未上传/未伺服」dry 结果，如实记录 verify-note.txt，未盲起服务）。
- 证据 D:\tmp\p4-t6-evidence 16 文件。
- **spec review 修正**：sequence 在 feed 顶层 `j.sequence`（非 metadata.sequence）；控制器初查路径误用，确证 sequence=1 正确。

### T7 出口门 + 闭合（Phase 4 CLOSED）
- 出口门全绿（对当前 HEAD 重基线，含外部 brand/gateway 改动 48d2919aa4）：mb 28✅ brand 118✅ rust.ts --check 30 strings+1 byte arrays✅（consoleURL 不在 Rust 发射集，数不变）brand check 3123 files EXIT=0✅ 根门 bun run check 35/35 EXIT=0✅（FULL TURBO）guardrails 14/14 EXIT=0✅（101.1s）。
- merge-surface 重算：**1357 文件（1279 M+47 A+30 D+1 R）/25177 ins/20338 del/139 commits**（gate HEAD 8d907864c1=138，+1 闭合）；vs Phase 3 1332/129 = +25 文件/+10 commits。registry pin history 四代已记。
- registry 闭合：Phase 4 dispositions（T1–T6 + T4 裁定 + engine.ts 修复 + 外部会话事实）+ Phase 4 residuals + 环境 BLOCKED 升级 + Phase 5 交接简报；Phase 3 residuals 中 release.yml/全平台镜像两项更新为已处置；github 镜像状态改「同步（外部推）」。
- **环境 BLOCKED 升级（交需求方裁定）**：win-arm64 需 VS Installer MSVC ARM64 组件（VC.Tools.ARM64，aarch64 target 已装但链接库缺）；linux 需 WSL Ubuntu sudo 密码（paul）跑 setup-linux-zig-cc.sh 或 docker daemon。仅阻 runbook 跨平台 app 构建实测腿；win-x64 已全量实测。
- **Phase 4 出口判据达成**：mb 单测绿 + Flow gates 干跑过 + runbook win-x64 全命令实测过（跨平台受环境前置阻塞，登记升级）。

### 外部并行会话事实（共享分支）
- 本分支有外部并行 actor 活跃提交/推送：`48d2919aa4 feat(mb): point console and gateway at gateway-api.conn12.cn`（无关外部改动）、`56debd2e9f`（提交控制器 engine.ts 修复）、`35e1a66137`（提交控制器计划勾选）。HEAD==github/rune-upgrade（外部已推）。
- 控制器红线不变：不自行 push/推 tag；外部提交计入 merge-surface（T7 重算）；T7 出口门须覆盖外部改动（brand check/根门）。