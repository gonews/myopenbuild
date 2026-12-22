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
可选：`minimum`（bool，缺省 false）、`metadata.required`（bool，二者任一 true = 强制更新，
绕过 rollout 延迟）、`sequence`（u64，顶层或 metadata）、
`metadata.rollout_percent` 或顶层（解析接受 0..=100，缺省 100；但签名 CLI
`--rollout` 强制 1..=100，即工具不会产出 0）、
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
manifest URL 解析，origin-absolute 路径在 unified 解析中允许）、`size`（**必需**，非零 u64）、
校验和（**必需**，`checksum: "sha256:<hex>"` 标签式，或裸 `sha256`/`sha512` hex，三选一）、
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
- **fork 双模式映射**（设计 D3，见 `docs/superpowers/specs/2026-12-20-rune-upgrade-design.md`；
  "未签名模式"指 **OS 代码签名**层未签名——manifest 层始终由 fork Ed25519 签名）：
  未签名模式 = fork 自有 Ed25519 密钥对 + `Required` + OS 策略 Disabled；
  签名模式 = 追加 `windows_publisher: AnyOf([fork发布者])` / `mac_team: TeamId(fork团队)`。
  sha256 校验和两种模式都始终验证。
- **公钥集合**：desktop feed 的 Ed25519 信任锚 = fork 自生成钥
  （`TrustPolicy.ed25519_public_keys`，Required）。引擎镜像 feed **不带 Ed25519
  签名**（上游引擎 index 无 signature 字段）——其信任锚是产物内文件的 OS 代码签名，
  上游发布者/team 钉保留在引擎 source crate 的 DEV_TRUST（镜像字节不动照样验）。
  "两把钥"指 fork Ed25519 公钥（updater config.rs）+ 上游 OS 发布者钉（引擎 source.rs），
  分属两个信任层，不在同一 TrustPolicy 内。
- 上游 OS 钉（仅引擎镜像复用上游签名产物时保留）：Windows
  `Anomaly Innovations, Inc https://anoma.ly/`、macOS team `5NZ4Q7NXJ4`。

## 5. Ed25519 签名（trust.rs / ed25519.rs / rune-update-sign）

target 签名 payload = 10 字段 NUL 分隔（`target_signing_message`）：

```
rune-update-v1\0target\0{app}\0{artifact}\0{channel}\0{sequence_dec}\0{version}\0{target_key}\0{size_dec}\0{alg}:{lower_hex}\0
```

patch 为 11 字段（`patch_signing_message`）：

```
rune-update-v1\0patch\0{app}\0{artifact}\0{channel}\0{sequence_dec}\0{version}\0{target_key}\0{patch_format}\0sha256:{from_hex}->sha256:{target_hex}\0{patch_size_dec}:{alg}:{lower_hex}\0
```

（末两字段为组合字段 `edge` 与 `patch_spec`。）RFC 8032 严格验证（拒非规范标量/
点编码/小阶点）。签名与种子编码：**base64**（`rune_base64::STANDARD`）。
`--channel` 必须与 manifest 的 `channel` 字段逐字一致（签名 payload 含 channel）。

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
rune-update-sign keygen [--out <seed-file>] [--force]
rune-update-sign manifest --app <slug> --artifact <name> --channel <ch>
    --version <ver> --sequence <u64> --target <key>=<file>[@<url>] (可重复)
    --key-file <path> | --key-env <VAR>
    [--rollout <1..100>] [--required] [--notes <text> | --notes-file <path>]
    [--patch <target>:<fmt>:<from_sha256>=<file>[@<url>]]
```

manifest 子命令自动哈希产物、填 size/sha256、签名、输出 schema:1 manifest——
**fork release.ts 直接调用它，不在 TS 里重实现签名**（script/mb 零依赖原则）。
fork 私钥种子存发版机（env/文件，绝不入库）；公钥内嵌 app 信任配置——
`keygen` 子命令打印公钥（base64），即内嵌值来源。

## 6. 版本比较与 up-to-date 判定

SemVer 2.0.0 数值比较（允许 `v` 前缀；prerelease 按规范逐段比较）。
`2.6.5-my.N` 是合法 prerelease：`my.1 < my.2 < … < 2.6.5`（release）。
fork feed 只含 fork 版本，排序自洽；跨上游版本升级（2.6.6-my.1）天然更新。
`is_up_to_date_for`：installed_sha256 命中 primary/alternate 即最新；
否则 `SemverNewer` 策略下 offered ≤ current 即最新。

**sequence 生命周期（fork 政策，Phase 3 落地）**：显式 `--sequence` 覆盖
（必须为正整数且 > 已发布 sequence，防回滚）> `--prev-manifest` 指向的已发布
manifest.sequence + 1 > 首发 1。**已发布 feed 文件本身即计数器**（站点仓
public/ 内的上一版 manifest，或上次 feed 输出），无独立状态文件。
`enforce_monotonic_sequence: true` 在客户端持久化比较（SequenceState）。

## 7. 引擎 feed（sidecar）

同一 unified API 协议，artifact 换 `browser-engine`/`office-engine`，
上游 app slug `opencode`（引擎镜像保留上游签名 → 信任钉不变，见设计第 4 节，
`docs/superpowers/specs/2026-12-20-rune-upgrade-design.md`）。
引擎版本 `<cef>-<ENGINE_REVISION>`；manifest 带 `metadata.history`（旧版回退）
与 `revoked_versions`。fork 镜像时**产物字节**不动、仅重写 manifest 的 URL 到 OSS——
安全性依据：`url` 不在签名 payload 内（第 5 节），故 URL 重写不破坏上游签名。

## 8. fork 映射速查

| 契约项 | 上游值 | fork 值 |
| --- | --- | --- |
| service base | opencode.ai/update | myopenbuild.com/update |
| app slug | opencode | myopenbuild |
| wire channel | latest/dev | latest/dev（beta 退役） |
| Ed25519 公钥集合 | 上游钥 | fork 自生成钥（desktop feed，Required）；引擎镜像 feed 无 Ed25519 签名（信任 = 上游 OS 发布者钉） |
| OS 签名策略 | Anomaly 发布者/team | 未签名模式 Disabled；证书位预留 |
| 资产 URL | opencode.ai/R2 | OSS 桶域名绝对直链 |
| sequence | 上游单调 | fork 每 channel 独立单调递增（显式 --sequence > 已发布 manifest+1 > 首发 1，第 6 节） |

## 9. 本地核验记录（2026-12-20）

对照 `C:\Users\Administrator\.cargo\git\checkouts\rune-c9b805e9ed8a3730\0e644dd` 逐项核验：

1. `unified_wire_channel` stable→latest：feed/anomaly.rs:461-466 ✅
2. manifest URL `{api_root}/{wire}/{artifact}/{app}` + current 查询：anomaly.rs:157-159、468+ ✅
3. 必需字段 channel（self 或 wire）/name=artifact/distribution=app/version；minimum 为可选 bool：anomaly.rs parse_unified_body ✅
4. target 字段 url/size/checksum(sha256|sha512|标签式)/signature/patches：feed/static_json.rs:505-583 ✅
5. preferred_targets 六组 -zst 优先：anomaly.rs:166-175 ✅
6. SignatureMode Required(默认)/WhenPresent/Disabled；TrustPolicy 五字段：trust.rs:14-23、320-326 ✅
7. 十字段 NUL 签名 payload、SIGNING_DOMAIN="rune-update-v1"：trust.rs:375-401 ✅
8. keygen/manifest 子命令、base64 STANDARD：bin/rune_update_sign.rs ✅
9. MAX_MANIFEST_BYTES=256*1024：feed/mod.rs:35 ✅

核验中发现并修正：`rune-update-sign` bin 带 `required-features = ["manifest-sign"]`
（Cargo.toml [[bin]]），构建命令必须加 `--features manifest-sign`（第 5 节已注明）。
