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
  /** Desktop electron-updater feed root; channels at /update/desktop/{dev,beta,stable}/. */
  updateBaseURL: "https://myopenbuild.com/update",
  /** CLI version-check endpoint serving { version, metadata: { package } } JSON. */
  updateAPIBaseURL: "https://myopenbuild.com/update/api",
  /** Gateway origin the myopenbuild provider talks to. Read once at module load. */
  gatewayBaseURL: process.env.MYBUILD_GATEWAY_URL ?? "https://gw.myopenbuild.com",
} as const)

export type Brand = typeof Brand
