# myopenbuild fork changelog

Fork 自有发布说明（ newest first ）。上游 CHANGELOG.md 保持原样不动，本文件只记录 myopenbuild
自己的变化；发版管线会把它转成站点契约的 `/changelog.json`（桌面 What's New 面板消费），
所以每个发布 tag 必须有对应小节。

条目格式是硬约定：小节标题 `## v<版本> — <日期>`，`### Highlights` 下的
`- **标题**: 描述` 一行一条，没有粗体标题的行不会出现在面板里。

## v2.6.5-my.2 — 2026-12-23

### Highlights

- **更新链验收**: Phase 5 真实 my.1→my.2 更新链排练版（loopback，不发布）。

## v2.6.5-my.1 — 2026-12-23

### Highlights

- **Rune 首发基线**: myopenbuild Rune 化首个 stable 基线版（Phase 5 验收排练，不发布）。

## v2.6.5-mb3 — 2026-12-23

### Highlights

- **更新链排练夹具**: Phase 5 stable payload 更新链排练的 dev 练习标签（debug runner 只消费 dev channel；payload 为真实 my.2 字节，不发布）。

## v2.6.5-mb2 — 2026-12-23

### Highlights

- **Runbook 实测**: Phase 4 发版手册 Rune 口径 win-x64 全命令干跑练习版（不发布）。

## v2.6.5-mb1 — 2026-12-22

### Highlights

- **Rune 更新链落地**: 桌面自动更新换代到 rune_update 统一协议，Ed25519 签名验证 + 单调 sequence 防回滚；浏览器/Office 引擎改从自建镜像源拉取。（开发实践版，更新链 E2E 测试用）

## v2.5.1-my.3 — 2026-12-19

### Highlights

- **安装位置可选**: Windows 安装器改向导模式，手动安装时可自选安装目录；自动更新仍按用户级无感升级，老版本安装会自动迁移。

## v2.5.1-my.2 — 2026-12-19

### Highlights

- **品牌标识焕新**: 启动 splash、新建会话页顶部标题与全局 logo 统一换成全新绘制的 myopenbuild 字标（同一像素网格）。
- **首屏更轻快**: 移除绑定旧字母图形的新建会话彩蛋小游戏，标识改为静态渲染，首屏加载与交互更直接。

## v2.5.1-my.1 — 2026-12-18

### Highlights

- **订阅网关内置**: myopenbuild Console 提供商固定在 Popular 首位，账号登录即可使用国产模型订阅，上游各官方提供商原样保留。
- **全端品牌身份**: 桌面、CLI、TUI 与控制台界面统一换用 myopenbuild 名称与图标，OAuth 授权页同步显示新品牌。
- **自建更新源**: 桌面自动更新与 CLI 版本检查都走 myopenbuild.com，安装脚本与远程安装链同源。
