/**
 * The single source of myopenbuild's user-visible identity. Surgical edits read from here so a
 * rename or domain change stays a one-file edit. Internal @opencode/* workspace names, the
 * myopenbuild:// URL scheme, and OPENCODE_* environment variables are functional identifiers that
 * never change.
 */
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
  gatewayBaseURL: process.env.MYBUILD_GATEWAY_URL ?? "https://gw.myopenbuild.com",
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
} as const)

export type Brand = typeof Brand
