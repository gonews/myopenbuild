# myopenbuild fork-change registry

Ground truth for "what did we change": `git diff --name-status v2.6.5...HEAD`
(baseline = upstream `v2.6.5`, commit `224ee6e2b7`). After merging an upstream release `vX.Y.Z`,
**advance the baseline**: regenerate with `git diff --name-status vX.Y.Z...HEAD` and update the
baseline reference above — diffing against the old baseline would include the whole upstream
delta and pollute the list. Reconcile every group table with the regenerated output.

**Merge-surface size: 238 paths** (219 modified + 1 renamed + 1 deleted + 17 pure additions)
across **53 linear fork commits at `8253f3f861`** (Task 10 close; zero upstream
merges — the branch is a clean replay onto v2.6.5, see the D6 exception below). Counts are
pinned to that named commit for self-stability; later docs-only commits leave the path
count unchanged (live count: `git rev-list --count v2.6.5..HEAD`). The old v2.5.1-based registry (`git show main:docs/fork/registry.md`)
is superseded by this file; its Electron-era rows are dispositioned in the intent table, not carried.

## Baseline advance — the D6 stack-replacement exception

Baseline advanced **v2.5.1 (`d98c6c183c`) → v2.6.5 (`224ee6e2b7`)** — not by merging, but by a
**clean re-fork** (design D6, `docs/superpowers/specs/2026-12-20-rune-upgrade-design.md`):

- Upstream replaced the Electron desktop stack with **Rune** (native Rust desktop + WebGPU web
  app). The old fork's `packages/app`, `packages/gui-plugins`, Electron `packages/desktop`, and
  the plugin GUI tree are **dead upstream** — merging v2.6.5 into the old fork would have meant
  resolving hundreds of delete/modify conflicts in trees the fork no longer ships.
- Instead, branch `rune-upgrade` started at v2.6.5 and **replayed the surviving fork intents**
  (Phase 1, Tasks 1–9: brand infra, provider, ordering, publish identity, mounts/updater, OAuth,
  install chain, display sweep, fixture regen). Every old intent has an explicit disposition below.
- **History join (Phase 5, pending):** a future `git merge -s ours main` will record the old
  fork's history as merged without taking its tree, so later upstream merges see one lineage.
  This step is **irreversible and public — it requires explicit user confirmation** before running.
- After the join, resume the standing policy: **merge release tags only + rerere** (below).

## Fork policy

Three layers, in order of preference:

1. **Additive files** — new code upstream does not have: `packages/brand/*` (the `Brand` single
   source of identity), `script/brand/*` (build-time transform + audits + icon regen),
   `packages/core/src/plugin/provider/myopenbuild.ts` (+ its test),
   `packages/cli/test/uninstall.test.ts`, `docs/fork/*` (this registry, the rune feed contract),
   `docs/superpowers/*` (upgrade design/plans), `.github/workflows/build-installers.yml`
   (Phase-0 simplified three-platform installer workflow). These can never conflict textually.
2. **Build-time transforms** — display strings are rebranded while compiling, so most source
   files keep upstream's "OpenCode" text and stay unmodified. v2.6.5 mounts:
   `script/brand/bun.ts` in `packages/cli/script/build.ts` (the CLI Bun pipeline — the only
   surviving build mount; the old Vite mounts died with the Electron/app trees) and
   `transformBrandText` in `packages/core/script/generate-api-skill.ts` (generated API skill
   markdown). Scope re-derived for v2.6.5 in `script/brand/shared.ts`: `FORK_SOURCE` =
   `ui|protocol|schema|cli|tui` src `.ts/.tsx/.json`; `I18N_FILE` = those packages + `data`
   `i18n/` directories; `RAW_INSTALL_FILE` = the root `install` script only. Rust has **no
   transform** — its branding is surgical now and a `rust.ts` generator in Phase 2.
3. **Surgical edits** — behavior changes (provider, ordering, identity, publish/update
   endpoints, install chain) and display strings in trees the transform cannot reach
   (core, server, client, plugin, plugin-browser, cli-rs). Each group carries a merge checkpoint.

## Intent dispositions (old fork → v2.6.5)

| Old intent | Disposition |
| --- | --- |
| ① core provider | **Ported** to v2.6.5 `provider.ts` Modal→Neon slot + `provider/myopenbuild.ts` (`createLocalProviderPlugin` compat) — Task 2 |
| ② ordering (cli/tui/cli-rs) | **Re-pinned** (Task 3); app catalog `order.ts` dead upstream → desktop pickers ordering Phase 2 |
| ③-desktop identity | Electron dead upstream → **Phase 2** Rune `win-install/product.rs` + `updater/config.rs` rebuild |
| ③-CLI publish | **Ported** (name/bin/build/pack/turbo/updater endpoints) — Tasks 5/6 |
| ④ mounts | cli Bun + core api-skill **ported** (Task 6); Vite mounts dead upstream; Rust transform Phase 2 new approach |
| ④ sweep | Transform shape **re-derived** for v2.6.5 (Tasks 1/8) — brand-check driven, not blind-copied |
| ⑤ icons | Binary/Electron surfaces dead → **Phase 2** Rune `icons.ts` regen (same master, kept on `main`: `packages/desktop/icons/app-icon.png`) |
| ⑤ OAuth | **Ported** (`oauth.ts`/`litellm.ts` three values) — Task 4 |
| ⑥ install | **Ported to the new base** (CPU check kept + branded, v1 branch removed) — Task 7; ssh/wsl → `desktop/plugins/*.js` + CLI pair/ssh-askpass; Electron desktop-cli/app i18n dead upstream |
| ⑦/⑨ release pipeline | **Phase 4/5 rebuild** (`rune_update` contract: `docs/fork/rune-feed-contract.md`); old `script/mb/` electron-updater tooling stays on `main` |
| cli-rs fixtures | Transform shape — **regenerated** against branded TS source (Task 9, selective adoption) |

Stale old-registry rows dropped: the `packages/plugin/src/gui/vite.ts` mount (the whole plugin
GUI tree is gone in v2.6.5), all Electron desktop/app/gui-plugins surgical rows, the
`script/mb/` release tables, and the old icon-channel tables. They live on `main`'s registry.

## Edited upstream files (the surgical list)

Legend: file → intent → **merge checkpoint** (what to verify when merging upstream).

### ① Core provider — Task 2 `04480a5f51` (1 surgical file; additions: `provider/myopenbuild.ts`, `test/plugin/provider-myopenbuild.test.ts`)

| File | Intent | Merge checkpoint |
| --- | --- | --- |
| `packages/core/src/plugin/provider.ts` | Register `MyopenbuildPlugin` + `MyopenbuildKeyPlugin` in the Modal→Neon slot | Upstream adds plugins: keep `MyopenbuildPlugin` **immediately before `MyopenbuildKeyPlugin`** (factory-before-key invariant: the key sign-in only survives when the factory registers first), after Modal, before Neon. Import block alphabetical. `OpencodePlugin`/`internal.ts` untouched. |
| `packages/core/package.json` + `bun.lock` | `@myopenbuild/brand` workspace dep | Upstream bumps deps: re-add the brand entry; `bun install --registry https://registry.npmjs.org` (npmmirror rewrites the whole lock) |

Discovery is key-gated (`client.apiKey === undefined` → no request; the gateway 401s keyless
probes). Known residuals: empty-string apiKey bypasses the gate; blanket `tools: true` (below).

### ② Provider ordering — Task 3 `45c1f494bf` + Task 9 `631c3d7c3f` (12 files)

| File | Intent | Merge checkpoint |
| --- | --- | --- |
| `packages/cli/src/commands/handlers/auth/login.ts` | `auth login` choice list: myopenbuild first | Upstream adds choices: myopenbuild stays the first entry |
| `packages/cli/src/commands/handlers/auth/shared.ts` | Shared provider-choice ordering helper | Upstream changes ordering logic: keep myopenbuild head |
| `packages/tui/src/component/dialog-integration.tsx` | TUI integration dialog order | Upstream adds integrations: keep myopenbuild first |
| `packages/tui/src/component/model-options.tsx` | TUI model picker order | Upstream adds models/providers: keep myopenbuild first |
| `packages/cli-rs/crates/cli/src/commands/auth.rs` | Rust CLI auth choices: myopenbuild first | Upstream adds providers: keep myopenbuild first |
| `packages/cli-rs/crates/tui/src/dialogs/integration/mod.rs` | Rust TUI integration dialog order | Same |
| `packages/cli-rs/crates/tui/src/dialogs/model.rs` | Rust TUI model dialog order | Same |
| `packages/cli/test/auth-login-choices.test.ts`, `packages/cli/test/auth.test.ts` | Assert myopenbuild-first | Upstream rewrites expectations: re-apply myopenbuild-first assertions |
| `packages/tui/test/cli/cmd/tui/integration-options.test.ts`, `model-options.test.ts` | Assert TS dialog/picker order | Same |
| `packages/cli-rs/crates/tui/tests/all/models.rs` | Positive myopenbuild-first ordering coverage (Task 9 Minor #1: `support::Fake` myopenbuild row appended last, asserted first) | Upstream rewrites: keep the positive pin |

TS↔Rust full-order parity holds for the fork pin; the pre-existing upstream model-picker
divergence (no name tiebreak in Rust) is upstream-owned — see residuals.

### ③-CLI publish identity — Task 5 `03cce1231c` (23 files)

| File | Intent | Merge checkpoint |
| --- | --- | --- |
| `packages/cli/package.json` | Published as `myopenbuild`, bin `myopenbuild`, `myopenbuild-cli-*` subpackage deps, brand dep | Upstream changes scripts/deps: keep name/bin/subpackage ids |
| `packages/cli/bin/myopenbuild.cjs` (**renamed** from `opencode.cjs`, R095) | npm launcher resolving `myopenbuild-cli-*` platform subpackages | Upstream changes the launcher: port changes to the renamed file |
| `packages/cli/bin/opencode2.cjs` (**deleted**) | Secondary bin removed (fork ships one bin) | If upstream re-adds/changes it, keep deleted |
| `packages/cli/script/build.ts` | Build naming + brand transform mount (also ④) | **Keep the `script/brand/bun.ts` mount** (after `appAssetsPlugin`, before `solidPlugin`) and `OPENCODE_CLI_NAME: "'myopenbuild'"` define |
| `packages/cli/script/build-node.ts`, `vite.node.config.ts` | Node build target naming (`myopenbuild-node` define) | Keep myopenbuild naming |
| `packages/cli/script/pack.ts` | Packs `myopenbuild-cli(-node)-<platform>-<arch>` | Keep `packagePrefix: "myopenbuild-cli-"`; `opencodeSourceBinary` dead condition inherited (residual) |
| `packages/cli/script/service-smoke.ts` | Smoke test binary name | Cosmetic |
| `packages/cli/dev/{entry,refresh,route.tsx,tui}.ts` | Dev-server imports follow the rename | Keep wiring (dev mode shows upstream brand — known residual) |
| `packages/cli/Dockerfile` | Image ships `myopenbuild` binary | Keep myopenbuild bin paths (`opencode-image.tar` output name kept — whitelist) |
| `packages/cli/src/commands/commands.ts` | L73 root-name fallback `myopenbuild` (source-run exception, controller-approved) + Task 8 command descriptions ×5 | **Upstream changes the fallback or descriptions: keep myopenbuild; auth.test.ts/mini.test.ts USAGE assertions synced in Task 10 (`cddef46665`, see residuals)** |
| `packages/desktop/scripts/fetch-cli.mjs` | Downloads branded `myopenbuild-cli-*` subpackages; destName `myopenbuild-cli[.exe]` | Coupling with Rust sidecar resolution/spawn names **closed T3 `749f35962d`**; `GUI_EXE_NAMES` rebrands T4. Upstream fetch-cli churn: keep fork destName + closed-coupling header |
| `turbo.json` | `myopenbuild#typecheck:tsc` entry tracks the renamed cli package | Upstream adds package entries: the `myopenbuild` entry must keep tracking the cli package name |
| `packages/cli/test/{debug-config,debug-paths,default-directory,login-alias,mcp-auth-choices,server-connection}.test.ts` | Assert paths/identity | Upstream rewrites: re-apply myopenbuild expectations |

### ④ Transform mounts + updater endpoints — Task 6 `9cd20a72e7` + `91dcd3bbb2` (9 files)

| File | Intent | Merge checkpoint |
| --- | --- | --- |
| `packages/cli/script/build.ts` | `brandTransform` mount (also ③) | Keep mount position + first-match comment |
| `packages/core/script/generate-api-skill.ts` | `transformBrandText` over the generated API skill (comment block + import + INDEX_HEADER + render double-wrap, faithful to old fork `303c52aeb2`) | Upstream changes generation: keep the transform call; **regenerate + commit the md after mounting changes** (`generate:api-skill`; `opencode-api-skill.test.ts` compares byte-for-byte) |
| `packages/core/src/plugin/skill/opencode/api.md`, `opencode/api/session/index.md` | Regenerated branded API skill docs | Regenerate, never hand-merge |
| `packages/cli/src/services/updater.ts` | Version check + self-install from `Brand.updateAPIBaseURL`; curl method downloads `${Brand.siteURL}/install`, detects `~/.opencode/bin/myopenbuild`; 7 lowercase retry command words re-derived (L249/334/381/462/545/584/602 — old fork missed them) | Upstream changes update logic: keep myopenbuild.com endpoints; re-derive lowercase command words on upstream edits (LEAK_PATTERN is display-token only) |
| `packages/cli/test/updater-install.test.ts` | Asserts updater endpoints/install; node define gate `myopenbuild-node` both sides; brew refs + `opencode-ai@1.0.0` negative fixture kept | Upstream rewrites: re-apply; blob was byte-identical to old fork at port |
| `packages/tui/src/component/usage.tsx` | **goName hoist**: full literals `"OpenCode Go"`/`"OpenCode Go Plus"`/`"OpenCode Go Teams"` so the transform lookahead protects kept integration names in the 5 title templates (planName/body/experiments untouched) | **Upstream edits the title templates: keep the full-literal hoist** — interpolating `OpenCode ${plan}` would corrupt kept names under the transform |
| `script/brand/shared.ts`, `shared.test.ts` | +3 anchored binary allowances (below), pool-adjacency comment fix, prose negative pin | Self-contained fork infra |

### ⑤ OAuth client metadata — Task 4 `6c07b64a79` (3 files)

| File | Intent | Merge checkpoint |
| --- | --- | --- |
| `packages/core/src/mcp/oauth.ts` | DCR `client_name`/`client_uri`/`logo_uri` → myopenbuild / https://myopenbuild.com / https://myopenbuild.com/web-app-manifest-512x512.png | Upstream edits the metadata block: keep the three values; **the site must serve that PNG path** (Phase 4/5). `CLIENT_METADATA_URL` (opencode.ai/oauth/opencode/client.json) + `clientInfo.name` kept |
| `packages/core/src/plugin/provider/litellm.ts` | Same `client_name` swap (+ instructions) | Same |
| `packages/core/test/mcp/oauth.test.ts` | Pins the exact DCR payload | Upstream rewrites: re-apply |

### ⑥ Install chain + remote CLI — Task 7 `064bf04319` + `f5d2b16a6f` (9 files)

| File | Intent | Merge checkpoint |
| --- | --- | --- |
| `install` (root) | Rebranded on the **new base**: `APP/SOURCE_APP=myopenbuild`, banner, metadata `myopenbuild.com/update/api/latest/cli/npm` (version only), unscoped `myopenbuild-cli-$target` tgz, docs/troubleshooting links. **CPU check kept + branded** (new upstream block); **v1 branch, `@opencode-ai` 404 fallback, `package_scope`, `install_legacy_shim` (opencode2) removed** (fork has no v1 history; is_v1 was actively broken, not inert). `INSTALL_DIR=$HOME/.opencode/bin` kept (functional data dir) | Upstream changes installer logic: keep myopenbuild names/URLs + the removals; re-decide any new legacy branches explicitly, never blind-merge |
| `packages/cli/src/services/retained-image.ts` (+ test) | curl-install probe `myopenbuild.exe` (L64 only); **L12 pattern / L28 target `opencode-` prefix kept** (internal artifact name, avoids orphaning transition-period links) | Keep the probe rename + the kept prefix |
| `packages/cli/src/commands/handlers/pair.ts` (+ `pair-remote-consent.test.ts`) | L77 display surgical + 7 lowercase command words (L19/69/79/109/114/148/150); `OpenCode` import/make identifiers kept | Upstream edits: keep myopenbuild display + command words |
| `packages/desktop/plugins/ssh/command.js` | discoverScript (`command -v`/`.opencode/bin`/cache glob), binaryPath, archiveUrl/latestMetadataUrl (unscoped `myopenbuild-cli` tarball), installScript destination `package/bin` ×3 | Keep names; state paths `opencode/service*.json` + `OPENCODE_SSH_*` sentinels kept |
| `packages/desktop/plugins/ssh/bootstrap.js` | `TARBALL_RE` trust allowlist → `myopenbuild-cli-…` (fork's own tarball URL validation, **not** an upstream functional id); verified 12 canonical fork URLs match, upstream/off-host rejected → fallback | Keep the branded regex mirroring command.js archiveUrl |
| `packages/desktop/plugins/wsl/runtime.js` | DISCOVER_SCRIPT candidate binary names + installScript URL → myopenbuild.com/install + verify binary; config/state paths, `__oc_`, `OPENCODE_*` env, PATH-prepend dir kept | Keep; **renamed candidates no longer discover upstream opencode installs** (deliberate, residual) |
| `packages/desktop/plugins/wsl/service.js` | Comments only; **L19 basicAuth user "opencode" kept** | Keep |

`ssh-askpass.ts` verified zero identity references (only `OPENCODE_SSH_ASKPASS_*` env) — no
change needed. Phase 2 boundary: plugin UI display strings/locales values/whatsnew URL stay
upstream-branded for now; internal identifiers (`install-opencode` action, `opencodeChecks`,
i18n key names) are **permanent KEEP**.

### ④/⑧ Display sweep — Task 8 `454f1a9cea` + `8e13a6fb1c` + Task 9 `c13b376457` (101 files)

One intent for all rows: *the fork's display name replaces upstream's where the transform
cannot reach*. Shared merge checkpoint: *upstream edits the same lines → resolve keeping the
myopenbuild token; lowercase command words and assertion lines only — never re-sweep
transform-covered source*. Enforcement: `bun script/brand/check.ts --require-targets` after a
fresh build (zero leaks at Phase 1 exit).

- `packages/core/src` (27): `artifact.ts`, `codemode/tool.ts`, `machine/driver.ts`, `mcp/index.ts`,
  `oauth/page.ts`, `plugin/host.ts`, `plugin/skill.ts`, `push/watcher.ts`,
  `plugin/provider/claude-agent/{claude/sessions.ts, language-model/system-prompt.ts, sync/catch-up.ts, tools/pending.ts, tools/server.ts}`,
  `session/to-session-error.ts`, `snapshot.ts`, `tool/plugin/{env-secret,opencode,websearch}.ts`,
  prompt/skill docs `plugin/command/initialize.txt`, `plugin/skill/{opencode-api.md, opencode.md, report.md}`,
  system prompts `plugin/system-prompt/{gpt-6.2.txt, gpt-astra-6.3.txt, gpt-astra.txt, gpt.txt}`,
  `session/runner/prompt/system.txt` (+9 core tests incl. `plugin/skill.test.ts` old-fork breakage fix).
- `packages/cli` (11 src + postinstall + 4 tests): `acp/service.ts` (**terminal-auth command word —
  old fork missed**), `commands/commands.ts` descriptions ×5, `handlers/{machine/common,mcp/auth,uninstall,upgrade}.ts`,
  `server-process.ts`, `services/{port-owner,remote-tunnel,service-config}.ts`, `script/postinstall.mjs`
  (install-time error/CPU strings — old fork missed); `uninstall.ts` L159 dual shell-config marker
  (`# myopenbuild` + `# opencode`) + new `uninstall.test.ts` (6 tests).
- `packages/tui` (4 src + 4 test): `dialog-update.tsx` (all 5 fixture-coupled lines),
  `util/{error-details,tool-display}.ts`, `feature-plugins/sidebar/footer.tsx`,
  `dialog-pair.tsx` L71 (Task 9 missed-sweep fix). `error-component.tsx` source **not** touched
  (transform-covered; old fork's surgical edit was redundant).
- `packages/server/src/routes.ts`, `packages/plugin/src/runtime.ts`,
  `packages/plugin-browser/src/{machine,skill,tools}.ts`, `packages/client/src/service-contender.ts`.
- `packages/cli-rs` (29 src + 7 test + 1 parity source): `acp/{error,service,translate}.rs`
  (service L64/65/L70 terminal-auth; **L91 agentInfo "OpenCode" kept — protocol identity**),
  `cli/src/args.rs` + `commands/{machine,mcp,pair,upgrade}.rs` (upgrade keeps `opencode-native`),
  `mini/{footers/permission,prompt/complete,shell}.rs`, `plugin/loader/npm.rs`,
  `service/{connect,contender,ensure,stop}.rs`, `tui/dialogs/{error_details,pair,update}.rs`,
  `tui/features/{title,update_notification}.rs`, `tui/features/attention/notify.rs` DEFAULT_TITLE
  (missed-sweep fix: source KEEP under transform ≠ product parity for untransformed Rust),
  `tui/plugins/sidebar_footer.rs`, `tui/routes/session/permission.rs`, `tui/terminal/pane.rs`,
  `ui/tool_info.rs`, tests `cli/tests/{delegate,service}.rs`, `acp/tests/{error,session}.rs`,
  `tui/tests/all/{mcp,permission,system}.rs`, `service/tests/lifecycle.rs`,
  parity source `component/E.18b-system.tsx` L240 (brew formula kept).
- Fixture-coupled TS sources (assertions regenerated in Task 9, never hand-merged):
  `commands.ts` ↔ `args.rs`, `dialog-update.tsx` ↔ `update.rs`, `tool-display.ts` ↔ `tool_info.rs`,
  `footer.tsx` ↔ `sidebar_footer.rs`, `E.18b-system.tsx` ↔ `system.rs`.

### cli-rs fixtures + parity infra — Task 9 (regen `8dd1c92bb9` 25 files + `cc3b8eb36b` counter; infra `64d4612b4b` 39 files + `628b9bd177` 4 files)

| Group | Files | Merge checkpoint |
| --- | --- | --- |
| Regenerated fixtures (26) | `cli/tests/fixtures/cli/{errors.json, help/{opencode,run,uninstall,upgrade}.txt}`, `fixtures/commands.json`, parity `E.14/{overlay,sidebar×3}`, `E.15a/viewer×2`, `E.15b/turn`, `E.18b×8`, `U.5/tool-info`, `rs-theme-colors/tokyonight-light-sidebar×3`, `script/counter.json` | **Regenerate against the branded TS source, never hand-merge.** Selective adoption ruling: only the branding-only subset was copied back from the WSL regen; moving-master deltas stay at HEAD (below) |
| Generation define | `parity/cli/client.ts` `cliNameDefine = ["--define", 'OPENCODE_CLI_NAME="opencode"']` wired through `parity/fixtures.ts`, `script/drift.ts`, `script/generate.ts` | **Keep the define on every fixture-spawning path** — fixtures are generated from untransformed TS source; the define pins USAGE/root-name to `opencode` for the Rust spec (sandbox env `OPENCODE_CLI_NAME` is Rust-only) |
| fileURLToPath infra (39) | `script/gen/*` (15), `parity/oracle/*` (15), `parity/{app/scenarios.test.tsx, component/E.16-models.tsx, component/U.6-motion.tsx, fixtures.ts, lib/component.tsx}`, `script/{drift,generate,generate-api,perf}.ts` | Windows `URL.pathname` drive-letter mangling fix (standard URL spec, upstream Linux-centric infra). Upstream edits: keep `fileURLToPath`; registry-tracked environment adaptation |

### Phase 2 — Rune desktop identity (complete, T1–T13 closed; plan `docs/superpowers/plans/2026-12-22-rune-upgrade-phase2.md`)

#### T1 Brand source + rust generator + crates/brand + check extension — `598933cf21` + `88573c1468`

| File | Intent | Merge checkpoint |
| --- | --- | --- |
| `packages/brand/src/index.ts` (fork-owned) | +6 fields: scheme/publisher/desktopBinaryBase/cliBinaryBase/dataDirSlug/changelogURL; updateBaseURL comment → rune_update AnomalyFeed | Fork-owned; no upstream conflict |
| `script/brand/rust.ts` + `rust.test.ts` (fork-added) | Brand → `crates/brand/src/lib.rs` generator (30 pub const) + `--check` drift gate | Fork-added; generator reads Brand, never hardcode |
| `script/brand/{shared,check,shared.test}.ts` | rustLiteralBodies (nested comments/raw strings) + RUST_FILE_ALLOWANCES (file×exact-literal) + desktop targets + sync gate at check head | Fork-owned infra; **allowances converge during sweeps** (empty-turning entries harmless); RUST_BINARY_ALLOWANCES re-derived from real bytes at exit |
| `packages/desktop/crates/brand/` (fork-added crate `opencode-brand`) | Generated identity constants, zero deps, `#![forbid(unsafe_code)]` | **Generated — regenerate via `bun script/brand/rust.ts`, never hand-merge**; upstream crate churn irrelevant |
| `packages/desktop/Cargo.toml` + `Cargo.lock` | members + `"crates/brand"` (alphabetical, after authenticode) | Upstream adds members: keep the brand entry; lock via cargo |

Red baseline at T1: 370 leaks / 259 files (.rs 158/59 files, locales 190, plugins JS 17, toml 3,
html 1, webmanifest 1) — `D:\tmp\p2-t1-red-baseline.txt` + counts. Expected-red arc: sweeps T7–T9
burn it down; exit gate T13 zero. Arc so far: 370 (T1) → 356 (T2) → 347 (T3) → 338 (T4/T5/T6)
→ **148 (T7: locales 190 → 0 via sweep + key-scoped allowances)** → **22 (T8: .rs 126 → 0
via 76 sweeps + 50 new allowances; remaining js 17 + toml 3 + markup 2 = T9 scope)** →
**0 (T9: brand check exit 0, 3146 files — all source leaks zero; binary audit re-derived at T13)**.
T13 exit: source 3123 files exit 0; shipped exe zero leaks, dll 27 uncovered → 0 via
23 anchored RUST_BINARY_ALLOWANCES (all upstream/coexistence/functional referents).

#### T2 win-install identity + clean break + data dirs — `cb0acd1ca8` + `4550c112fc` + `62925b665f` (+fixes `cef1d01c06` + `7810050725`)

| File | Intent | Merge checkpoint |
| --- | --- | --- |
| `crates/win-install/src/{product,lib}.rs` + `Cargo.toml` | Identity from brand crate (EXE/DLL/PUBLISHER/HOMEPAGE/SCHEME/APP_ID*/BETA_ID/LINUX_PACKAGE_NAME*); to_spec app artifact `myopenbuild/desktop`, accepted `["desktop"]`, no allowed_existing_exes; folder rule kept | Upstream identity churn: re-derive from Brand, keep folder rule (stable/dev folder=id) |
| `crates/win-install/src/win/{electron,location,mod}.rs` | **D2 clean break: Electron migration machinery removed** (CHANNELS/InstallMode/ReplaceElectron/AdoptLegacyRune/hand-back/retire-legacy); kept `is_shared` guard + `running/close_for_install` + `owned_by_other_channel` (fork family predicate) | **Upstream churn in this area NOT adopted** — fork deliberately diverged; never re-import migration paths (they would hijack upstream `opencode://` and target upstream Electron installs) |
| `apps/installer/src/install.rs` + `apps/desktop/.../system/install.rs` | receipt/finish calls dropped; uninstall temp copy `myopenbuild-uninstall-{pid}.exe`; folder_of slug `myopenbuild`; uninstall display strings swept | Upstream installer changes: keep no-receipt flow + fork slug |
| `apps/desktop/.../system/dirs.rs`, `plugin_host/runtime/sources.rs`, `surfaces/glitch/split.rs`, `features/updater/src/config_os.rs` (forbidden_data_dirs only), `features/export-logs/src/redact/paths.rs` | Data dirs keyed by fork slug `myopenbuild` (+.debug/.stable/.beta/.pr-N); plugin sibling scan + glitch scratch keyed too; forbidden list keeps upstream rune-opencode* protection AND adds fork family | Upstream adds data dirs: keep fork slug keying + both families in forbidden/redact lists; `official()`/`engine()` coexistence reads untouched |
| `script/brand/{shared,shared.test}.ts` | electron.rs exe-name allowances converged (deleted with CHANNELS); precision test synced to live entries | Allowances converge with sweeps; test must track allowance table |

Brand check 370→356 (win-install group 12→0). Residuals for sweeps: ~~opencode-storage import
comments~~ **done T8 `a56a8ced56`** (%APPDATA%\myopenbuild sync); plugin-spec
writing-a-plugin.md data-dir description still says rune-opencode (lowercase — LEAK_PATTERN
does not catch; explicit grep needed; T9).

#### T3 bundled CLI naming coupling — `749f35962d`

| File | Intent | Merge checkpoint |
| --- | --- | --- |
| `apps/desktop/.../sidecar/cli.rs` | executable/dev_executable/cli_binary names from brand; two-round system fallback (fork first, upstream coexistence kept); official readers pinned to upstream names; version file/threads/ERR_CLI_NOT_FOUND fork | Upstream sidecar churn: keep fork-first two-round fallback + pinned official readers (`find_official_app_cli` 9 literals, `find_official_staged_cli` upstream name); **793/800 lines after T8 dead-candidate deletion — Rule 8 headroom 7 lines** |
| `apps/desktop/.../sidecar/{mod,process,trampoline}.rs`, `shell/menus/app_menu.rs` | Comment-only sync to renamed artifacts | Comments follow behavior; no functional divergence |
| `apps/desktop/.../system/install_cli.rs` | macOS install targets/Resources/osascript/tmp names → myopenbuild; `~/.opencode` functional dir kept | Upstream macOS install changes: keep fork names + functional dir |
| `features/updater/src/{config,config_os}.rs` + `Cargo.toml` | EXCLUDED_SIBLING_BINARIES first entry + extra_warm_binaries (mac/linux) + linux version file → brand CLI names; other excluded entries are cargo names KEEP | Updater identity T4 continues here; keep cargo-name exclusions |
| `script/brand/shared.ts` | sidecar/cli.rs allowance refined to 9 exact official literals (verified against find_official_app_cli) | Allowances track real literals; re-verify on upstream official-path churn |

Observations (non-blocking): fork npm shim not searched in fork fallback round (latent,
best-effort; product decision); beta slug missing from self-exclusion (upstream parity);
~~cli.rs L411–415 hardcoded upstream share slugs become dead candidates after T5 (optional
cleanup → LINUX_PACKAGE_NAME*); service.rs L203 comment + `opencode-rune:` log prefixes
(mod.rs L709/cli.rs L369) sweep with T8~~ **done T8 `a56a8ced56`** (dead candidates deleted,
793 lines; log prefixes renamed in lockstep across 19 files).

#### T4 updater identity constants — `1045d44720`

| File | Intent | Merge checkpoint |
| --- | --- | --- |
| `features/updater/src/config.rs` | DEFAULT_SERVICE_URL/TEAM_BUNDLE_ID/HELPER_PREFIX/GUI_EXE_NAMES (4 items incl dev cargo name `opencode-desktop`)/NIX tag/user_agent/app_slug/build_feed app name from brand or fork values | **Trust pins NOT touched** (MAC_SIGNING_TEAM/TrustPolicy/is_unified_service = Phase 3); upstream identity churn: re-derive from Brand, keep trust pins until Phase 3 |
| `features/updater/src/config_os.rs` | linux package/wm_class/url_scheme from brand; stage+banner prefix myopenbuild; X-MyOpenBuild-Managed/Prefix (upstream rune-update reads via cfg — config-driven, both sides covered); legacy_stage_slug MyOpenBuild; legacy_desktop_prefix_keys stays empty (clean break: never claim old OpenCode .desktop files) | Upstream xdg/env marker churn: keep cfg-driven fork markers; forbidden_data_dirs/sentinels/env KEEP |
| `features/updater/src/{windows,lib}.rs` | POLICY_KEY SOFTWARE\Policies\myopenbuild; DEFAULT_BUILD display names from brand | EXPECTED_PUBLISHER untouched (Phase 3) |
| `apps/desktop-thin/src/main.rs` | HELPER_PREFIXES lockstep with HELPER_PREFIX (rune-update-helper- kept) | LIBRARY rename = T5; keep prefixes lockstep with config.rs |

Perf harness lockstep for T5: `perf/helpers/run-update-restart.ts` L229 receipt app + L238
simulated helper name, `perf/helpers/variant.ts` L255 helper-prefix filter (reviewer-assigned).

#### T5 packaged binaries + version banner + packaging scripts — `4f88fca6c7` + `829ba5fa48`

| File | Intent | Merge checkpoint |
| --- | --- | --- |
| `apps/desktop/.../launch/boot.rs`, `apps/desktop/src/lib.rs` | Version banner from brand VERSION_BANNER_PREFIX ("myopenbuild <v> (<channel>)"); four-site lockstep with config_os (T4) + package.ps1 gate | Upstream banner churn: keep brand-derived four-site lockstep |
| `apps/desktop-thin/{build.rs,src/main.rs}`, `apps/{desktop-library,desktop,installer}/build.rs` | LIBRARY/embed/setup resource names → myopenbuild-desktop.dll / myopenbuild[-dev]-setup.exe; THIN_VERSION bumped per build.rs convention (behavior change); ENTRY/HELPER_PREFIXES kept | **Cargo output names KEEP** (opencode-desktop-thin.exe/opencode_desktop_app.dll/opencode-rune-setup.exe are copy sources); THIN_VERSION convention: raise when main.rs behavior changes |
| `apps/installer/scripts/package.ps1` + `apps/desktop/scripts/*` (release/build-app/package-linux/smoke/validate/bundle/dev/pgo/set-crate-version/make-zsync) | Staged/artifact/.app/bundle names fork; gates lockstep; linux compat items KEEP (Replaces/Obsoletes/compat_relaunch/compat_desktop/apparmor/triggers/cache/user-agent/Maintainer/zsync coordinates) | Upstream packaging churn: re-classify cargo-name KEEP vs staged/artifact rename; compat items stay until Phase 3 feed decision |
| `.github/workflows/build-installers.yml` (fork-added) | Linux artifact names myopenbuild-desktop-linux-* | Fork-owned workflow; upstream workflows inert, never touched |
| `perf/{strobe.json,helpers/variant.ts,helpers/run-update-restart.ts,pre-release.ts,macos-open.ts}` | Artifact stems/candidates/helper simulation lockstep; strobe app key opencode-rune KEEP (benches reference); DEFAULT_REPO/DEFAULT_FILES_BASE KEEP (Phase 3) | Perf harness follows production identity; re-derive on upstream perf churn |

T8 follow-ups (reviewer-assigned): crash-marker prefix `opencode-rune ` coordinated rename
across crash.rs reader + place.rs/os/win.rs/os/unix.rs/fault_log.rs writers (changing one side
breaks parsing); cli.rs L411–415 dead share-slug candidates cleanup (implementer's
"upstream compat" rationale was factually wrong — they probe fork CLI name under upstream
dirs, a combination no packaging produces); variant.ts L33 PREFERRED_MAC_BINARIES upstream
names + L234 inaccurate exclusion comment.

#### T6 popular providers — `b59ad4f19e`

| File | Intent | Merge checkpoint |
| --- | --- | --- |
| `crates/opencode-pickers/src/host/models.rs`, `features/connect/src/view.rs` | POPULAR prepend myopenbuild (11 items, both sites lockstep; upstream ids/order kept) | Upstream POPULAR/order.ts churn: keep myopenbuild first, re-derive upstream order; tagline/Go-hiding/FEATURED stay upstream |

#### T7 i18n 64-locale sweep + key-scoped allowances — `98341e1989` (+fix `5c9c136870`)

| File | Intent | Merge checkpoint |
| --- | --- | --- |
| `crates/opencode-i18n/locales/{rune,official,fill}/*.json` (190 files) | Display values rebranded (8162 replacements then 511 upstream-identity values restored); keys/order/format/`rune.egg.*` untouched; intl byte-identical | **Upstream locale sync FORBIDDEN** (sync.ts header declaration); after an upstream merge re-run `bun script/brand/desktop.ts --write` (idempotent, allowance-aware) |
| `crates/opencode-i18n/sync.ts` | Fork-ownership header: official/intl layers are fork-swept, never re-sync from upstream checkout | Re-derive sweep after merges, not re-sync |
| `script/brand/{shared,check,desktop,desktop.test}.ts` | `LOCALE_KEY_ALLOWANCES` (file×key×literal, phrase-span level, 4 entries: provider display name / seed "OpenCode Desktop" / de compound "OpenCode-Desktop" / bare retry-target "OpenCode"); check.ts parses locale catalogs value-by-value with key context; desktop.ts keeps allowance spans verbatim (re-run never rebrands them); non-catalog JSON keeps raw scan | Fork-owned infra; allowances express the KEEP whitelist — zero-leak gate and KEEP coexist via exemptions (RUST_FILE_ALLOWANCES precedent) |

Restored-value semantics (fix round, reviewer-confirmed): provider id `opencode` is the upstream
opencode.ai Console/Zen service — its connect display name stays "OpenCode" (Phase 1 TS core
integration.name / ai provider name / cli-rs fixtures all KEEP); renaming it would collide with
the fork's own "myopenbuild Console" provider and misdirect credentials. Storage seed messages
name the upstream official OpenCode Desktop app because `dirs::official()` reads only
`ai.opencode.desktop*` — "Close OpenCode Desktop" must target that process, not the fork.
Seed values live mostly in the fill layer (419/448), rune carries 29. Note: `unpaid.rs` FEATURED
"OpenCode" allowance literal never actually renders (both branches are t!-covered); kept as
fallback parity. URL rulings: site links www.opencode.ai→www.myopenbuild.com (62, bidi isolates
kept) + docs troubleshooting ×3 (fork precedent service-contender); localhost/LAN example URLs
and upstream service URLs KEEP. Inflection rules (da/no/sv/fi/hr/bs) + de hyphen normalization
are re-runnable rules in desktop.ts, not hand edits.

#### T8 rust display literals + coordinated prefix renames — `a56a8ced56` + `51799dc8d4` (+nit `a6b5a287f4`)

| File | Intent | Merge checkpoint |
| --- | --- | --- |
| ~37 .rs files (updater_progress/updater_fallback/surfaces updater, boot window titles, plain_error/wire_error/send_reason, storage IN_USE, settings_window/perf panel/keep_awake/dictation SOURCE/aux_windows/desktop-thin MessageBox, app_control/rune_mcp/genui MCP descriptions, themes name 4-site, service log display names) | Fork-self display strings swept to myopenbuild (P2.17 referent rule); t!/msg fallbacks lockstep with rune/en.json | Upstream display churn: re-classify by referent (upstream provider/integration KEEP vs fork-self SWEEP); fallback↔catalog lockstep re-verify |
| `features/export-logs/src/crash.rs` + `last_exit/{place,os/win,os/unix,fault_log}.rs` | Crash-marker prefix `opencode-rune ` → `myopenbuild ` coordinated (4 writers + 1 reader + frame lines + comments); zero orphan parsers verified | **Protocol rename must stay write/read lockstep**; old persisted last-fault.txt headers degrade gracefully (Option/None) — inherent clean-break transient |
| 19 files log prefixes (bridge/poll/worker/pool/boot/sidecar/deep_links/inbox/fulltext) | `opencode-rune:` → `myopenbuild:` (36 sites); functional identifiers KEEP: telemetry OTLP service.name, perf app key (↔strobe.json), rune-drive wire protocol, idb storage key (rename orphans web storage), diag build_id, deep_links cross-build accept list, redact APP_IDS allowlist (path-segment matching, covers both families) | Upstream log/protocol churn: display prefixes follow fork; functional identifiers never swept |
| `apps/desktop/.../sidecar/cli.rs` | Dead share/opencode* candidates deleted (799→793 lines); staging evidence: no packaging puts fork CLI name under upstream share dirs | Rule 8 headroom restored (7 lines); live exe-stem candidate covers fork layout |
| `apps/desktop/.../launch/boot.rs` (wasm branch) | window_title fallback → brand PRODUCT_NAME/_BETA/_DEV (mirrors win_install::default_name) | Generated brand constants — regenerate via rust.ts, never hand-merge |
| `apps/desktop/assets/windows/app.manifest`, `apps/installer/setup.manifest`, `windows/adapter.rs`, `features/dictation/src/lib.rs` | SxS identity MyOpenBuild.Desktop[.Setup]; mac frame key MyOpenBuildMain (one-time window-frame reset = clean break); dictation SOURCE myopenbuild (P2.6) | Upstream manifest/frame churn: keep fork identity; frame key reset is deliberate, never re-add legacy keys |
| `script/brand/shared.ts` + `shared.test.ts` | Allowances 21→49 (0 no-op, script-verified): 50 new KEEP literals (cookies keychain/icons/sources coexistence reads, engine bundle names — **load-bearing: tar_zst strict_bundle unpack validation + opencode.ai download source**, connect/story provider names, HOST_HTML whole-body 1951 B exact); go_refusal no-ops deleted; unpaid fallback-never-renders note | Allowances converge with sweeps; HOST_HTML entry must byte-match source (test reads real file); engine bundle names KEEP until Phase 3 feed decision |
| `crates/opencode-plugin-spec/{ts,schema,docs}.rs` + 3 generated artifacts | Codegen titles swept; contract.json/opencode.d.ts/plugin.schema.json/docs/api.md regenerated (--check 70 files match 1.22) | Generated — regenerate via cargo run -p opencode-plugin-spec, never hand-edit |

Transient (designed, closes T9): updater 20 swept Rust fallbacks vs plugins/updater/locales
catalog (13 OpenCode values) — msg() resolves catalog first, UI shows upstream text until T9
sweeps plugin locales; keys/placeholders intact both sides.

Phase 2 residuals added: `.github/workflows/release.yml` L1143 `--version` gate still expects
`opencode-rune` (upstream inert tree, never touched; would fail if ever activated — fork uses
build-installers.yml); ~~wasm pre-existing E0599 `web_sys::Window::location` @
connect_screen/mod.rs:501 (predates T8, web.ps1 -Check exit 101 — Phase 4 web build item)~~
**corrected T10 review**: feature-unification artifact of standalone desktop-lib wasm check
(Location feature only enabled by apps/web); official `web.ps1 -Check` gate green — not a
code defect, no Phase 4 fix needed; ~~stale doc comments (wire_error.rs "OpenCode's",
links/parse/motion_log/deep_links/dialog `opencode-rune://` scheme refs, perf/README L127
example) → T9 comment sync~~ **done T9 `b4a6f75515`**.

#### T9 plugin surfaces/locales + psbc + web entry + metadata — `b4a6f75515` + `f68ea3ddd0`

| File | Intent | Merge checkpoint |
| --- | --- | --- |
| `plugins/{browser,file,review,terminal,ssh,updater,wsl,usage,context}/*.{js,toml}` | Fork-self display strings swept (22 leaks → 0); functional ids KEEP (install-opencode/opencodeChecks/linksInOpenCode/basicAuth user/plugin.toml id-name); context parity comments kept; usage "OpenCode Go" naturally excluded | Upstream plugin churn: re-classify by referent; functional identifiers permanent KEEP |
| 8 plugins `locales/{,fill/}*.json` (544 files, 2471 values) | All fork-referent values swept (scope widened from named 4 — reviewer verified 0 upstream mis-sweep); keys/placeholders/format byte-identical; fi/hr inflections correct; updater catalog↔Rust fallback lockstep closed (80/80) | Re-run desktop.ts after upstream locale merges; never re-sync from upstream |
| `plugins/updater/whatsnew.js` | CHANGELOG_URL = https://myopenbuild.com/changelog.json (↔ brand CHANGELOG_URL exact) | **Site asset dependency Phase 4/5**: changelog.json must be published |
| `apps/desktop/assets/web-plugin-records-en.json` + `psbc_web/mod.rs` | Prebaked cache emptied {"version":4,"plugins":{}} (dormant.rs VERSION=4, empty map legal, seed_prebaked early-return); plugins self-record on first wake (fixture-verified 17 dormant) | Upstream prebake format churn: keep version gate; fork ships empty until a deliberate re-bake |
| `crates/opencode-plugin-spec/contract.json` + regenerated artifacts | 5 title sweeps + 3 OpenCode Go KEEP; opencode.d.ts/api.md/generated .rs regenerated (--check 70 files match 1.22); **writing-a-plugin.md is HAND-WRITTEN** (not in codegen render list) — L216 data-dir fixed to fork slug directly | Generated artifacts: regenerate via cargo run -p opencode-plugin-spec, never hand-edit; writing-a-plugin.md edits are normal source edits |
| `apps/web/{index.html,pwa/manifest.webmanifest,Cargo.toml}` | title/apple-mobile-web-app-title/name/short_name/description → myopenbuild; manifest id/start_url/scope + boot.js storage keys + sw.js header KEEP | Upstream web entry churn: keep fork display, functional fields upstream |
| 54 Cargo.toml descriptions (62 inventoried: 54 SWEEP + 8 KEEP tokens) | description-only sweeps; package names zero-change; LF kept; KEEP: engine bundle proper name, opencode-i18n official-catalog semantics, lowercase functional tokens (OPENCODE_DRIVE etc.) | Upstream description churn: re-classify; names never swept |
| packages/desktop docs/README/AGENTS/ARCHITECTURE/SECURITY/THIRD_PARTY/skills/crate READMEs/scripts templates | User-visible display swept; download URL domains → myopenbuild.com (**feed path segments/artifact names kept = Phase 3 contract**); dev .app name fact-fixed to "myopenbuild Dev.app" (dev.sh L10); historical parity/upstream-contribution/official-coexistence refs kept (25 uppercase KEEP classified); trying-opencode-rune.md filename stable | Phase 3 aligns feed URLs in docs; T10/T11 sweep wordmark/badge SVG URLs+alt |
| T8 comment-sync follow-ups (wire_error/links/parse/motion_log/deep_links/dialog/deep_link/perf README) | Doc comments match swept constants + fork scheme/dirs; cross-build accept-list comments stay accurate; .rs changes comment-only (72 lines, zero literals) | Comments follow behavior |

Phase 2 residuals added: trying update-check URL docs↔brand UPDATE_BASE_URL factual gap
(Phase 3 alignment); wsl locale lowercase "opencode is not installed" vs runtime.js probing
myopenbuild binary (functional KEEP scope, future display-layer candidate). Site asset
dependencies (Phase 4/5): myopenbuild.com/changelog.json + README/trying download feed URLs.

#### T10 wordmark/splash fork grid + egg removal (my.2) — `5420cee4e5` + `4b333be224`

| File | Intent | Merge checkpoint |
| --- | --- | --- |
| `apps/desktop/src/surfaces/wordmark.rs` (new) + `surfaces/egg.rs` deleted | Static all-platform wordmark: controller-designed 330×42 grid, 48 RECTS (11 glyphs × pitch 30, stroke 6, x-height y6–36, ascender y0, descender y42, weak counters), 0.16 alpha; signature/bh/pitch/k/letter_colors generalize the former wasm web::view; no cfg forks | Grid data is fork-owned design — upstream wordmark churn never adopted; historical parity refs (view.tsx/#3720) kept as comments |
| `shell/view/splash.rs` | WORDMARK_VIEW_W 330, 11 WORDMARK_PATHS (even-odd fill == stem union, pixel-verified), pitch 110, capacity 19; state machine/timing untouched | Upstream splash churn: keep fork grid + timing parity |
| `shell/view/{draft,composer}.rs` | egg_live/composer_stamp/cfg forks collapsed to the former wasm branch shape (baseline egg no-op semantics proven equivalent); #3720 25.375% positioning + Frame-1 zero-jump fallback kept | Upstream draft/composer churn: re-verify no-op equivalence before adopting |
| features/egg crate (26 files) + kernel/exports/switcher/compositor/adapter/cert/skip_flags/order/focus/prefs/lib.rs/web.rs wiring | Egg feature removed per my.2; office compositor integration kept; Sounds.interface pref kept (live consumers) | **Egg never re-added**; upstream egg churn not adopted |
| `adapter/cert.rs` bit 10 + `tick-cadence/skip_flags.rs` bit 12 | Retired-bit holes with comments, NO renumbering; both FAST_EXIT_REQUIRED_SKIP_MASKs exclude (1<<12) — required or fast-exit certification permanently Uncertified (fast_exit.rs L290 mask equality) | **Bit positions are a protocol**: upstream new caps/skips must not reuse holes without deliberate decision; mask exclusion stays |
| 64 rune locale JSONs (3 keys each) + PGO order files + arch-check allowlist + cursor-allow + showcase-egg.png | rune.egg.* 192 keys deleted (values byte-identical otherwise); PGO 43 symbol lines mechanically dropped (regenerated at release training); arch-check disk-validated allowlist must track crate removal | Upstream locale merges: never re-add rune.egg.*; PGO/order/allowlist follow crate set |

wasm note (T8 residual corrected): standalone `cargo check -p opencode-desktop --lib
--target wasm32` shows pre-existing E0599 (web_sys Location feature only enabled by
apps/web — feature-unification artifact, NOT a code defect). Official gate
`web.ps1 -Check` builds opencode-web with unified features → green. Use the official gate.

#### T11 icon faces from the fork master — `c60d36ce9c`

| File | Intent | Merge checkpoint |
| --- | --- | --- |
| `packages/desktop/icons/{app-icon.png,README.md}` | Fork master restored byte-exact from origin/main (blob 1ad1b848…, 1024×1024 RGBA); README marks Tauri flow retired (current flow = script/brand/icons.ts); Tauri channel trees NOT restored | Master is fork-owned — upstream icon churn never adopted; restore via `git checkout origin/main -- <path>` (byte-exact), never pwsh `>` redirection |
| `script/brand/icons.ts` + `icons.test.ts` (12 new) | --channel truly selects (prod→icon-prod, dev→icon-dev, beta→assets/icon/+root ico/icns); channel-independent faces (base/stray/PWA) always; tauri isolated temp project (ico/icns/32/64/128/128@2x) + sharp (art-512/icon.png/icon-1024/linux/PWA); --logo absolutized (fixes temp-cwd relative-path bug); web faces (Phase 1 favicon/social-share) logic verbatim but **--web opt-in** (protects packages/ui faces from desktop master; zero default callers verified) | Upstream icons.ts churn: keep channel mapping + --web gate; re-run both channels after master changes (idempotent) |
| `apps/desktop/assets/{icon-prod,icon-dev,icon}/`, root ico/icns, stray-icon.icns, `apps/web/pwa/icons/*` | All Rune faces regenerated from single master (origin/main dev/beta/prod common files blob-identical → one master for all channels; dev extra icon-1024); ico 6 entries 16–256 32bpp; icns ic07–ic14+legacy; linux 8 sizes; maskable opaque master-sampled bg #131315 + 80% safe area (PWA spec; baseline was full-bleed pink); icon.png=512 per baseline layout parity (1024 lives in icon-1024.png) | Consumption paths pinned: 4 build.rs + tray.rs + boot.rs + package.ps1 L245/pgo.ps1 L123 art-512 + package-linux.sh + bundle.sh/build-app.sh + badges.rs stray + manifest/index.html; rerun-if-changed via rune_update resources.rs |
| Square*Logo/StoreLogo skipped; `assets/icon/build.py` deleted | Tauri MSIX assets zero Rune consumers (grep-verified, negative test pins it); build.py zero refs, all three functions superseded by icons.ts; **Apple-grid inset/shadow rule retired with it** (macOS look = Phase 4) | Never re-add MSIX faces without a consumer; Phase 4 mac decides inset/shadow |

Phase 4 residuals added: icon-prod/icon.icon/ Liquid Glass bundle skipped (icon.json L4/L7
two "OpenCode" display names kept — check.ts does not scan assets JSON); Apple-grid
inset/shadow macOS appearance decision; bundle.sh/build-app.sh actool icon.icon path.

#### T12 installer directory selection (my.3) — `384a3f9ff2`

| File | Intent | Merge checkpoint |
| --- | --- | --- |
| `apps/installer/src/pages.rs` (490 lines) | Stage::Directory (Welcome→Directory→Running/Installing); BROWSE=103/INSTALL_DIR=104; owned Wizard.location; hand-rolled IFileOpenDialog/IShellItem vtables (windows-sys 0.61.2 lacks them) mirroring rune-host win_com/shell.rs — 29 slots, compile-time size/offset asserts, SDK-layout verified; Com RAII Drop Release before CoUninitialize; RPC_E_CHANGED_MODE tolerated; CoTaskMemFree paired; SAFETY per unsafe; resolve reuse (no new validation API); TDE_CONTENT/TDE_FOOTER + TDM_SET_ELEMENT_TEXT=1132 (symbol refs, no hardcoded values) | Upstream installer churn: keep fork Directory page; **vtable asserts must track SDK layout** (re-verify against shobjidl.h on windows-sys bumps); error keeps old path, cancel stays |
| `apps/installer/src/install.rs` | Single hunk in !args.silent branch: pages::run(location.clone()) — **silent path (--silent/--dir//D=/--updated/--stage) byte-identical, permanent invariant** | Any upstream install.rs merge: silent flow must stay untouched; pages only reachable non-silent |
| `apps/installer/Cargo.toml` + `main.rs` | windows-sys features Win32_System_Com/Win32_UI_Shell (compile-time only, Cargo.lock unchanged); doc directory-page step (--dir/--silent semantics unchanged) | Features follow vtable needs |

Environment fact (T13+ installer runs): user has a pre-existing fork dev2 install at
D:\Application\myopenbuild\dev2 owning the myopenbuild:// scheme baseline
(`"D:\Application\myopenbuild\dev2\myopenbuild.exe" "%1"`). Fork installer runs overwrite the
scheme; **always snapshot before and restore this baseline after uninstall cleanup**; never
touch dev2 itself. dev2's resident CLI service (Roaming\myopenbuild\cli, `serve --service`)
must never be killed by test cleanup. Upstream OpenCode self-updated 2.4.6 Electron → 2.6.7
Rune-based during T13 (2026-12-22 18:14): exe renamed OpenCode.exe → opencode-desktop.exe,
uninstall key migrated NSIS GUID d074f30d-… → ai.opencode.desktop, AUMID gained
CustomActivator {881e1e79-…}. Coexistence rule: fork installer runs must never touch upstream
keys (opencode://, ai.opencode.desktop); upstream's own changes between snapshots are
expected — attribute diffs by write-surface disjointness, not byte-identity against a stale
snapshot.

#### T13 exit gate + binary allowances + plan/registry closure — `2794af984d`

| File | Intent | Merge checkpoint |
| --- | --- | --- |
| `script/brand/shared.ts` + `shared.test.ts` | RUST_BINARY_ALLOWANCES 23 literal-anchored patterns re-derived from shipped bytes (dll 27 uncovered leaks → 0; exe 0): engine bundle pool runs ×5, OpenCode Beta coexistence exe, Go plan-name pool, Browser Proxy realm+source path, Console+locale successor, Free+provider, X-OpenCode-Mcp-App functional header, official storage-seed en values ×7, pinned-rev rune-theme-opencode embedded theme JSON, upstream design-language plugin comments ×4; empty-table assertion → lockstep + positive/negative precision tests (11 near-miss negatives) | **Re-derive from real bytes on any binary churn — never widen an entry to paper over a leak**; every entry covers the whole leak span (±160 window, no wildcards); referent rule: upstream/coexistence/engine/protocol/comment strings are never fork-self display |

Exit gates (implementer + reviewer double independent rerun, all exit 0): guardrails 14/14;
web.ps1 -Check (wasm + clock, 1947 files); root bun run check 35/35 (warning set identical,
all pre-existing packages/ui); script/brand 117 pass/409 expects; cargo build zero new
warnings (11 pre-existing line-identical); source brand check 3123 files; rust.ts --check
30 constants. T12 package reused (desktop code unchanged since `384a3f9ff2`; zip == stage ==
tar.zst payload hash-identical, reviewer bsdtar-verified).

Installer live runs: silent round (implementer) /S install+uninstall exit 0, four byte-level
registry comparisons True, default root `%LOCALAPPDATA%\Programs\cn.myopenbuild.desktop.dev`
(**Programs segment** — rune-update mod.rs:266; task text had omitted it). UI round
(controller, UIA via System.Windows.Automation — ComputerUse driver unavailable): 12
screenshots D:\tmp\p2-t13-ui-01..12; Welcome→Directory→Browse custom root→invalid-path double
guard (Documents "Unsafe install folder" + @opencodedesktop shared-Electron guard; error
shown, old path kept, no navigation)→cancel stays→Install→Done→Finish (Launch unchecked to
protect dev2's shared data dir); installed exe isolated launch verified (scratch
RUNE_DIRS_ROOT + ISOLATED_SERVER, alive at 25s, RuneWindow 'myopenbuild Dev', notifications
cn.myopenbuild.desktop.dev Installed, killed after). Uninstall cleanup: --uninstall --quiet
exit 0, root removed, dev2 scheme byte-restored (MATCH=True); opencode/uninstall/aumid tree
diffs fully attributed to the upstream 2.4.6→2.6.7 self-update (write surfaces disjoint);
HKLM zero fork keys; delayed-sweep helpers rune-uninstall-8288/1184.* manually cleaned.

Phase 2 residuals added (T13):
- **Uninstall shadowing → Phase 3 updater-boundary ruling**: lib.rs L532
  `updater::apply::run_if_asked` runs before L571 fork `install::run_if_asked`; upstream
  rune-update win-install (features/updater Cargo.toml windows features
  ["authenticode","win-install"]) intercepts --uninstall accepting only --root/--quiet/--purge
  and always exits — fork install.rs's documented --delete-data/--plan/--log rich CLI,
  myopenbuild-uninstall-<pid> helper naming and multi-channel data-retention guard are
  unreachable (exit 2 on those flags). Registered QuietUninstallString (--uninstall --quiet)
  works end-to-end (verified exit 0 + clean removal) — Windows uninstall contract intact,
  not a break. **Phase 3 ruling (T7): Option A** — accept the pinned upstream semantics with
  zero code change; fork install.rs's rich uninstall CLI stays unreachable dead code
  (upstream-owned residual, registered in the Phase 3 residuals list). No dispatch reorder.
- Delayed-sweep uninstall helpers (rune-uninstall-<pid>.*, upstream uninstall.rs:343
  next-uninstall sweep design) — upstream semantics, registered; test runs clean them manually.
- Out-of-band commit `d51a19e66a` (user parallel session, during T13 review window):
  build-installers.yml compiles the bundled CLI from source (full checkout + setup-bun
  composite action + packages/cli headless --skip-web-ui + OPENCODE_RUNE_CLI_BIN staging +
  cygpath fix) — closes the fetch-cli registry-404 transient for CI; kept and registered,
  inert on Codeup, exit gates unaffected.

## Functional whitelist (KEEP — never sweep)

Deliberately not rebranded; renaming would break behavior or upstream merges:

- **Protocol identity**: `acp/agent.ts` `agent({ name: "opencode" })` (ACP agent name) + Rust
  `agentInfo` `"OpenCode"` (acp service L91/L38) — the TS↔Rust case divergence is
  **upstream-owned**; basic-auth username `"opencode"` (standalone/server-connection,
  wsl/service.js L19); Effect service keys `"@opencode/cli/…"`; Code Mode `opencode:///api`.
- **Env/defines**: `OPENCODE_*` environment variables and build defines (`OPENCODE_CLI_NAME`,
  `OPENCODE_RS_*`, channel/version/dev flags, bin path); `MYBUILD_GATEWAY_URL` is fork-added.
- **Internal package names**: `@opencode/*` workspace names (except the published CLI package
  `myopenbuild` + `myopenbuild-cli-*` subpackages); `opencode-native` binary name (cli-rs);
  `opencode-worker`; `opencode-login` AuthMethodID; `Skill.ID "opencode"`.
- **Config/data paths**: `opencode.json(c)`; `INSTALL_DIR ~/.opencode/bin`; `~/.opencode`
  functional data dir; wsl/ssh state paths (`opencode/service*.json`), `__oc_` prefixes,
  `OPENCODE_SSH_*`/`OPENCODE_REMOTE_TARGET` sentinels; retained-image `opencode-`
  pattern/target (internal artifact name); `opencode-image.tar` Docker output name.
- **Upstream service identity**: `opencode.ai` URLs (console/go accounts, brew formula
  URL/names — `brew upgrade opencode` detection stays functional); winget `Anomaly.OpenCode`;
  `CLIENT_METADATA_URL` opencode.ai/oauth/opencode/client.json + `clientInfo.name`;
  skill-docs upstream URLs/command refs.
- **Protocol headers/wire values**: `X-OpenCode-*` headers (Capabilities, Directory);
  `"OpenCode Browser Proxy"` realm (owned by out-of-scope plugin-browser);
  `"OpenCode Web Search"` + HTTP 402 message; billing invoke origin, `agent_name_hint`,
  push crypto context, `OpenCode-User/1.0` UA (binary allowances below).
- **Kept integration display names**: integration catalog `OpenCode`/`OpenCode Console`/
  `OpenCode Go`/`Go Plus`/`Go Teams` (+ Zen/Free), ids `opencode`/`opencode-go`;
  E.16/E.17a fixtures; `usage.tsx` goName full literals (hoist); P.3 mermaid corpus.
- **Rust spec command word**: USAGE `opencode` in cli-rs specs/fixtures (pinned by the
  generation define) + `service_config` usage/docs strings.
- **Cosmetic kept**: `"OC | "` session title prefix (title.rs — brand mix, registered).
- **Desktop plugin internal identifiers (permanent)**: `install-opencode` action,
  `opencodeChecks`, i18n key names.
- **Upstream inert trees**: `.github/*` workflows + `.github/release/*` (never run on Codeup;
  kept untouched for conflict-free merges — packaging residuals below), `services/site`
  (not built by this fork), `packages/lab` fixtures, README install docs/badges,
  package.json `vcs`/`repository` attribution.

## Functional brand tokens (kept, registered)

Single source: `script/brand/shared.ts`.

- `LEAK_PATTERN = /\b(?<!Anomaly\.)OpenCode\b(?!\s+(?:Go|Zen|Console|Free|Browser Proxy)\b)/`
  — a bare display-token `OpenCode` outside the kept names is a brand leak. Case-sensitive:
  lowercase `opencode` command words/URLs/env pass through (surgical files handle their own).
- `FUNCTIONAL_LITERALS` — **7** source-level exemptions: `Anomaly.OpenCode`,
  `OpenCode Browser Proxy`, `X-OpenCode-Capabilities`, `X-OpenCode-Directory`,
  `OpenCode.make`, `OpenCode.create`, `@opencode/sdk/OpenCode`.
- `BINARY_ALLOWANCES` — **26 anchored patterns** (verified by import at Task 10; the old
  registry's 22 and the plan's interim 23 are historical counts). Each entry must cover the
  **whole leak span** (`binaryBrandLeaks` checks coverage, not proximity); anything else
  matching LEAK_PATTERN fails the audit. Breakdown:
  - **12 functional** (#1–12): the two protocol headers, the two Effect module tags, billing
    invoke origin, chatgpt `agent_name_hint`, push crypto context, webfetch UA, and the
    client-SDK `OpenCode` export family (export-name table, export alias, identifier key,
    JSC destructure error template).
  - **10 upstream opencode.ai Console/Web Search provider forms** (#13–22): minified
    label/name/assignment/entry forms + provider error messages incl. the HTTP 402 message.
  - **4 string-constant-pool forms** (#23–26): `OpenCode account` non-printable-delimited
    (#23, musl, added in the Task 1 re-derivation), `OpenCode Web Search` pool (#24),
    `OpenCode account` printable-length-byte variant (#25, musl), and the windows-x64
    provider-display-name pool entry adjacent to the `opencode` id (#26).
  - History: Task 1's port re-derived **23** (incl. #23); Task 6 added **3**
    (`X-OpenCode-Directory`, the 402 message, #26 pool adjacency) → 26. Pool ordering is
    platform-specific: if a leak re-surfaces on another platform, **re-derive the allowance
    from that binary's bytes — never widen an entry to paper over it**. Discipline: every
    allowance ships with positive + negative tests (fail-closed; extended words like
    "OpenCode accounts" still fail).
- **Desktop/Rust allowance tables (Phase 2, same source)**: `RUST_FILE_ALLOWANCES` **49**
  (file×exact-literal source exemptions: coexistence reads, engine bundle names — load-bearing
  for tar_zst strict_bundle validation + opencode.ai download source, connect/story provider
  names, HOST_HTML whole-body exact); `LOCALE_KEY_ALLOWANCES` **4** (file×key×literal
  phrase-span: provider display name / storage seed "OpenCode Desktop" / de compound / bare
  retry target); `RUST_BINARY_ALLOWANCES` **23** (T13, re-derived from shipped exe/dll bytes —
  literal anchors, whole-span coverage, upstream/coexistence/engine/protocol/comment referents
  only; see the T13 surgical subsection for the full classification). All three tables ship
  with lockstep + positive/negative tests; re-derive from real bytes on churn, never widen.
- Audit targets: `packages/cli/dist/**/*.js` + `packages/cli/dist/*/bin/*` (the CLI compiles
  straight to binaries; at Phase 1 exit: 1 file scanned, zero leaks, `--require-targets`
  guards the empty-run hole). Lexer known misses (documented in shared.ts, fuzz-corpus-tested):
  regexes after `)`, unbalanced-brace regex in interpolation, kept-name lookahead is literal-local.

## Known residuals & deliberate deferrals (cumulative, Tasks 1–10)

Authoritative source: the plan's 执行记录 (`docs/superpowers/plans/2026-12-20-rune-upgrade-phase1.md`).

**Provider (Task 2)**
- Empty-string `apiKey` bypasses the `=== undefined` discovery gate (keyless probe collects a
  401; inherited fork behavior, harmless). Blanket `tools: true` model-capability assumption
  for gateway models — revisit if the gateway reports per-model capabilities. Future coverage
  (not this phase): default-origin `make()` path, `/connect` connection-credential path.

**Ordering (Task 3) — upstream-owned**
- TS↔Rust model-picker parity divergence: TS `sortModelOptions` pins 3 provider+name sort;
  Rust `model.rs` 11 `POPULAR_PROVIDERS` has no name tiebreak (google/openai order differs).
  myopenbuild is head on both sides; not a fork regression. `model.rs:73` doc comment still
  references the dead app catalog `order.ts` — also upstream-owned.

**Publish identity (Task 5) — faithful packaging residuals, tracked**
- `nix/opencode.nix` installs `dist/cli-*/bin/opencode` — mismatched after the rename (old
  fork never touched it; future packaging task).
- `patches/install-korean-ime-fix.sh` stale upstream (references nonexistent `packages/opencode`).
- `.github` Codeup-inert packaging wrappers: `workflows/check-test.yml` turbo filter
  `@opencode/cli^...`, `release/publish-npm.sh` expected-name gate, `opencode2-node` archive
  name, `package/bin/opencode` unpack — **if this fork ever returns to GitHub CI, these must
  follow the rename**.
- `pack.ts` `opencodeSourceBinary` dead condition (both legs of `command === binary`;
  postinstall generalized fallback keeps compat) — inherited dead code, optional cleanup.
- ~~`fetch-cli.mjs` destName `myopenbuild-cli` ↔ Rust `GUI_EXE_NAMES` `opencode-cli` coupling~~
  **closed T3 `749f35962d`** (sidecar resolution/staging/spawn names aligned; `GUI_EXE_NAMES`
  itself rebrands in T4).

**Updater/mounts (Task 6)**
- 7 lowercase retry command words re-derived (old fork missed them) — done; on upstream
  edits, re-derive rather than expect the transform to catch lowercase words.

**Install chain (Task 7)**
- Removals: `is_v1` branch (actively broken against the fork's unscoped naming, not inert),
  `@opencode-ai` 404 fallback, `package_scope` mechanism, `install_legacy_shim` (opencode2).
- retained-image `opencode-` pattern/target kept (internal artifact name; avoids orphaning
  transition-period links) — load-bearing, registered.
- WSL `DISCOVER_SCRIPT` renamed candidates **no longer discover upstream opencode installs**
  (`/usr/bin` etc. become parity dead candidates) — the fork remote chain manages myopenbuild only.
- `bootstrap.js` `TARBALL_RE` branded (fork tarball trust allowlist; semantics verified:
  canonical fork URLs match, upstream/spoof/traversal rejected → fallback).
- **Site asset dependencies (Phase 4/5)**: `myopenbuild.com/install`,
  `/update/api/latest/cli/npm`, `/docs`, `/docs/troubleshooting#illegal-instruction-at-startup`,
  `/web-app-manifest-512x512.png` (OAuth logo, Task 4) — the site must serve these.
- install↔uninstall shell-config marker mismatch — **fixed in Task 8** (dual marker + tests).

**Display sweep (Task 8)**
- Grammar artifact **"an myopenbuild"** (`pending.ts` L42 surgical; `port-owner.ts`
  transform-covered): the transform has no article handling — faithful mechanical-rename
  consequence of the byte-identical old-fork mechanism, not a new defect. Fixing requires
  article-aware transform = scope expansion; optional future enhancement, registered.
- acp terminal-auth command word + `postinstall.mjs` display strings + `skill.test.ts`
  old-fork breakage — all fixed in Task 8 (old fork had missed them).
- **5 pre-existing Windows-environmental cargo failures** (verified red on pristine
  v2.6.5-equivalent baseline, Linux CI green): `complete::frecency` path separator,
  `media::kept_prompts` `file://` URI, `plugin_pipe::fails_alone` log rendering,
  `settings::settings_writes` + `system_commands::toggles` Bun `\\?\` long-path resolution.
  Plus `prompt::history` concurrent-EOF flake and `actions::export` flake (isolated reruns green).
- 0-test binaries `delegate/service/lifecycle/interop/discover/scratch`: pre-existing
  `#![cfg(unix)]` platform gates — integration assertions verified on Linux CI only.

**Fixture regen (Task 9)**
- **Moving-master staleness — declined, upstream-owned** (adopt via future upstream merges,
  never hand-edit): 73 `.app.json` recordings carry `GET /api/experimental/flag` (#66469
  post-dates the #63477 recordings); E.10a flag line; E.11a selection (#71012/#67779);
  E.12 tab order (#67281); P.1 mask; `compat.js` churn.
- **P.2 CJK WSL-environmental**: width 16→8 in WSL (locale experiment failed) — not adopted;
  committed fixtures kept. Task 10's WSL rerun reproduced the same width delta (oracle exits
  0 but writes drifted content); the **Windows standalone P.2 oracle (501 layouts) reproduces
  the committed bytes**, proving the fixture correct and the WSL delta purely environmental.
- **E.14 transient mechanism — resolved by regen, no deviation**: Task 8's sidebar_footer
  Getting-started card-text sweep → frame mismatch → `settle()` burns the 10s deadline →
  MCP-auth toast 5s TTL (`ui/src/toast.rs:11`) expires mid-frame → overlay vanishes =
  content + 189 color-only cells drift. Decisive baseline experiment: pristine v2.6.5
  `app::scenarios` **95/95 green** + single-string revert-proof 95/95 green. Structural
  drift / flag-gate / new-designs hypotheses all rejected.
- **WSL regen environment recipe**: bun via npm (no sudo), 34 WASM grammar caches
  (`PARITY_GRAMMAR_CACHE=/mnt/c/Users/Administrator/.local/share/opentui/tree-sitter`),
  `TZ=UTC`, rustup toolchain on PATH (api.ts needs rustfmt); **no cc → plugin-schema.ts
  verified Windows-side** (143 definitions, v2.json byte-identical).
- **Composite drift gate precedent**: literal `bun run check:drift` in WSL stops at the first
  env-blocked generator; run the remaining generators/oracles individually (drift.ts
  selection, `cliNameDefine` on every spawn) and require an empty git diff except the
  registered declined deltas (compat.js churn, P.2 when environmental).
- **Selective adoption ruling**: only the branding-only subset (~26 files) of a regen is
  copied back, per-file verified + SHA-256 byte-identical; fixtures are never hand-edited.
- E.11a/palette-session-id (ctrl+p won't open) + P.8/select-search: WSL input-timing
  isolation — committed fixtures kept.
- **Live-parity wrapper define uniformity** (optional future improvement, not fixed):
  `D.1/bin/opencode:4`, `acp/opencode-ts:5`, `acp/run.ts:72` spawn without the generation
  define; outputs verified name-insensitive, no failures.
- `github/rune-upgrade` behind 1 (`d84b6b41d2`, pre-amend Task 5): a future force-push to
  align it **requires user confirmation**.
- `fileURLToPath` infra fix (39 files): upstream-owned Linux-centric infra; Windows
  environment adaptation, registry-tracked.

**Brand infra (Task 1)**
- `Brand.updateBaseURL` comment still says "Desktop electron-updater feed root" (Electron is
  dead) — faithful port; **Phase 2 updates it** when the Rune updater lands.
- CLI/TUI dev mode shows upstream brand (`bun run dev` runs from source; transform is
  build-time only). Lowercase command words outside surgical files pass through.

**Task 10 exit verification — surfaced, resolved by controller ruling**
- `packages/cli/test/auth.test.ts` L32/35/40 asserted upstream USAGE strings
  (`opencode auth list/login/logout [flags]`), but Task 5's controller-approved L73 fallback
  rename makes in-process source-run `renderHelp` emit `myopenbuild auth …`. **Latent since
  Task 5** (no gate between Task 5 and Task 10 ran this file: Task 8's cli gate was a 7-file
  targeted subset), surfaced by the Task 10 targeted gate. **Resolved in `cddef46665`**:
  controller ruled option (a) — bun tests run from source without the build define, so the
  fallback is the shipped TS binary's real behavior; the fixture define=opencode ruling
  governs Rust-spec parity recordings only, not TS unit tests. The full-suite sweep found
  one more same-class miss: `test/mini.test.ts` L132 (`Run OpenCode with a message` →
  `Run myopenbuild with a message`, Task 8's swept commands.ts description) — fixed in the
  same commit. Full cli suite after fixes: 497 pass / 18 skip / 1 fail (environmental below).
- `test/mini-config.test.ts` L13 uses Unix-only `mktemp` via Bun.$ — fails at setup on
  Windows (environmental, upstream-owned test infra; the file has no identity assertions).
  Not fixed; Linux CI is the authority.
- cargo-tui targeted gate (`integration model system`) red only on
  `system_commands::toggles` — the registered `\\?\` Windows-environmental failure above
  (117 pass otherwise); Linux CI is the authority for that assertion.

## Merge-surface accounting (pinned at Phase 5 close, T6 closure commit)

`git diff v2.6.5...HEAD --stat`: **1358 files changed** (1279 M + 48 A + 30 D + 1 R),
25717 insertions / 20338 deletions. **151 fork commits, linear — zero upstream merges**:
139 at the Phase 4 close + 12 Phase-5 (plan + T1 CHANGELOG + T2 harness/CHANGELOG mb3 + newline
chore + docs records; T3/T4/T5/T6 are no-code or docs-only). Docs-only commits leave the path
count unchanged.
Phase 5 delta vs the Phase 4 gate HEAD (`8d907864c1..HEAD`, 5 files / +641/−101): the Phase 5
plan (new path), CHANGELOG-my.md (my.1/my.2/mb3 sections), `script/mb/e2e/run-update-e2e.ps1`
(-PrevManifest + payload banner + failure cleanup), the Phase 4 plan closure amend, and
plan/registry docs. No upstream merges; the surface stays a clean replay.
Phase 3 delta vs the Phase 2 pin was **+17 paths / +35 commits** (`script/mb` release/feed/
engine/e2e harness, the Ed25519 trust anchor + engine-source rewrites in `packages/desktop`,
feed-contract/plan/registry docs, CHANGELOG-my.md; included 2 out-of-band CI fixes
`79173bce25`/`1619d4997a` from the parallel session).
By area at the Phase 2 close snapshot (each path counted once):

| Area | Paths | Notes |
| --- | --- | --- |
| Brand infra (additions) | 13 | `packages/brand` 2 + `script/brand` 11 (+2765, all fork-added) |
| Docs/CI (additions) | 7 | design + 2 plans + feed contract + this registry + `build-installers.yml` |
| Root | 3 | `install`, `turbo.json`, `bun.lock` |
| `packages/core` | 46 | provider 4 (incl. package.json), OAuth 3, api-skill mount + regenerated docs, sweep src/test |
| `packages/cli` | 45 | publish identity, mount, updater, install-chain pair/retained/uninstall, sweep, tests (incl. auth/mini USAGE sync) |
| `packages/tui` | 14 | ordering 2 + tests 2, usage hoist, dialog-update/pair, footer, utils + tests |
| `packages/cli-rs` | 105 | Rust surgical 38 (src+tests) + 6 regenerated cli fixtures; parity infra/fixtures/oracles/gen 61 |
| `packages/desktop` | 1076 | **Phase 2**: +11527/−19494 — i18n locales 193, plugins 8×~64–129 (locales 544 files), apps/desktop 125, egg 26 D, icons/assets, installer, brand crate; Cargo output names KEEP |
| server/plugin/plugin-browser/client | 6 | sweep only |

`--dirstat` highlights: locale catalogs dominate (rune/official/fill + 8 plugin locale trees
each ~4.7–4.8% — the 64-locale × multi-layer display sweep), then `features/` 4.6% (egg
removal + updater identity), cli-rs parity/gen ~1.1% each, `script/brand` infra. The overage
vs intent-level edits is the display sweep (value-only replacements, keys/order/format
byte-identical) + egg removal + icon regeneration + fixture regen — not added logic.
Pin history: Phase 1 = 238 files / 53 commits at `8253f3f861` (Task 10 close);
Phase 2 = 1315 files / 93 commits at `8bd6fb6509` (T13 close); Phase 3 = 1332 files /
129 commits at the T10 closure commit (gate HEAD `bacb9a5a69` = 128, +1 docs closure);
Phase 4 = 1357 files / 139 commits at the T7 closure commit (gate HEAD `8d907864c1` = 138,
+1 docs closure); Phase 5 = 1358 files / 151 commits at the T6 closure commit (gate HEAD
`21cc5127d7` = 150, +1 docs closure).

## Upstream tracking policy

- `upstream` remote = `https://github.com/anomalyco/opencode.git` (fetch; push disabled).
  `origin` = Codeup (`myopenbuild-client`, never pushed by the controller); `github` = the
  fork's GitHub mirror (`gonews/myopenbuild`, in sync at the Phase 4 close — the user's
  parallel session pushes; the controller never pushes, force-push needs user confirmation).
- **Merge release tags only** (`v2.6.6`, …), never upstream `main` (until the D6 history join
  is done, and never for content afterwards). `git rerere` enabled.
- After every merge: re-run `bun script/brand/check.ts` (fresh build + `--require-targets`),
  `bun run check`, and the targeted test set; **re-derive the sweep** via brand check + source
  grep — do not blind-copy old surgical hunks. Surgical files: assertion lines + lowercase
  command words only; transform-covered source stays upstream.
- **Fixtures regenerate, never hand-merge** (`bun run generate` + `bun run fixtures` with the
  generation define; selective-adoption precedent for moving-master deltas).
- Advance the baseline reference at the top of this file and reconcile every table.
- Known residuals above are the tracking list; upstream-owned items (model-picker divergence,
  moving-master recordings, Linux-centric infra) resolve via merges, not fork patches.
- **Desktop (Rune) merge guidance (Phase 2 exit)**: migration machinery is deleted (clean
  break) — upstream churn in that area is never re-adopted; `opencode-i18n` official/intl
  layers are fork-swept, **re-sync from upstream forbidden** (sync.ts header) — re-run
  `bun script/brand/desktop.ts --write` after merges instead; generated artifacts
  (crates/brand/lib.rs via rust.ts, plugin-spec contract/artifacts via cargo, icon faces via
  icons.ts, wordmark grid is fork-owned design) **regenerate, never hand-merge**; egg never
  re-added; cert bit 10 / skip bit 12 holes are protocol positions — upstream new caps/skips
  must not reuse them without deliberate decision, FAST_EXIT mask exclusion stays; installer
  COM vtable compile-time asserts must be re-verified against shobjidl.h on windows-sys
  bumps; silent install path is a permanent byte-identical invariant; binary allowances
  re-derive from real shipped bytes (never widen); engine bundle names / feed path segments /
  artifact names stay KEEP until the Phase 3 feed decision.

## Phase 2 dispositions (completed — Rune desktop identity/brand, design §3)

All items closed T1–T13; exit gate green (see the T13 surgical subsection and the plan's
执行记录/Phase 3 交接简报). Trust pins/feed rewrite/is_unified_service deliberately remain
Phase 3 (design §4 boundary).

- ~~`script/brand/rust.ts` generator → `packages/desktop/crates/brand/src/lib.rs`; brand check
  scope extends to the Rust workspace (source + build artifacts)~~ **done T1 `598933cf21`+`88573c1468`**
  (source scan live, red baseline 370; `RUST_BINARY_ALLOWANCES` re-derived for Rune functional
  strings at exit T13 — **done `2794af984d`**, 23 anchored patterns, dll 27→0/exe 0).
- ~~Windows install identity: `crates/win-install/src/product.rs` (exe/dll names, PUBLISHER,
  HOMEPAGE, `myopenbuild://` scheme, appId `cn.myopenbuild.desktop*`, display names)~~ **done T2
  `cb0acd1ca8`+`4550c112fc`** (clean break: migration machinery removed, coexistence guards kept);
  staged binary rename `opencode-desktop.exe/dll` → `myopenbuild-desktop.*` **done T5
  `4f88fca6c7`+`829ba5fa48`** (release-thin smoke passed, banner four-site lockstep closed).
- ~~Updater identity: `features/updater/src/config.rs` (feed URL, TEAM_BUNDLE_ID,
  `GUI_EXE_NAMES`, trust policy)~~ **identity done T4 `1045d44720`** (service URL/bundle ids/
  GUI_EXE_NAMES four items/helper prefix/linux names/X- headers/POLICY_KEY/display names/thin
  prefixes); **trust pins (MAC_SIGNING_TEAM/EXPECTED_PUBLISHER/ACCEPTED_PUBLISHERS/TrustPolicy)
  + is_unified_service/feed rewrite stay Phase 3**. CLI coupling closed T3.
- ~~Desktop ordering: `opencode-pickers` crate / `features/connect` `POPULAR` (②'s desktop port).~~
  **done T6 `b59ad4f19e`** (both POPULAR arrays prepend myopenbuild, 11 items lockstep;
  upstream ids/order kept; tagline/Go-hiding/FEATURED untouched).
- ~~Icons: `icons.ts` Rune exe-resource/web-asset surfaces from the same master
  (`packages/desktop/icons/app-icon.png`, kept on `main`).~~ **done T11 `c60d36ce9c`**
  (master byte-exact restored; single-master recipe blob-proven; all Rune faces regenerated;
  icon.icon Liquid Glass = Phase 4 residual).
- ~~**Installer directory selection** (my.3 alignment, net-new Rust development):
  `apps/installer/src/pages.rs` directory page + win-install support; default stays user-level.~~
  **done T12 `384a3f9ff2`** (Stage::Directory + hand-rolled COM vtable picker, resolve reuse,
  silent path byte-identical; my.3 closed).
- ~~Data dirs: appId-keyed (`dirs.rs`/`install.rs`); `~/.opencode` functional dir unchanged.~~
  **done T2 `62925b665f`+`7810050725`** (slug `myopenbuild` family; plugin sibling scan + glitch
  scratch keyed; forbidden/redact lists keep upstream protection + fork family).
- ~~Display sweep: `opencode-i18n` (64 locales)~~ **done T7 `98341e1989`+`5c9c136870`**
  (locales group zero; upstream-identity values restored under LOCALE_KEY_ALLOWANCES; sync.ts
  re-sync forbidden). ~~features crates display strings (T8)~~ **done T8 `a56a8ced56`+`51799dc8d4`**
  (.rs group zero unexempted; crash/log prefixes lockstep; P2.6 manifests/frame key/dictation).
  Remaining: ~~wordmark/splash assets + egg removal per my.2 (T10)~~ **done T10
  `5420cee4e5`+`4b333be224`** (fork 330×42 grid pixel-verified; egg crate + wiring + 192 keys
  removed, cert bit 10/skip bit 12 holes kept); ~~icons (T11)~~ **done T11 `c60d36ce9c`**
  (fork master byte-exact restore; all Rune faces regenerated; icon.icon Liquid Glass = Phase 4).
  ~~web UI (`apps/web` WASM) + plugins JS/locales + metadata (T9)~~ **done T9**.
- ~~Desktop plugin display boundary: `plugins/{ssh,wsl}` UI strings/locales display values/
  whatsnew changelog URL~~ **done T9 `b4a6f75515`+`f68ea3ddd0`** (8 plugins swept, updater
  lockstep closed, psbc emptied, CHANGELOG_URL ↔ brand; internal identifiers permanent KEEP).
- ~~`Brand` constants: scheme/publisher/binary names added when the Rust generator needs them;
  `updateBaseURL` stale Electron comment updated~~ **done T1 `598933cf21`**; desktop
  comment/description residuals swept (T8/T9).

## Phase 3 dispositions (CLOSED at T10 — update chain + engine mirror, design §4)

Plan: `docs/superpowers/plans/2026-12-22-rune-upgrade-phase3.md` (T1–T10). Trust anchor =
fork Ed25519 (Required + monotonic sequence); OS publisher pins Disabled (certificate slot
reserved); engine mirrors keep upstream Authenticode bytes (url not in any signing payload).

**Exit gate (T10) — all green**: script/mb 28 + script/brand 118 tests; `rust.ts --check`
= `30 strings + 1 byte arrays`; brand check exit 0 (3123 files, zero leaks); desktop
guardrails 14/14; root `bun run check` 35/35 (warnings 100% upstream `packages/ui`, fork
never touches it); build gate covered by the T8 live E2E (zero `.rs` changes since). Exit
criteria met: local feed contract verified, engine mirror signature-verified, update-chain
E2E passed on the loopback test site. Browser-pane GUI render deferred to Phase 5 §6.5
(install + Authenticode evidence closes Phase 3). Phase 4 handoff brief in the plan.

- ~~`script/mb` release machinery + `docs/fork/CHANGELOG-my.md` retrieval from main~~ **done T1
  `b8b0ed348d`** (8 files byte-identical to origin/main; 17 tests green as-retrieved: plan 5 +
  feed 9 + changelog 3; rewrite base for T2/T4/T5).
- ~~`script/mb/plan.ts` beta channel retirement (tag shapes kept: `my.N`→stable, `mbN`→dev)~~
  **done T2 `4693ec37f1`** (TDD red→green; Channel/npmTag types + TAGS table + feed comment +
  error message; 17 tests green; Rust beta identity constants untouched; release.ts beta
  residue retires in the T5 rewrite).
- ~~Updater trust anchor: upstream OS pins → fork Ed25519 (design D3 unsigned mode)~~ **done
  T3 `8e2420dae1`** — `features/updater/src/config.rs` TrustPolicy now
  `ed25519_public_keys: vec![opencode_brand::UPDATE_SIGNING_PUBLIC_KEY]` +
  `SignatureMode::Required` + `enforce_monotonic_sequence: true`, mac_team/windows_publisher
  Disabled (certificate slot reserved); MAC_SIGNING_TEAM + loopback_debug + the two OS-pin
  blocks deleted, `is_loopback_http` import dropped. Key chain: keygen seed outside repo
  (`%USERPROFILE%\.myopenbuild\update-signing-seed.b64`, never committed) →
  `Brand.updateSigningPublicKey` (`8VkkqPE7aUlCuaLbaGTiQVZzTZIeI7/uVo+Z6nJ1IlI=`) →
  rust.ts BYTE_CONSTANTS → crates/brand/lib.rs `[u8; 32]` (regenerated, lockstep test).
  **KEEP**: TEAM_BUNDLE_ID (coexistence guard), debug_skip_gatekeeper (config_os.rs consumer),
  windows.rs EXPECTED_PUBLISHER (release.yml verify-windows regex consumer until Phase 4) /
  ACCEPTED_PUBLISHERS (engine authenticode trust). Build zero warnings; brand suite 118 green.
- ~~`script/mb/feed.ts` electron-updater yml contract → rune_update unified API (clean break)~~
  **done T4 `75ee8d9059`** (TDD red→green; 13-test suite; exports = 8 interfaces + 9 functions:
  wireChannel stable→latest, desktopFeedPath/cliApiPath unified layout, toUnifiedEnvelope
  verbatim signing-payload carry, nextSequence explicit > published+1 > 1, classifyDesktopAsset
  new artifact names → target keys, buildManifestChannel/buildCliApi; buildDesktopYml/
  stringifyDesktopYml/desktopFeedFile/sha512/blockmap all retired; 21 tests green).
  release.ts old-import residue retires in the T5 rewrite.
- ~~`script/mb/release.ts` electron-updater orchestration → rune-update-sign signing pipeline~~
  **done T5 `1de72824b3`** (feed subcommand signs via SIGN_BIN env-resolved pinned tool +
  toUnifiedEnvelope; signingKeyArgs --key-file/--key-env mutually exclusive with MB_UPDATE_KEY_FILE/
  MB_UPDATE_KEY env fallbacks, seed never in repo; sequence policy wired; upload gains engines/
  tree + blockmap retired; verify covers unified feed paths + engine feeds; engine-mirror dispatch
  added (engine.ts lands T6); CHANGELOG-my.md gains v2.6.5-mb1 practice section; beta/yml/sha512
  zero residue; npm/npm-visible untouched; 21 tests green). Dry-run rehearsal deferred to T6 close.
- ~~Engine mirrors: `script/mb/engine.ts` + Rust RELEASE_SOURCE re-point (8 URLs, paths/app slug
  KEEP)~~ **done T6 `a7dcf090a2`** (TDD 7 tests; mirror picks pinned-compatible revisions
  browser 158.0.7-69 / office 0.5.1-11 from upstream history, downloads + sha256-verifies bytes
  untouched, rewrites URLs to fork origin, history=[], distribution `opencode` KEEP; browser-pane
  + office source.rs 4 URLs each → myopenbuild.com/update/api, DEV_TRUST/CEF_TRUST/debug-env/beta
  branch KEEP; both engine-revision guardrail input sets exclude source.rs → no revision bump;
  real dev/windows-x64 mirror dry-run 337 MiB 4/4 sha256 ok, independently re-verified; T5 feed
  dry-run sequence 1→2→rollback-die + upload dry + verify GET die). Build via
  `--features browser-pane/engine` equivalence (see residual below); 28 tests green.
- ~~Docs alignment: feed contract §4/§5/§6/§8 facts + trying/releasing docs↔brand deltas~~
  **done T7 `9ec3bf0ad1`** (3 files +27/-14; §5 signing tool builds inside the pinned rune
  checkout only, release.ts dispatches via MB_RUNE_UPDATE_SIGN; §6 sequence policy landed
  (explicit --sequence > published manifest+1 > 1, published feed file is the counter);
  §4/§8 dual trust layers clarified (fork Ed25519 Required for desktop; engine mirror has no
  Ed25519 signature, trust = upstream OS publisher pins in DEV_TRUST); trying L16 two URLs +
  releasing L9 host/display names aligned; spec review 1–6 verbatim).
  **Zero-change verification (T7)**: `features/updater/src/config.rs` active_service_url
  (L164, debug_feed override → DEFAULT_SERVICE_URL = Brand UPDATE_BASE_URL) +
  is_unified_service (L168, path ends `/update` → true for myopenbuild.com/update) +
  build_feed (L314) unified branch — unified feed path ready with zero code change;
  `packages/cli/src/services/updater.ts` L325 unified endpoint via Brand.updateAPIBaseURL
  (`{channel}/{artifact}/{distribution}?current=`) + L543-544 `Brand.siteURL/install` curl
  method — endpoint contract intact, zero change.
- ~~Update-chain E2E: loopback test site + scratch root, full chain to auto-apply restart~~
  **done T8** (harness `eef5d3f79a` + `03f8f8f7e0` + `05e7738869` + `1668edb260`; four rounds,
  R4 PASS; spec review 6/6 with independent re-verification). Chain proven: manifest GET
  current= → Ed25519 Required verify (fork key) → monotonic sequence persisted (last_sequence=1)
  → windows-x64-zst preferred, one-shot staging → ready → auto-apply transacted → relaunch,
  new exe reconciles seen.version; `host refresh hook reported no-op` + four-round registry
  snapshot diffs zero (unregistered scratch root). Fixture reuse intentional: feed tag
  v2.6.5-mb1, payload = T12 my.0 bytes hard-link-renamed (bytes untouched, sha256 re-verified);
  real my.1→my.2 in Phase 5. **Product fix `4daf6e6dab`**: rune-update `ed25519` feature was
  missing from features/updater/Cargo.toml (workspace default-features=false; T3 wiring gap)
  → Required fail-closed "verification unavailable"; one-line enable + Cargo.lock `9c73152b83`
  (rune-base64). Harness design facts learned: opencode-storage holds WAL+EXCLUSIVE until exit
  (state reads go through db+-wal snapshot copies, torn copies retried, post-exit fallback);
  pinned windows staging requires the archive to contain the running exe's file name (runner
  copied as myopenbuild-desktop.exe; apply signal = payload dll landing); single-instance key
  = data folder, helper waits only the parent pid (no clash with the real install).
  Evidence D:\tmp\p3-t8-evidence\round4\ (apply.log/apply-timing.json/state-ready/final/site.log).
- ~~Engine-mirror E2E: office headless + browser pane on a loopback test site~~
  **done T9** (harness `3d98449150` + IME-safe hardening `6c9dfe18c4` + comment genericize
  `19d8f3d894`; two rounds, hardened full-script rerun PASS; spec review 6/7 → the single minor
  fixed inline → compliant). engine-mirror 4/4 sha256 ok (browser 158.0.7-69 cef/wrapper/engine +
  office 0.5.1-11). **Office headless full PASS** (`--office-check` exit 0, `opened: 1 pages`).
  **Browser install + real Authenticode verify PASS** (engine installs via startup idle prefetch,
  not the pane chord): `browser-engine/158.0.7.69/…/opencode-browser-engine.exe` + both `trust`
  files = upstream publisher pin, zero distrust → CEF sha256 contingency NOT triggered.
  **Render assertion downgraded (pre-authorized UIA fallback)**: the Browser launcher chord is
  Session-scoped (opencode-ui keymap/mod.rs:407-409 "which only a session has") and the isolated
  instance cannot create a session (managed-service port 3084 held by protected dev2), so the pane
  never opens; install evidence closes Phase 3, **GUI render must-verify registered Phase 5 §6.5**.
  Harness bug fixed: `FindFirst(ProcessIdProperty)` matched a tiny IME status window on this box →
  SetFocus abort; hardened to FindAll + largest-area window pick + SetFocus try/catch Win32
  SetForegroundWindow fallback (assertion unchanged = engine exe landed). Evidence
  D:\tmp\p3-t9-evidence\ (R1) + hardened-run\ (R2 real-window screenshot, no pane, honest).

Phase 3 residuals (deliberate deferrals):
- `features/office/Cargo.toml` windows features lack `Win32_Security` (windows 0.62 gates
  `CreateJobObjectW`): **upstream-owned latent defect** (file byte-identical to v2.6.5; full app
  builds mask it via feature unification through browser-pane/engine). Standalone
  `-p opencode-feature-office` builds fail E0432 at process.rs:274; zero code change per the
  upstream-owned precedent; evidence D:\tmp\p3-t6-build.log + p3-t6-baseline.log (stash repro).
- release.yml EXPECTED_PUBLISHER regex + verify-windows job adaptation to unsigned mode:
  **Phase 4 T4 ruled — deferred to Phase 5** (`.github/workflows` inert on Codeup; the real
  release path is runbook + Flow gates, so no unsigned rewrite of the inert upstream workflow).
  Adaptation points registered: L970 `-Payload opencode-desktop-win-$env:ARCH.tar.zst`,
  L1122-1123 artifact names `opencode-desktop-win-*` → `myopenbuild-<ver>-windows-*`,
  L1135-1139 Authenticode publisher/timestamp checks → Ed25519 feed-signature verification,
  L1142-1143 version string `opencode-rune …` → `myopenbuild <ver> (<channel>)`.
  `windows.rs` EXPECTED_PUBLISHER kept (only inert consumer remains after desktop trust went
  Ed25519); ACCEPTED_PUBLISHERS kept (engine Authenticode trust, Anomaly correct).
- Full-platform engine mirrors: **Phase 4 T5 confirmed windows-arm64 + linux-x64** (engine.ts
  has no platform whitelist; real upstream download + sha256, 8 archives 589.5 MB; required the
  `fetchVerified` streaming fix `56debd2e9f`). mac deferred (no macOS machine); win-arm64/linux
  *app* builds still blocked on environment prerequisites (see Phase 4 residuals).
- Site asset deployment (/update/api/*, changelog.json, manifest.json) = Phase 4/5.
- Browser pane GUI render assertion = **Phase 5 §6.5 must-verify (T9 fell back to install evidence,
  confirmed)**: Browser launcher chord is Session-scoped and the isolated instance cannot create a
  session (managed-service port 3084 held by protected dev2); engine download + real Authenticode
  verify + install proven, pane render deferred to a real session in Phase 5.
- ocpatch deltas / staged rollout = later optimization.
- Uninstall shadowing = **upstream-owned, Option A ruled (T7)**: accept pinned upstream
  rune-update win-install `--uninstall` semantics, zero code change; see the Phase 2 T13
  residual entry for the dispatch-order facts and the ruling.

## Phase 4 dispositions (CLOSED at T7 — release pipeline / CI / runbook, design §5)

Plan: `docs/superpowers/plans/2026-12-22-rune-upgrade-phase4.md` (T1–T7; T4 is a ruling with
no code change, folded into T7 bookkeeping). The fork's origin is Codeup so upstream
`.github/workflows` are inert; the real CI carrier is `.aliyun/flow/myopenbuild-{ci,release}.yml`
(retrieved from main + adapted) and the real release is the single-machine runbook
(`script/mb/release.ts` + OSS + manual site deploy) gated by Flow (gates-only, zero credentials).

**Exit gate (T7) — all green, re-baselined against current HEAD (incl. the parallel session's
brand/gateway change `48d2919aa4`)**: script/mb 28 + script/brand 118 tests; `rust.ts --check`
= `30 strings + 1 byte arrays` (consoleURL added to Brand is not in the Rust generator's emit
set, count unchanged); brand check exit 0 (3123 files, zero leaks); root `bun run check` 35/35;
desktop guardrails 14/14. Exit criteria met: mb unit tests green, Flow gates dry-run passed,
runbook win-x64 full-command live rehearsal passed (cross-platform app builds blocked on
environment prerequisites — escalated below).

- ~~Flow release gates retrieval + beta retirement~~ **done T1 `6302b27e42`** (retrieve
  `.aliyun/flow/myopenbuild-release.yml` from main + 2 edits: resolve_tag case drops the
  `v*-beta-my.[0-9]*` branch, header comment drops beta; gates-only structure verbatim).
  Two-layer tag gate ground truth: resolve_tag glob `v*-my.[0-9]*` (loose, `v*` greedy passes
  beta-my.1, rejects mb1) + plan_gate via plan.ts strict regex (rejects beta-my.1). End-to-end:
  my.1 passes, mb1 stops at resolve_tag (practice never publishes), beta-my.1 passes glob but
  plan_gate rejects (beta retirement effective). YAML parses (yaml@2.9.1).
- ~~Flow CI retrieval + target test set update~~ **done T2 `8b7d4703a7`** (retrieve
  `.aliyun/flow/myopenbuild-ci.yml` from main + 2 edits: deleted `test_desktop` step referencing
  removed Electron tests → `test_mb` `bun test ./script/mb/`; header comment desktop→mb).
  core/cli/tui test steps + brand_check + release_audit verbatim (paths confirmed present);
  diff vs main exactly 10 ins/10 del across both files.
- ~~Runbook full Rune rewrite~~ **done T3 `0efb863d81`** (`docs/fork/release-runbook.md` 122
  lines verbatim: two-origin architecture, channel semantics beta-retired, trust/signing
  Ed25519 + engine upstream pin dual layer, single-release bash 0–4, retry/rollback, nginx,
  known environment items, live-rehearsal record placeholder).
- ~~release.yml verify-windows unsigned adaptation~~ **T4 ruled — deferred to Phase 5** (inert
  upstream workflow; adaptation points + EXPECTED_PUBLISHER retention registered in the Phase 3
  residual above). No code change.
- ~~Flow gates dry-run + frozen-lockfile + full-platform engine mirror confirmation~~ **done T5**:
  Step 1 mb 28 pass + changelog mb1 gate + real two-layer tag gate ground truth; Step 2
  `bun install --frozen-lockfile` exit 0 "no changes", bun.lock unchanged (brand workspace entry
  already present); Step 3 engine-mirror windows-arm64 + linux-x64 real download EXIT=0, 8
  archives 589.5 MB sha256 ok, feed version 158.0.7-69/0.5.1-11 history=[] URLs rewritten.
  **Product fix `56debd2e9f`** (`script/mb/engine.ts` `fetchVerified`): `await response.arrayBuffer()`
  intermittently stalls on large engine archives on Bun/Windows (a 128 MB CEF archive never
  resolved in 600 s) → switched to streaming `response.body.getReader()` + incremental sha256 +
  `Buffer.concat` (also lowers peak memory). Root-caused via systematic-debugging (diag1 upstream
  reachable + targets present + ranged GET ~3 MB/s; diag2 office arrayBuffer 60 s unfinished vs
  cef stream 76 s done; diag3 office arrayBuffer 28 s intermittent vs stream 14 s). 28 unit tests
  green (fetchVerified private, pure-function tests unaffected); re-run end-to-end EXIT=0. This
  fix also unblocks real-release non-x64 engine mirroring.
- ~~Runbook win-x64 full-command live rehearsal (practice tag v2.6.5-mb2)~~ **done T6
  `8d907864c1`** (CHANGELOG mb2 section only). Build release-thin -NoPgo channel dev 13 m 21 s
  EXIT=0, `OPENCODE_RUNE_BUNDLE_CLI=0` (practice simplification), Git Bash explicit path for
  set-crate-version.sh, three artifacts in D:\tmp\p4-t6-pkg, `--version` = `myopenbuild 2.6.5-mb2
  (dev)`, build-time Cargo.toml/Cargo.lock stamps reverted to 0.0.1 (never committed). engine-mirror
  windows-x64 EXIT=0 (browser 158.0.7-69 3 targets + office 0.5.1-11 1 target, ~353 MB sha256 ok);
  feed EXIT=0 (desktop feed top-level **sequence=1**, channel dev, Ed25519×3, sha256 matches
  artifacts + changelog.json + manifest.json + CLI api + release.json); upload-dry EXIT=0 (8
  immutable keys); verify local hard gate PASS, remote GET 47992 ECONNREFUSED (dry expected —
  nothing uploaded/served, equivalent to the planned 404, recorded not "fixed"). Evidence
  D:\tmp\p4-t6-evidence (16 files).

Phase 4 residuals (deliberate deferrals / escalations):
- **Environment BLOCKED — cross-platform app builds (escalated to the user)**: win-arm64 needs
  the VS Installer **MSVC ARM64 component** (`VC.Tools.ARM64`; the Rust aarch64 target is already
  installed but the linker libs are absent — VS 18 Community); linux needs the **WSL Ubuntu sudo
  password** (user paul) to run upstream `setup-linux-zig-cc.sh` (glibc 2.31) or a docker daemon
  (docker-desktop distro present, daemon stopped). win-x64 is fully rehearsed; mac has no machine.
  These block the runbook cross-platform "all commands live" leg only — **user decision at Phase 4
  close: defer to Phase 5/later** (install component / provide password when convenient); Phase 4
  closes on the win-x64 full rehearsal. mac has no machine.
- Site asset deployment (`/update/api/*`, changelog.json, manifest.json, `/install`, the OAuth
  PNG `web-app-manifest-512x512.png`) + ICP filing + self-hosted server = Phase 5 end-to-end
  acceptance prerequisite (real publish actions need per-action user confirmation).
- release.yml unsigned verify-windows adaptation = Phase 5 (T4 ruling, points registered above).
- Browser pane GUI render = **Phase 5 §6.5 must-verify** (carried from Phase 3 T9).
- mac engine mirror + mac app build = deferred (no macOS machine).
- ocpatch deltas / staged rollout = later optimization.
- private-strings guardrail scope extension to script/mb/e2e = optional Phase 4 CI hardening,
  not done (scope creep; script/mb/e2e independently verified zero personal paths).

Phase 5 handoff brief: real my.1→my.2 update chain (real artifacts, not fixtures) + browser pane
render §6.5 must-verify + history join (`merge -s ours main`, public action — confirm) + release.yml
unsigned adaptation + full-platform engine mirror live + site deployment + public release (each
public/irreversible action — real tag push, OSS/npm publish, public release, force-push — needs
explicit user confirmation). Environment BLOCKED above carried for user decision.

## Phase 5 dispositions (CLOSED at T6 — non-public release prep, design §6)

Plan: `docs/superpowers/plans/2026-12-23-rune-upgrade-phase5.md` (T1–T6; T4/T5 are controller
rulings/investigations with no code change). **Non-public phase only**: every public/irreversible
action is gated in the public-action gate below and needs explicit per-action user confirmation.

**Exit gate (T6) — all green, re-baselined against gate HEAD `21cc5127d7` (incl. parallel-session
changes)**: script/mb 28 + script/brand 118 tests; `rust.ts --check` = `30 strings + 1 byte arrays`;
brand check exit 0 (3123 files, zero leaks); root `bun run check` 35/35 (FULL TURBO); desktop
guardrails 14/14 (94.8s). Baseline unchanged from Phase 4 — no drift. Exit criteria met: real
stable my.1/my.2 builds + loopback update chain PASS + engine E2E dual PASS; browser real-page
render closed per user ruling B (manual must-verify residual before public); every public action
gated below.

- ~~Real my.1 + my.2 stable builds (win-x64) + CHANGELOG sections~~ **done T1 `110f873753`**:
  release-thin -NoPgo channel latest `OPENCODE_RUNE_BUNDLE_CLI=0` (rehearsal simplification; real
  public release includes the CLI bundle as a separate build step, gated). my.1 8m19s / my.2 8m04s
  EXIT=0; banner empirically `myopenbuild 2.6.5-my.N (latest)` (package.ps1 smoke + unpacked
  headless double evidence); build-time Cargo.toml/Cargo.lock stamps reverted (never committed);
  artifacts D:\tmp\p5-my1-pkg / p5-my2-pkg (sha256 in evidence).
- ~~Real my.1→my.2 loopback update chain + harness extension~~ **done T2 `0cc401c25b` +
  `d0300502a4`**: stable feed generation verified (my.1 seq1 / my.2 seq2 via `--prev-manifest` =
  the desktop feed **envelope** top-level `sequence`, Ed25519×3, sha256 matches artifacts).
  **Channel hard constraint (empirical)**: pinned rune-update `anomaly.rs parse_unified_body`
  hard-rejects any envelope whose channel differs from the runner's feed channel; the debug runner
  only accepts dev and the signature covers the channel field → mirroring a stable feed to api/dev
  is impossible. Rehearsal caliber: dev practice tag **v2.6.5-mb3** rides the real my.2 payload
  bytes (identity hardlinks, sha256 unchanged); sequence chain stays my.1(1)→my.2(2). E2E PASS:
  ready=mb3 → apply swap → banner `myopenbuild 2.6.5-my.2 (latest)`, dev last_sequence=2 with
  digest = real my.2 tar.zst sha256, zero trust errors. Harness: `-PrevManifest`, banner suffix
  derived from the payload version, try/finally failure cleanup (first run orphaned runner+site
  for 3+ hours — real failure mode fixed). First-run failure evidence archived
  (failed-stable-mirror/). Evidence D:\tmp\p5-update-e2e.
- ~~Engine E2E + browser render §6.5 investigation~~ **done T3 (no commit)**: OFFICE E2E PASS
  (fixture.docx opened: 1 pages, 1295ms, exit 0; loopback download→sha256→Authenticode publisher
  pin→render); BROWSER engine install PASS (158.0.7.69 in 8.16s, wrapper+CEF landed, 4 tarball
  sha256 matches, zero distrust; install triggered by launch prefetch, decoupled from pane open).
  **Real page render BLOCKED → user ruling B**: accept install+sha256+Authenticode+office render
  as non-public closure; real-session page render = residual manual must-verify before public
  release. Root causes: isolated server fixed port 3084 held by the **installed opencode service
  (pid 21444, not dev2)** → scratch has no live server → session creation impossible → pane open
  no-ops; UIA focus unreliable (stray Ctrl+Alt+B reached the real client — side effect disclosed
  to the user, protected processes never touched). Evidence D:\tmp\p5-engine-e2e.
- ~~release.yml verify-windows unsigned adaptation~~ **T4 ruled — keep deferred** (Phase 4 ruling
  upheld: Codeup origin, inert workflow, no GitHub runner to validate an adaptation;
  EXPECTED_PUBLISHER/ACCEPTED_PUBLISHERS retained; adaptation points registered in Phase 3/4
  residuals). No code change.
- ~~npm publish-order dry run + CLI self-update investigation~~ **done T5 (controller, no
  commit)**: npm dry EXIT=0, 13 packages (12 platform leaves + wrapper `myopenbuild`), dist-tag
  latest, order leaves→registry-visibility poll→wrapper last. **dist/npm holds stale 2.5.1-my.1
  tarballs and the npm tool has no tarball-version-vs-tag guard** → real npm publish prerequisite:
  cli build + pack producing 2.6.5-my.1 (public gate). CLI self-update same-source confirmed
  (`packages/cli/src/services/updater.ts` uses `Brand.updateAPIBaseURL` + channel/cli/npm feed) but
  delivery trust is the npm registry / curl installer, not the desktop OSS+Ed25519 path;
  OPENCODE_LOCAL checkouts skip self-update. Real CLI update acceptance needs npm publish + site
  CLI feed (public gate). Evidence D:\tmp\p5-evidence\npm-dry.log.

Phase 5 residuals (deliberate deferrals / escalations):
- **Cross-platform app builds BLOCKED (carried, user-deferred)**: win-arm64 MSVC ARM64 component
  (`VC.Tools.ARM64`), linux WSL Ubuntu sudo password / docker daemon; mac no machine.
- **Browser real-session page render = manual must-verify before public release (user ruling B)**.
  Engine harness defects registered: L120 name-wide browser-engine kill (latent protected-process
  risk; pre-run check empty this time), UIA focus unguaranteed, screenshot ownership unverified,
  install decoupled from pane open ("pane screenshot" misnomer).
- **Real public-release prerequisites (user actions)**: myopenbuild.com ICP filing + self-hosted
  server; release RAM credentials (OSS_AK_ID/SECRET + MB_OSSUTIL); npm login; site repo reachable.
- **CLI bundle real build + npm real publish**: cli build + pack (2.6.5-my.1 tarballs) + npm login;
  optional hardening = npm tool version guard (scope creep, not done).
- **Real release→release stable update chain** (release my.1 polls api/latest → my.2) needs the
  real site feed live (after OSS upload + site deploy) — the final acceptance loopback cannot cover.
- release.yml unsigned adaptation stays deferred (no GitHub runner); ocpatch deltas / staged
  rollout, uninstall遮蔽 upstream-owned, office Win32_Security upstream defect carried.

**Public-action gate (never self-executed; each item needs explicit user confirmation):**
prereqs above, then in order — ① OSS `upload --publish` (immutable binaries); ② `npm --publish`
(after cli build+pack; 72h unpublish window); ③ site deploy (feed into site repo public/, build,
rsync whole site, no-cache feed); ④ real tag push (`git tag -a v2.6.5-my.1 && git push origin
v2.6.5-my.1`, triggers Flow gates); ⑤ `verify` against https://myopenbuild.com; ⑥ D6 history join
`merge -s ours main` (public irreversible); ⑦ force-push github mirror (if needed); ⑧ public
release announcement.

## CI & verification gates

- Upstream `.github/workflows` are inert on Codeup; `.github/workflows/build-installers.yml`
  is a fork-added Phase-0 workflow (manual dispatch, GitHub-hosted simplified three-platform
  installer builds, no signing/publishing). Release pipeline rebuild is Phase 4/5
  (`rune_update` contract: `docs/fork/rune-feed-contract.md`).
- Phase 1 exit gates (all run at Task 10): `bun run check` (root); fresh
  `bun run script/build.ts --single --skip-install` (packages/cli) + `bun script/brand/check.ts
  --require-targets` (root, zero leaks); `bun test` from `script/brand` (58 pass / 154 expects);
  targeted core/cli/tui suites; cli-rs cargo (`auth output`, `integration model system`);
  composite `check:drift` (Windows plugin-schema half + WSL generators/oracles half).
- Phase 2 exit gates (all run at T13, implementer + reviewer double independent):
  `pwsh scripts/guardrails.ps1` (cwd=packages/desktop, 14 checks); `pwsh scripts/web.ps1
  -Check` (official wasm gate — standalone desktop-lib wasm check shows a feature-unification
  E0599 artifact, not a defect); root `bun run check`; `bun script/brand/check.ts` (source
  3123 files) + `--require-targets <shipped exe> <dll>` (binary zero-leak, 23 anchored
  allowances); `bun script/brand/rust.ts --check` (30 constants); `cd script/brand; bun test`
  (117 pass); `cargo build -p opencode-desktop` (zero new warnings); installer live runs
  (silent /S + UIA-driven UI full flow + isolated installed-exe launch) with registry
  snapshot/restore discipline (dev2 scheme baseline; upstream keys untouched).
- Environment lessons (binding for future runs): bun PATH prepend
  `D:\Application\nvm\v24.22.3\node_modules\bun\bin`; cargo at
  `C:\Users\Administrator\.rustup\toolchains\1.99.1-x86_64-pc-windows-msvc\bin`
  (`.cargo\bin` does not exist on this machine); `$env:TMP/TEMP="D:\tmp"` (same-volume
  hard-links for retained-image); cli tests `--timeout 30000`; tests only from package
  directories (root guard); `bun install --registry https://registry.npmjs.org`; WSL scripts
  via `tr -d '\r'` pipe (no sudo, no cc).