//! Upstream Electron coexistence guards and process tools for the install. The fork makes a
//! clean break from the Electron installs: it never migrates them, it only refuses to install
//! into their shared directory and closes copies running from the install root.

use std::path::Path;
use std::time::Duration;

use rune_update::win_install as ru;

const SHARED: &str = "@opencodedesktop";

/// Whether `path` names the shared per-user Electron install directory (`@opencodedesktop`).
pub(super) fn is_shared(path: &Path) -> bool {
    path.file_name()
        .is_some_and(|name| name.eq_ignore_ascii_case(SHARED))
}

pub(super) fn running_for_install(root: &Path) -> Vec<u32> {
    ru::process::running_for_install(root, None)
}

pub(super) fn close_for_install(root: &Path, grace: Duration, send_wm_close: bool) -> bool {
    ru::process::close_for_install(root, None, grace, send_wm_close)
}
