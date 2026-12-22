/**
 * The single source of myopenbuild's user-visible identity. Surgical edits read from here so a
 * rename or domain change stays a one-file edit. Internal @opencode/* workspace names, the
 * myopenbuild:// URL scheme, and OPENCODE_* environment variables are functional identifiers that
 * never change.
 */
/** Console and model gateway share one OpenAI-compatible origin (new-api gateway). */
const gatewayOrigin = "https://gateway-api.conn12.cn"

export const Brand = Object.freeze({
  productName: "myopenbuild",
  productNameDev: "myopenbuild Dev",
  productNameBeta: "myopenbuild Beta",
  appID: "cn.myopenbuild.desktop",
  appIDDev: "cn.myopenbuild.desktop.dev",
  appIDBeta: "cn.myopenbuild.desktop.beta",
  siteURL: "https://myopenbuild.com",
  /** Desktop rune_update AnomalyFeed service base; unified API at /update/api/{latest|dev}/desktop/myopenbuild. */
  updateBaseURL: "https://myopenbuild.com/update",
  /** CLI version-check endpoint serving { version, metadata: { package } } JSON. */
  updateAPIBaseURL: "https://myopenbuild.com/update/api",
  /** Gateway origin the myopenbuild provider talks to. Read once at module load. */
  gatewayBaseURL: process.env.MYBUILD_GATEWAY_URL ?? gatewayOrigin,
  /** Console origin sign-in, usage limits and Go links point at (OpenAI-compatible gateway). */
  consoleURL: gatewayOrigin,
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
  /** Ed25519 public key (standard base64, 32 bytes) that verifies fork release manifests.
   *  The signing seed lives on the release machine (%USERPROFILE%\.myopenbuild\), never in the
   *  repo; generated once via rune-update-sign keygen (docs/fork/rune-feed-contract.md §5). */
  updateSigningPublicKey: "8VkkqPE7aUlCuaLbaGTiQVZzTZIeI7/uVo+Z6nJ1IlI=",
} as const)

export type Brand = typeof Brand
