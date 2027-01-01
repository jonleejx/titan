//! Zips that are being written. Until one is complete it is `<name>.zip.tmp`
//! beside the place the player picked, and a crash or a power cut leaves that
//! there, as big as the custom folders. Their names are kept in a list, so the
//! next start deletes them.

use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use super::archive;
use crate::fsutil::{self, exists};

const LIST: &str = "unfinished-zips.json";
/// Oldest first; more than this only happens with a drive that is gone.
const MAX_KEPT: usize = 20;

/// The ones this launcher writes now. It also lets one change the list at a time.
static WRITING: Mutex<Vec<PathBuf>> = Mutex::new(Vec::new());

fn writing() -> MutexGuard<'static, Vec<PathBuf>> {
    WRITING.lock().unwrap_or_else(|e| e.into_inner())
}

fn read(data_dir: &Path) -> Vec<PathBuf> {
    let bytes = std::fs::read(data_dir.join(LIST)).unwrap_or_default();
    serde_json::from_slice(&bytes).unwrap_or_default()
}

fn write(data_dir: &Path, zips: &[PathBuf]) {
    let path = data_dir.join(LIST);
    let done = match zips {
        [] if exists(&path) => fsutil::remove_file(&path),
        [] => Ok(()),
        _ => fsutil::write_note(&path, &zips),
    };
    if let Err(e) = done {
        log::warn!("the list of unfinished zips: {e}");
    }
}

/// Keep it for as long as the zip is written.
pub struct Noted {
    data_dir: PathBuf,
    tmp: PathBuf,
}

impl Noted {
    pub fn start(data_dir: PathBuf, dest: &Path) -> Self {
        let tmp = archive::tmp_of(dest);
        let mut writing = writing();
        let mut zips = read(&data_dir);
        zips.retain(|zip| *zip != tmp);
        zips.push(tmp.clone());
        let old = zips.len().saturating_sub(MAX_KEPT);
        write(&data_dir, &zips[old..]);
        writing.push(tmp.clone());
        Self { data_dir, tmp }
    }
}

impl Drop for Noted {
    fn drop(&mut self) {
        let mut writing = writing();
        writing.retain(|zip| *zip != self.tmp);
        if is_gone(&self.tmp) {
            let mut zips = read(&self.data_dir);
            zips.retain(|zip| *zip != self.tmp);
            write(&self.data_dir, &zips);
        }
    }
}

/// Not when its whole folder is away, such as on a USB stick.
fn is_gone(zip: &Path) -> bool {
    !exists(zip) && zip.parent().is_some_and(Path::is_dir)
}

/// At start: deletes what the last launcher did not finish.
pub fn delete_left(data_dir: &Path) {
    let writing = writing();
    let zips = read(data_dir);
    if zips.is_empty() {
        return;
    }
    let mut left = zips.clone();
    left.retain(|zip| {
        if writing.contains(zip) {
            return true;
        }
        let ours = zip.is_absolute() && zip.to_string_lossy().ends_with(archive::TMP_END);
        // Only a file: never a folder, or what a link leads to.
        if !ours || std::fs::symlink_metadata(zip).is_ok_and(|meta| !meta.is_file()) {
            return false;
        }
        if exists(zip) {
            match fsutil::remove_file(zip) {
                Ok(()) => log::info!("deleted a zip that was not finished: {}", zip.display()),
                Err(e) => log::warn!("a zip that was not finished still takes space: {e}"),
            }
        }
        !is_gone(zip)
    });
    if left != zips {
        write(data_dir, &left);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Folders {
        dir: tempfile::TempDir,
    }

    impl Folders {
        fn new() -> Self {
            Self { dir: tempfile::tempdir().expect("tempdir") }
        }

        fn at(&self, name: &str) -> PathBuf {
            self.dir.path().join(name)
        }

        fn data(&self) -> PathBuf {
            self.at("data")
        }

        fn file(&self, name: &str) -> PathBuf {
            let path = self.at(name);
            std::fs::create_dir_all(path.parent().expect("parent")).expect("mkdir");
            std::fs::write(&path, "half").expect("write");
            path
        }
    }

    #[test]
    fn a_zip_that_was_cut_off_goes_at_the_next_start() {
        let at = Folders::new();
        let tmp = at.file("mine/a.zip.tmp");
        let noted = Noted::start(at.data(), &at.at("mine/a.zip"));
        delete_left(&at.data());
        assert!(exists(&tmp), "it is being written");
        // The launcher is gone.
        drop(noted);
        assert_eq!(read(&at.data()), std::slice::from_ref(&tmp));
        delete_left(&at.data());
        assert!(!exists(&tmp));
        assert!(!exists(&at.data().join(LIST)));
    }

    #[test]
    fn a_finished_zip_leaves_no_note() {
        let at = Folders::new();
        let zip = at.file("mine/a.zip");
        drop(Noted::start(at.data(), &zip));
        assert!(!exists(&at.data().join(LIST)));
        delete_left(&at.data());
        assert!(exists(&zip));
    }

    #[test]
    fn only_files_the_launcher_made_are_deleted() {
        let at = Folders::new();
        let zip = at.file("mine/a.zip");
        let folder = at.file("mine/b.zip.tmp/keep.txt");
        write(&at.data(), &[zip.clone(), at.at("mine/b.zip.tmp"), PathBuf::from("c.zip.tmp")]);
        delete_left(&at.data());
        assert!(exists(&zip) && exists(&folder));
        assert!(!exists(&at.data().join(LIST)));
    }

    #[test]
    fn one_on_a_drive_that_is_away_waits() {
        let at = Folders::new();
        let away = at.at("usb/a.zip.tmp");
        write(&at.data(), std::slice::from_ref(&away));
        delete_left(&at.data());
        assert_eq!(read(&at.data()), std::slice::from_ref(&away));
        at.file("usb/a.zip.tmp");
        delete_left(&at.data());
        assert!(!exists(&away) && read(&at.data()).is_empty());
    }
}
