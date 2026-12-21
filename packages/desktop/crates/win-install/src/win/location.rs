//! myopenbuild install destination resolution and channel ownership checks, delegating core
//! path-safety validation to `rune_update::win_install::checked_path_for`.

use std::io;
use std::path::{Path, PathBuf};
use std::time::Duration;

use ru::scheme::same_path;
use rune_update::win_install as ru;

use super::{default_root, electron, installed_root, other_installs};
use crate::{EXE, Product};

/// The install destination resolved before closing or swapping.
#[derive(Clone)]
pub struct InstallLocation {
    root: PathBuf,
}

impl InstallLocation {
    /// `None` means a queued update ran after the user uninstalled the app.
    pub fn resolve(p: &Product, dir: Option<&Path>, updated: bool) -> Result<Option<Self>, String> {
        let default = default_root(p);
        let pspec = p.to_spec();
        let registered = updated
            .then(|| installed_root(p))
            .flatten()
            .filter(|root| root.is_absolute() && root.join(EXE).is_file());
        let target = if updated {
            dir.or(registered.as_deref())
                .or_else(|| default.as_deref().filter(|root| root.join(EXE).is_file()))
        } else {
            dir.or(default.as_deref())
        };
        let Some(target) = target else {
            return if updated {
                Ok(None)
            } else {
                Err("no folder to install in".into())
            };
        };
        let resolved = ru::checked_path_for(&pspec, target)?;
        validate_location(p, &resolved)?;
        Ok(Some(Self {
            root: target.to_owned(),
        }))
    }

    pub fn revalidate(&self, p: &Product) -> Result<(), String> {
        let pspec = p.to_spec();
        let root = ru::checked_path_for(&pspec, &self.root)?;
        validate_location(p, &root)
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    pub fn running(&self) -> bool {
        !electron::running_for_install(&self.root).is_empty()
    }

    pub fn close_running(&self, grace: Duration, send_wm_close: bool) -> bool {
        electron::close_for_install(&self.root, grace, send_wm_close)
    }
}

fn validate_location(p: &Product, root: &Path) -> Result<(), String> {
    if root.ancestors().any(electron::is_shared) {
        return Err("Cannot install into the shared Electron directory.".into());
    }
    if owned_by_other_channel(p, root) {
        return Err(format!(
            "{} belongs to another myopenbuild install.",
            root.display()
        ));
    }
    Ok(())
}

fn inside(path: &Path, base: &Path) -> bool {
    path.ancestors().any(|parent| same_path(parent, base))
}

fn overlaps_path(loc: &Path, actual: Option<&Path>, root: &Path) -> bool {
    inside(loc, root)
        || inside(root, loc)
        || actual.is_some_and(|dir| inside(dir, root) || inside(root, dir))
}

fn owned_by_other_channel(p: &Product, root: &Path) -> bool {
    other_installs(p).into_iter().any(|id| {
        let Some(loc) = ru::registry::entry_root(&id) else {
            return false;
        };
        let actual = physical(&loc).ok();
        let live =
            loc.join(EXE).is_file() || actual.as_deref().is_some_and(|dir| dir.join(EXE).is_file());
        live && overlaps_path(&loc, actual.as_deref(), root)
    })
}

fn physical(path: &Path) -> io::Result<PathBuf> {
    for base in path.ancestors() {
        match std::fs::symlink_metadata(base) {
            Err(e) if e.kind() == io::ErrorKind::NotFound => continue,
            Err(e) => return Err(e),
            Ok(_) => {}
        }
        let full = base.canonicalize()?;
        let text = full
            .to_str()
            .ok_or_else(|| io::Error::other("invalid Unicode in install path"))?;
        let mut plain = match text.strip_prefix(r"\\?\UNC\") {
            Some(unc) => PathBuf::from(format!(r"\\{unc}")),
            None => PathBuf::from(text.strip_prefix(r"\\?\").unwrap_or(text)),
        };
        if path != base {
            plain.push(path.strip_prefix(base).map_err(io::Error::other)?);
        }
        return Ok(plain);
    }
    Err(io::Error::other("no existing volume for install folder"))
}
