//! Where a restore puts the folders of a backup, and where it unpacks them.

use std::path::{Path, PathBuf};

use super::holds_tf2;
use crate::error::{AppError, AppResult};
use crate::steam::strip_verbatim;
use crate::tf2::{Tf2Install, CUSTOM_DIR, DISABLED_DIR};

/// Whether a move from one folder to the other has to copy.
pub(super) type Crosses = fn(&Path, &Path) -> bool;

/// `custom` or `custom_disabled`.
pub(super) struct Place {
    pub top: &'static str,
    /// The folder with the files: where the link leads when it is one.
    pub dir: PathBuf,
    pub linked: bool,
    /// Which of the folders with a `titan_staging` it uses.
    pub home: usize,
}

/// The folder behind `tf/<top>` when that is a link.
fn link_target(tf2: &Tf2Install, top: &str) -> AppResult<Option<PathBuf>> {
    let dir = tf2.tf_dir.join(top);
    if !std::fs::symlink_metadata(&dir).is_ok_and(|meta| meta.is_symlink()) {
        return Ok(None);
    }
    let target = std::fs::canonicalize(&dir).map_err(|e| crate::fsutil::wrap("cannot open the link", &dir, e))?;
    // Only what is in the folder is replaced, so it can't be the game's own.
    if holds_tf2(&dir, &[std::fs::canonicalize(&tf2.tf_dir)?]) {
        return Err(AppError::invalid(format!("tf/{top} links to TF2's own folder, so nothing was restored.")));
    }
    Ok(Some(strip_verbatim(target)))
}

/// Finds the two folders, and the folders whose `titan_staging` is on their
/// drives: `tf`, or the one beside a folder that is a link to another drive.
/// Links in a custom folder can only be moved by a rename, never to another drive.
pub(super) fn find_places(tf2: &Tf2Install, crosses: Crosses) -> AppResult<(Vec<Place>, Vec<Tf2Install>)> {
    let mut places = Vec::new();
    let mut homes: Vec<Tf2Install> = Vec::new();
    for top in [CUSTOM_DIR, DISABLED_DIR] {
        let target = link_target(tf2, top)?;
        let mut at = tf2.clone();
        if let Some(dir) = target.as_ref().filter(|dir| crosses(&tf2.staging_dir(), dir)) {
            let beside = dir.parent().ok_or_else(|| {
                AppError::invalid(format!("tf/{top} links to a whole drive. Link it to a folder on that drive instead."))
            })?;
            at.tf_dir = beside.to_path_buf();
        }
        let home = homes.iter().position(|h| h.tf_dir == at.tf_dir).unwrap_or(homes.len());
        if home == homes.len() {
            homes.push(at);
        }
        places.push(Place {
            top,
            linked: target.is_some(),
            dir: target.unwrap_or_else(|| tf2.tf_dir.join(top)),
            home,
        });
    }
    Ok((places, homes))
}

/// The folders a restore swaps.
pub(super) fn place_dirs(tf2: &Tf2Install) -> AppResult<Vec<PathBuf>> {
    let (places, _) = find_places(tf2, |_, _| false)?;
    Ok(places.into_iter().map(|place| place.dir).collect())
}
