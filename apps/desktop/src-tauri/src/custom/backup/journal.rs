//! The note of a restore that is swapping folders. It is written before the
//! first move, so a swap that a crash or a power cut stopped halfway is put
//! back: the player's own folders return, and what the backup had put in their
//! place is kept beside them in `titan_staging/pre-restore`.

use std::path::{Component, Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::places::place_dirs;
use super::restore::{drop_dirs, UNPACKING};
use crate::error::{AppError, AppResult};
use crate::fsutil::{self, exists};
use crate::state::{AppState, JOB_BACKUP};
use crate::steam::running::{check_closed, Running};
use crate::tf2::{Tf2Install, CUSTOM_DIR, DISABLED_DIR};

/// Where the files of a backup that did not stay go, among the old folders.
const UNFINISHED: &str = "unfinished";

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
pub(super) struct Journal {
    /// From and to, in the order they are made.
    pub moves: Vec<(PathBuf, PathBuf)>,
    /// The folders the backup was unpacked in.
    pub staging: Vec<PathBuf>,
    /// The folders that take the player's old files, one for each of `staging`.
    pub previous: Vec<PathBuf>,
    /// Files of the backup were in use and are being taken back, so `staging`
    /// can hold what the player put with them: it is kept from then on.
    #[serde(default)]
    pub used: bool,
}

impl Journal {
    pub(super) fn path(tf2: &Tf2Install) -> PathBuf {
        tf2.staging_dir().join("restore.json")
    }

    pub(super) fn write(&self, tf2: &Tf2Install) -> AppResult<()> {
        fsutil::write_note(&Self::path(tf2), self)
    }

    /// `None` when no restore was cut off.
    fn read(tf2: &Tf2Install) -> AppResult<Option<Self>> {
        let bytes = match std::fs::read(Self::path(tf2)) {
            Ok(bytes) => bytes,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(e) => return Err(e.into()),
        };
        let places = place_dirs(tf2)?;
        let journal = serde_json::from_slice::<Self>(&bytes).ok().filter(|j| j.is_ours(&tf2.tf_dir, &places));
        if journal.is_none() {
            // Nothing is lost: the old files are in `pre-restore`.
            log::error!("restore: the note about a restore can't be read, leaving the folders as they are");
            Self::remove(tf2)?;
        }
        Ok(journal)
    }

    pub(super) fn remove(tf2: &Tf2Install) -> AppResult<()> {
        fsutil::remove_file(&Self::path(tf2))
    }

    /// Only moves between the custom folders and the launcher's own.
    fn is_ours(&self, tf_dir: &Path, places: &[PathBuf]) -> bool {
        let plain = |path: &Path| path.is_absolute() && !path.components().any(|c| c == Component::ParentDir);
        // Beside the custom folders, or beside what they link to.
        let under = |path: &Path, name: &str| {
            let own = Path::new("titan_staging").join(name);
            let mut roots = places.iter().filter_map(|dir| dir.parent()).chain([tf_dir]);
            plain(path) && roots.any(|root| path.parent() == Some(root.join(&own).as_path()))
        };
        let inside = |path: &Path| plain(path) && self.home(path).is_some();
        let place = |path: &Path| plain(path) && places.iter().any(|dir| path == dir || path.parent() == Some(dir.as_path()));
        self.staging.len() == self.previous.len()
            && self.staging.iter().all(|dir| under(dir, "restore"))
            && self.previous.iter().all(|dir| under(dir, "pre-restore"))
            && self.moves.iter().all(|(from, to)| (inside(from) && place(to)) || (place(from) && inside(to)))
    }

    /// Which of `staging` and `previous` a path is in.
    fn home(&self, path: &Path) -> Option<usize> {
        let holds = |dirs: &[PathBuf]| dirs.iter().position(|dir| path.starts_with(dir) && path != dir);
        holds(&self.staging).or_else(|| holds(&self.previous))
    }

    fn is_staged(&self, path: &Path) -> bool {
        self.staging.iter().any(|dir| path.starts_with(dir))
    }

    /// What is unpacked goes only once; the player's folder can be there anew,
    /// as TF2 and Steam make an empty one.
    fn is_made(&self, (from, to): &(PathBuf, PathBuf)) -> bool {
        exists(to) && !(self.is_staged(from) && exists(from))
    }

    /// The moves are made in order, so the last one says it. Not once they are
    /// being taken back.
    fn is_done(&self) -> bool {
        !self.used && self.moves.last().is_none_or(|last| self.is_made(last))
    }

    /// The unpacked files are of no use any more: the folders go now, or the
    /// next time the launcher looks for what a restore left.
    fn give_up_staging(&self) {
        for dir in self.staging.iter().filter(|dir| std::fs::symlink_metadata(dir).is_ok_and(|meta| meta.is_dir())) {
            // Never through a link that has the name.
            match std::fs::OpenOptions::new().write(true).create_new(true).open(dir.join(UNPACKING)) {
                Err(e) if e.kind() != std::io::ErrorKind::AlreadyExists => log::warn!("restore: {}: {e}", dir.display()),
                _ => {}
            }
        }
        drop_dirs(&self.staging);
    }

    /// Takes the moves back, the newest first. Nothing is deleted: where the
    /// player's folder is there anew, that one goes to the old folders.
    fn undo(&mut self, tf2: &Tf2Install) -> AppResult<()> {
        for i in (0..self.moves.len()).rev() {
            // Looked at only now: a later move can have taken this one along.
            if !self.is_made(&self.moves[i]) {
                continue;
            }
            let (from, to) = &self.moves[i];
            if self.is_staged(from) {
                // The player threw the old one away: then the new one stays.
                let old = self.moves[..i].iter().find(|(place, _)| place == to);
                if old.is_some_and(|(_, old)| !exists(old)) {
                    continue;
                }
                if !self.used {
                    // Written first: a next try can't see it any more.
                    Self { used: true, ..self.clone() }.write(tf2)?;
                    self.used = true;
                }
            } else if exists(from) {
                self.set_aside(from, to)?;
            }
            if let Some(dir) = from.parent() {
                std::fs::create_dir_all(dir)?;
            }
            fsutil::rename_retry(to, from)?;
        }
        Ok(())
    }

    /// Makes room for the folder that comes back from `to`.
    fn set_aside(&self, place: &Path, to: &Path) -> AppResult<()> {
        let link = std::fs::symlink_metadata(place)?.is_symlink();
        if !link && std::fs::remove_dir(place).is_ok() {
            return Ok(()); // it was empty
        }
        let previous = self.home(to).and_then(|home| self.previous.get(home));
        let (Some(previous), Some(name)) = (previous, place.file_name()) else {
            return Err(AppError::AlreadyExists(place.display().to_string()));
        };
        let aside = free_name(previous, &format!("{}-since", name.to_string_lossy()))?;
        log::warn!("restore: {} was made anew, it is in {} now", place.display(), aside.display());
        fsutil::rename_retry(place, &aside)
    }

    /// Undoes a restore that was cut off. The note stays when something can't
    /// be moved now, so it is tried again later.
    fn put_back(&mut self, tf2: &Tf2Install) -> AppResult<()> {
        self.undo(tf2)?;
        if self.used {
            // All is back: a next try has only these folders left to keep.
            self.moves.clear();
            self.write(tf2)?;
            // The player may have put something in there since.
            for (staging, previous) in self.staging.iter().zip(&self.previous).filter(|(dir, _)| exists(dir)) {
                fsutil::rename_retry(staging, &free_name(previous, UNFINISHED)?)?;
            }
        } else {
            self.give_up_staging();
        }
        // Only empty ones can be removed: then nothing of the player's is there.
        for dir in &self.previous {
            for top in [CUSTOM_DIR, DISABLED_DIR] {
                let _ = std::fs::remove_dir(dir.join(top));
            }
            let _ = std::fs::remove_dir(dir);
        }
        Self::remove(tf2)
    }
}

/// A name that is free in `dir`, which the player may have thrown away.
fn free_name(dir: &Path, name: &str) -> AppResult<PathBuf> {
    std::fs::create_dir_all(dir)?;
    std::iter::once(name.to_owned())
        .chain((2..100).map(|n| format!("{name}-{n}")))
        .map(|name| dir.join(name))
        .find(|path| !exists(path))
        .ok_or_else(|| AppError::AlreadyExists(dir.join(name).display().to_string()))
}

/// Ends a restore that was cut off: what was done stays, the rest is undone.
pub(super) fn put_right(tf2: &Tf2Install) -> AppResult<()> {
    let Some(mut journal) = Journal::read(tf2)? else {
        return Ok(());
    };
    if journal.is_done() {
        journal.give_up_staging();
        return Journal::remove(tf2);
    }
    log::warn!("restore: putting back a restore that was cut off: {:?}", journal.moves);
    journal.put_back(tf2)
}

/// [`put_right`], unless a backup or restore is going on or TF2 is running.
pub async fn recover(state: &AppState, tf2: &Tf2Install, running: Running) -> AppResult<()> {
    if !exists(&Journal::path(tf2)) {
        return Ok(());
    }
    let _guard = state.begin_job(JOB_BACKUP)?;
    check_closed(running)?;
    let tf2 = tf2.clone();
    tokio::task::spawn_blocking(move || put_right(&tf2)).await?
}

#[cfg(test)]
mod tests;
