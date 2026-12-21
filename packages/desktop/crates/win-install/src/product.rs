//! myopenbuild's per-channel Windows install identity and mapping to
//! `rune_update::win_install::ProductSpec`.

#![forbid(unsafe_code)]

#[cfg(feature = "runtime")]
use rune_update::win_install::ProductSpec;
use rune_update::win_install::folder_of;

/// The app's executable in the install root.
pub const EXE: &str = opencode_brand::DESKTOP_EXE;
/// The app's packaged library beside [`EXE`] (`apps/desktop-thin` + `apps/desktop-library`).
pub const DLL: &str = opencode_brand::DESKTOP_DLL;
/// Display publisher name shown in Apps & features and PE `CompanyName`.
pub const PUBLISHER: &str = opencode_brand::PUBLISHER;
pub const HOMEPAGE: &str = opencode_brand::SITE_URL;
/// The fork's URL scheme and channel app IDs (`opencode-brand`, generated from `packages/brand`).
pub const SCHEME: &str = opencode_brand::SCHEME;
pub const STABLE_ID: &str = opencode_brand::APP_ID;
pub const DEV_ID: &str = opencode_brand::APP_ID_DEV;
pub const BETA_ID: &str = opencode_brand::APP_ID_BETA;
pub const LOCAL_ID: &str = opencode_brand::APP_ID_LOCAL;
/// The upstream official scheme, read by the hand-back machinery until the clean break removes it.
pub const OPENCODE_SCHEME: &str = "opencode";
/// Internal single-instance lock namespace shared across upgrades.
pub(crate) const FAMILY: &str = opencode_brand::APP_ID;
/// Pre-consolidation Windows Rune dev uninstall/registration ID, retained for migration.
#[cfg(feature = "runtime")]
pub(crate) const LEGACY_RUNE_ID: &str = "anomaly.opencode-rune";

/// The release channel `channel` names when it is an app of its own beside dev's: `stable` or
/// `beta` (`electron-builder.config.ts`).
pub fn side_by_side(channel: Option<&str>) -> Option<&'static str> {
    match channel {
        Some("stable") => Some("stable"),
        Some("beta") => Some("beta"),
        _ => None,
    }
}

/// The name a build of `channel` shows when its title isn't set.
pub fn default_name(channel: Option<&str>) -> &'static str {
    match side_by_side(channel) {
        Some("stable") => opencode_brand::PRODUCT_NAME,
        Some(_) => opencode_brand::PRODUCT_NAME_BETA,
        None => opencode_brand::PRODUCT_NAME_DEV,
    }
}

fn default_id(channel: Option<&str>) -> &'static str {
    match channel {
        Some("stable") => STABLE_ID,
        Some("beta") => BETA_ID,
        Some("dev") => DEV_ID,
        _ => LOCAL_ID,
    }
}

fn default_linux_id(channel: Option<&str>) -> &'static str {
    match channel {
        Some("stable") => opencode_brand::LINUX_PACKAGE_NAME,
        Some("dev") => opencode_brand::LINUX_PACKAGE_NAME_DEV,
        Some("beta") => opencode_brand::LINUX_PACKAGE_NAME_BETA,
        _ => opencode_brand::LINUX_PACKAGE_NAME_LOCAL,
    }
}

fn default_scheme(channel: Option<&str>) -> &'static str {
    match channel {
        Some("stable" | "dev") => SCHEME,
        Some("beta") => opencode_brand::SCHEME_BETA,
        _ => opencode_brand::SCHEME_LOCAL,
    }
}

/// One build's identity: its name, its AppUserModelID and its own URL scheme.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Product {
    name: String,
    folder: String,
    id: String,
    linux_id: String,
    scheme: String,
    version: String,
}

impl Product {
    /// The build's identity from its compile-time environment.
    pub fn from_build(
        title: Option<&str>,
        bundle_id: Option<&str>,
        channel: Option<&str>,
        scheme: Option<&str>,
        version: &str,
    ) -> Product {
        fn set(v: Option<&str>) -> Option<&str> {
            v.filter(|v| !v.is_empty())
        }
        let name = set(title).unwrap_or_else(|| default_name(channel));
        let id = set(bundle_id)
            .unwrap_or_else(|| default_id(channel))
            .to_owned();
        let linux_id = set(bundle_id)
            .unwrap_or_else(|| default_linux_id(channel))
            .to_owned();
        // Electron production and dev install under their app IDs (packages/desktop/resources/windows/installer.nsh).
        let folder = if id == STABLE_ID || id == DEV_ID {
            id.clone()
        } else {
            folder_of(name)
        };
        Product {
            name: name.to_owned(),
            folder,
            id,
            linux_id,
            scheme: set(scheme)
                .unwrap_or_else(|| default_scheme(channel))
                .to_ascii_lowercase(),
            version: version.to_owned(),
        }
    }

    pub fn name(&self) -> &str {
        &self.name
    }

    pub fn id(&self) -> &str {
        &self.id
    }

    pub fn linux_id(&self) -> &str {
        &self.linux_id
    }

    pub fn scheme(&self) -> &str {
        &self.scheme
    }

    pub fn family(&self) -> &str {
        FAMILY
    }

    pub fn version(&self) -> &str {
        &self.version
    }

    pub fn with_id(mut self, id: impl Into<String>) -> Product {
        let id = id.into();
        self.linux_id = id.clone();
        self.id = id;
        self
    }

    #[cfg(feature = "runtime")]
    pub fn toast_activator(&self) -> String {
        self.to_spec().toast_activator()
    }

    pub fn folder(&self) -> String {
        self.folder.clone()
    }

    /// Converts this myopenbuild channel identity into a generic `rune_update::win_install::ProductSpec`.
    #[cfg(feature = "runtime")]
    pub fn to_spec(&self) -> ProductSpec {
        let build_channel = option_env!("OPENCODE_RUNE_BUILD_CHANNEL")
            .filter(|s| !s.is_empty())
            .unwrap_or("local");
        let feed_channel = if build_channel == "stable" {
            "stable"
        } else {
            "dev"
        };
        #[cfg(windows)]
        let protected_data_dirs = {
            let mut dirs = Vec::new();
            if let Some(roaming) = rune_update::win_install::folders::roaming_app_data() {
                dirs.push(roaming.join(STABLE_ID));
                dirs.push(roaming.join(DEV_ID));
            }
            if let Some(env_roaming) = std::env::var_os("APPDATA")
                .map(std::path::PathBuf::from)
                .filter(|p| p.is_absolute())
            {
                dirs.push(env_roaming.join(STABLE_ID));
                dirs.push(env_roaming.join(DEV_ID));
            }
            dirs
        };
        #[cfg(not(windows))]
        let protected_data_dirs = Vec::new();
        let mut spec = ProductSpec::new(&self.name, &self.id, EXE, &self.version)
            .with_folder(&self.folder)
            .with_family(STABLE_ID, vec![])
            .with_scheme(&self.scheme)
            .with_companion_dll(DLL)
            .with_app_artifact("myopenbuild", "desktop")
            .with_channels(build_channel, feed_channel)
            .with_publisher(PUBLISHER)
            .with_homepage(HOMEPAGE)
            // The fork's feed ships only the `desktop` artifact.
            .with_accepted_artifacts(vec!["desktop".to_owned()])
            .with_protected_data_dirs(protected_data_dirs);
        if self.id == LOCAL_ID {
            spec = spec.with_shortcut_basename(format!("{} (Local)", self.name));
        }
        spec
    }
}