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

### Phase 4（Rune 口径，win-x64，practice tag v2.6.5-mb2）

- **build**：release-thin -NoPgo channel dev，13m21s EXIT=0，`OPENCODE_RUNE_BUNDLE_CLI=0`（排练简化）；三产物 D:\tmp\p4-t6-pkg；`--version` = `myopenbuild 2.6.5-mb2 (dev)`；构建期 Cargo.toml/Cargo.lock 戳还原 0.0.1（never committed）。
- **engine-mirror**：windows-x64 EXIT=0（browser 158.0.7-69 3 targets + office 0.5.1-11 1 target，~353MB sha256 ok）。
- **feed**：EXIT=0，desktop feed 顶层 **sequence=1** channel dev，Ed25519×3，sha256 匹配产物 + changelog.json + manifest.json + CLI api + release.json。
- **upload-dry**：EXIT=0，8 immutable 键。**verify**：本地硬门 PASS；远程 GET 47992 ECONNREFUSED（dry 预期，未上传未服务）。
- 证据 D:\tmp\p4-t6-evidence（16 文件）；commit `8d907864c1`（仅 CHANGELOG mb2）。

### Phase 5（非公开准备，真实 stable 产物 + loopback 排练）

- **T1 真实构建**：my.1 8m19s / my.2 8m04s（release-thin -NoPgo channel latest BUNDLE_CLI=0），均 EXIT=0；banner 实证 `myopenbuild 2.6.5-my.N (latest)`（package.ps1 冒烟 + 解包 headless 双重取证）；产物 D:\tmp\p5-my1-pkg / p5-my2-pkg；commit `110f873753`（CHANGELOG my.1/my.2）。
- **T2 更新链**：stable feed 生成验证（my.1 seq1 / my.2 seq2，prev-manifest=desktop feed envelope 顶层 sequence，Ed25519×3，sha256 匹配）。**channel 硬约束实证**：rune-update anomaly.rs 硬校验 envelope.channel，debug runner 只接受 dev → stable feed 镜像 dev 不可行；排练口径=dev 练习 tag v2.6.5-mb3 承载真实 my.2 payload 字节（identity 硬链接）。E2E PASS：ready=mb3 → apply → banner `myopenbuild 2.6.5-my.2 (latest)`，dev seq=2 digest=真实 my.2 sha256，0 信任错误。harness 扩展 -PrevManifest + payload 推导 banner + try/finally 失败清理（commit `0cc401c25b`/`d0300502a4`）。证据 D:\tmp\p5-update-e2e。
- **T3 引擎 E2E**：OFFICE PASS（opened: 1 pages 1295ms exit0，Authenticode 发布者钉全链路）；BROWSER 安装 PASS（158.0.7.69 8.16s，4 tarball sha256 匹配，0 distrust；安装由启动预取触发）。**真实页面渲染受阻→用户裁定 B**：接受现有证据闭合，真实会话手动必验留公开前残留门（3084 被安装版 opencode service 占，scratch 无 live server；UIA 焦点不可靠）。证据 D:\tmp\p5-engine-e2e。
- **T4**：release.yml 保持惰性延期（Codeup origin，无 GitHub runner 可验证；适配点位登记 registry）。
- **T5 npm 干跑**：EXIT=0，13 包（12 leaf + wrapper），dist-tag latest，顺序 leaf→轮询可见→wrapper；**dist/npm 陈旧 2.5.1-my.1（npm 工具无版本守卫）→真实 npm 发布前置 cli build+pack**。CLI 自更新同源确证（Brand.updateAPIBaseURL，交付经 npm registry 信任非桌面 Ed25519）。
- **真实 release→release stable 链**（release my.1 polls api/latest→my.2）需真实站点 feed 到位（公开动作 OSS upload+站点部署后），loopback 排练无法覆盖。
