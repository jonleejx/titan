//! Filesystem helpers shared by content installs and backup restores.

use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::Duration;

use crate::error::{AppError, AppResult};

/// Total time spent retrying a rename that fails because files are open.
const LOCK_RETRY_DELAYS_MS: [u64; 6] = [100, 250, 500, 1000, 2000, 3000];

/// Windows reports "file in use" as ERROR_ACCESS_DENIED (5) or
/// ERROR_SHARING_VIOLATION (32) / ERROR_LOCK_VIOLATION (33).
fn is_lock_error(e: &std::io::Error) -> bool {
    is_lock_error_on(cfg!(windows), e)
}

/// [`is_lock_error`] for a given platform (unit-tested on every OS).
fn is_lock_error_on(windows: bool, e: &std::io::Error) -> bool {
    windows && (e.kind() == ErrorKind::PermissionDenied || matches!(e.raw_os_error(), Some(5 | 32 | 33)))
}

/// Whether this account may put files in `dir`: one is made and removed.
fn may_change(dir: &Path) -> bool {
    static NEXT: AtomicU32 = AtomicU32::new(0);
    let number = NEXT.fetch_add(1, Ordering::Relaxed);
    let probe = dir.join(format!(".titan-probe-{}-{number}", std::process::id()));
    match std::fs::write(&probe, b"") {
        Ok(()) => {
            let _ = std::fs::remove_file(&probe);
            true
        }
        Err(e) => e.kind() != ErrorKind::PermissionDenied,
    }
}

/// The folder that keeps `paths` from changing because this account has no
/// rights to it. Windows says "access denied" for that as well as for a file
/// that TF2 has open; only the first one also refuses a new file.
fn closed_folder(paths: &[&Path]) -> Option<PathBuf> {
    let around = |path: &Path| {
        if path.is_dir() {
            vec![path.parent().unwrap_or(path).to_path_buf(), path.to_path_buf()]
        } else {
            path.ancestors().find(|dir| dir.is_dir()).map(Path::to_path_buf).into_iter().collect()
        }
    };
    paths.iter().flat_map(|path| around(path)).find(|dir| !may_change(dir))
}

fn no_access(source: &std::io::Error, paths: &[&Path]) -> Option<PathBuf> {
    let denied = source.kind() == ErrorKind::PermissionDenied && !matches!(source.raw_os_error(), Some(32 | 33));
    denied.then(|| closed_folder(paths)).flatten()
}

/// Fails when this account has no rights to `dir` (or to the folder it would
/// be made in), so a download isn't refused at its very end.
pub async fn check_access(dir: &Path) -> AppResult<()> {
    let dir = dir.to_path_buf();
    let closed = tokio::task::spawn_blocking(move || {
        let there = dir.ancestors().find(|dir| dir.is_dir())?;
        (!may_change(there)).then(|| there.display().to_string())
    })
    .await?;
    match closed {
        Some(path) => Err(AppError::NoAccess { path, source: ErrorKind::PermissionDenied.into() }),
        None => Ok(()),
    }
}

/// `create_dir_all` that names the path on failure.
pub async fn create_dir_all(path: &Path) -> AppResult<()> {
    tokio::fs::create_dir_all(path).await.map_err(|e| wrap("cannot create", path, e))
}

/// Maps an I/O error to an [`AppError`] that names `path`.
pub fn wrap(action: &'static str, path: &Path, source: std::io::Error) -> AppError {
    if let Some(folder) = no_access(&source, &[path]) {
        return AppError::NoAccess { path: folder.display().to_string(), source };
    }
    let path = path.display().to_string();
    if is_lock_error(&source) {
        AppError::InUse { path, source }
    } else {
        AppError::Fs { action, path, source }
    }
}

/// `rename` that retries briefly while another program (TF2, antivirus,
/// Explorer) holds files inside `from`, then fails with a message naming the
/// path instead of a bare OS error. A folder without rights fails at once.
pub fn rename_retry(from: &Path, to: &Path) -> AppResult<()> {
    let mut delays = LOCK_RETRY_DELAYS_MS.iter();
    loop {
        match std::fs::rename(from, to) {
            Ok(()) => return Ok(()),
            Err(e) if is_lock_error(&e) => match delays.next() {
                _ if no_access(&e, &[from, to]).is_some() => {
                    let closed = no_access(&e, &[from]).map_or(to, |_| from);
                    return Err(wrap("cannot move", closed, e));
                }
                Some(ms) => std::thread::sleep(Duration::from_millis(*ms)),
                None => return Err(wrap("cannot move", from, e)),
            },
            Err(e) => return Err(wrap("cannot move", from, e)),
        }
    }
}

/// Async wrapper around [`rename_retry`].
pub async fn rename_retry_async(from: &Path, to: &Path) -> AppResult<()> {
    let (from, to) = (from.to_path_buf(), to.to_path_buf());
    tokio::task::spawn_blocking(move || rename_retry(&from, &to)).await?
}

/// `remove_file` that also deletes read-only files (Windows' DeleteFileW
/// refuses them; `remove_dir_all` already handles them) and names the path
/// on failure.
pub fn remove_file(path: &Path) -> AppResult<()> {
    let first = std::fs::remove_file(path);
    let Err(e) = first else { return Ok(()) };
    if e.kind() == ErrorKind::PermissionDenied && clear_readonly(path) {
        return std::fs::remove_file(path).map_err(|e| wrap("cannot delete", path, e));
    }
    Err(wrap("cannot delete", path, e))
}

/// Clears the Windows read-only attribute; true when it was set and is now
/// cleared. On Unix, deleting depends on the folder's permissions, not the
/// file's, so there is nothing to clear.
#[cfg(windows)]
fn clear_readonly(path: &Path) -> bool {
    let Ok(meta) = std::fs::symlink_metadata(path) else { return false };
    let mut perms = meta.permissions();
    if !perms.readonly() {
        return false;
    }
    #[allow(clippy::permissions_set_readonly_false)] // Windows: clears FILE_ATTRIBUTE_READONLY only
    perms.set_readonly(false);
    std::fs::set_permissions(path, perms).is_ok()
}

#[cfg(not(windows))]
fn clear_readonly(_path: &Path) -> bool {
    false
}

/// `remove_dir_all` that treats a missing folder as success.
pub fn remove_dir_if_exists(path: &Path) -> AppResult<()> {
    match std::fs::remove_dir_all(path) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(()),
        Err(e) => Err(wrap("cannot remove", path, e)),
    }
}

/// Sets a folder's modified time (tests). Windows opens a folder only with
/// FILE_FLAG_BACKUP_SEMANTICS and changes its times only through a handle with
/// FILE_WRITE_ATTRIBUTES (`File::open` is read-only: "Access is denied").
#[cfg(test)]
pub fn set_dir_modified(path: &Path, time: std::time::SystemTime) -> std::io::Result<()> {
    let mut options = std::fs::OpenOptions::new();
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        const FILE_WRITE_ATTRIBUTES: u32 = 0x0100;
        const FILE_FLAG_BACKUP_SEMANTICS: u32 = 0x0200_0000;
        options.access_mode(FILE_WRITE_ATTRIBUTES).custom_flags(FILE_FLAG_BACKUP_SEMANTICS);
    }
    #[cfg(not(windows))]
    options.read(true);
    options.open(path)?.set_modified(time)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lock_errors_are_windows_only() {
        let denied = || std::io::Error::from(ErrorKind::PermissionDenied);
        assert!(is_lock_error_on(true, &denied()));
        assert!(is_lock_error_on(true, &std::io::Error::from_raw_os_error(32)));
        assert!(is_lock_error_on(true, &std::io::Error::from_raw_os_error(33)));
        assert!(!is_lock_error_on(true, &std::io::Error::from(ErrorKind::NotFound)));
        assert!(!is_lock_error_on(false, &denied()));
    }

    #[test]
    fn remove_file_deletes_read_only_files_and_names_missing_ones() {
        let dir = tempfile::tempdir().expect("tempdir");
        let file = dir.path().join("hud.vpk");
        std::fs::write(&file, b"x").expect("write");
        let mut perms = std::fs::metadata(&file).expect("meta").permissions();
        perms.set_readonly(true);
        std::fs::set_permissions(&file, perms).expect("readonly");
        remove_file(&file).expect("read-only file is deleted");
        assert!(!file.exists());
        let err = remove_file(&file).expect_err("missing");
        assert!(err.to_string().contains("hud.vpk"), "{err}");
    }

    /// Takes this account's right to change `dir`, or gives it back.
    fn set_rights(dir: &Path, allowed: bool) {
        #[cfg(windows)]
        {
            let mut icacls = std::process::Command::new("icacls");
            icacls.arg(dir);
            match allowed {
                true => icacls.args(["/remove:d", "*S-1-1-0"]),
                false => icacls.args(["/deny", "*S-1-1-0:(OI)(CI)(WD,AD,DC,DE)"]),
            };
            assert!(icacls.output().expect("icacls").status.success());
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = if allowed { 0o755 } else { 0o555 };
            std::fs::set_permissions(dir, std::fs::Permissions::from_mode(mode)).expect("chmod");
        }
    }

    #[tokio::test]
    async fn a_folder_without_rights_is_named_and_not_called_in_use() {
        let dir = tempfile::tempdir().expect("tempdir");
        let custom = dir.path().join("custom");
        let staged = dir.path().join("staged");
        std::fs::create_dir_all(custom.join("titan-core")).expect("mkdir");
        std::fs::create_dir(&staged).expect("mkdir");
        check_access(&custom).await.expect("allowed");
        check_access(&custom.join("not/there")).await.expect("allowed");
        assert_eq!(std::fs::read_dir(&custom).expect("read").count(), 1, "nothing is left behind");

        set_rights(&custom, false);
        let started = std::time::Instant::now();
        let refused = [
            check_access(&custom).await.expect_err("check"),
            create_dir_all(&custom.join("titan-new")).await.expect_err("create"),
            rename_retry(&staged, &custom.join("titan-new")).expect_err("move in"),
            rename_retry(&custom.join("titan-core"), &dir.path().join("out")).expect_err("move out"),
        ];
        let took = started.elapsed();
        set_rights(&custom, true);
        for error in refused {
            assert_eq!(error.code(), "NO_ACCESS", "{error}");
            assert!(error.friendly().contains("the folder custom"), "{}", error.friendly());
        }
        assert!(took < Duration::from_secs(5), "waiting doesn't help: {took:?}");
        rename_retry(&staged, &custom.join("titan-new")).expect("allowed again");
    }

    #[cfg(windows)]
    #[test]
    fn a_file_in_use_is_still_called_in_use() {
        let dir = tempfile::tempdir().expect("tempdir");
        std::fs::create_dir(dir.path().join("hud")).expect("mkdir");
        std::fs::write(dir.path().join("hud/a.res"), "x").expect("write");
        let held = std::fs::File::open(dir.path().join("hud/a.res")).expect("open");
        let refused = std::fs::rename(dir.path().join("hud"), dir.path().join("gone")).expect_err("in use");
        let err = wrap("cannot move", &dir.path().join("hud"), refused);
        assert_eq!(err.code(), "IN_USE", "{err}");
        drop(held);
    }

    #[cfg(windows)]
    #[test]
    fn windows_sharing_violation_is_a_lock_error() {
        assert!(is_lock_error(&std::io::Error::from_raw_os_error(32)));
        let err = wrap("cannot move", Path::new(r"C:\tf\custom\x.part"), std::io::Error::from_raw_os_error(32));
        assert_eq!(err.code(), "IN_USE", "{err}");
    }

    #[test]
    fn rename_reports_the_path() {
        let dir = tempfile::tempdir().expect("tempdir");
        let missing = dir.path().join("missing");
        let err = rename_retry(&missing, &dir.path().join("x")).expect_err("missing source");
        assert_eq!(err.code(), "IO");
        assert!(err.to_string().contains("missing"), "{err}");
        std::fs::create_dir(dir.path().join("a")).expect("mkdir");
        rename_retry(&dir.path().join("a"), &dir.path().join("b")).expect("rename");
        assert!(dir.path().join("b").is_dir());
        remove_dir_if_exists(&dir.path().join("b")).expect("remove");
        remove_dir_if_exists(&dir.path().join("b")).expect("missing is fine");
        // Files too (download `.part` → destination), replacing the target.
        std::fs::write(dir.path().join("f.part"), b"new").expect("write");
        std::fs::write(dir.path().join("f"), b"old").expect("write");
        rename_retry(&dir.path().join("f.part"), &dir.path().join("f")).expect("rename file");
        assert_eq!(std::fs::read(dir.path().join("f")).expect("read"), b"new");
    }
}
