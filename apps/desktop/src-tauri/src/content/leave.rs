//! What Titan leaves in TF2 when the launcher is uninstalled (#3289): its packs,
//! which the player may keep, and the downloads and set-aside copies in
//! `tf/titan_staging`, which nothing would ever use again. The player's own
//! files, mods and HUDs, and what a restore set aside, are not touched.

use std::path::Path;

use super::auto_update::{left_beside, set_aside};
use super::disk::{take_off, PackPaths};
use super::manifest::{is_valid_key, PACK_PREFIX, STATE_FILE};
use super::mods;
use super::mods::gamebanana::record::id_of;
use crate::fsutil;
use crate::tf2::Tf2Install;

/// The Titan packs in a TF2, turned on or off.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct Left {
    pub keys: Vec<String>,
    pub bytes: u64,
}

fn size_of(dir: &Path) -> u64 {
    let files = walkdir::WalkDir::new(dir).follow_links(false).into_iter().filter_map(Result::ok);
    files.filter_map(|entry| entry.metadata().ok()).filter(std::fs::Metadata::is_file).map(|meta| meta.len()).sum()
}

/// Folders of `dir` with a record of an install. Titan's small mods are the
/// player's choice and stay, like any other mod.
fn packs_in(dir: &Path) -> Vec<String> {
    let Ok(entries) = std::fs::read_dir(dir) else { return Vec::new() };
    entries
        .filter_map(Result::ok)
        .filter(|entry| entry.path().join(STATE_FILE).is_file())
        .filter_map(|entry| Some(entry.file_name().to_str()?.strip_prefix(PACK_PREFIX)?.to_owned()))
        .filter(|key| is_valid_key(key) && mods::find(key).is_none())
        .collect()
}

/// The packs that are there now.
pub fn packs(tf2: &Tf2Install) -> Left {
    let mut left = Left::default();
    for dir in [tf2.custom_dir.clone(), tf2.disabled_dir()] {
        for key in packs_in(&dir) {
            left.bytes += size_of(&dir.join(format!("{PACK_PREFIX}{key}")));
            left.keys.push(key);
        }
    }
    left.keys.sort();
    left.keys.dedup();
    left
}

/// Takes these packs off. One with a file in use stays, whole.
pub fn remove(tf2: &Tf2Install, keys: &[String]) {
    for key in keys {
        if let Err(e) = take_off(tf2, key) {
            log::warn!("content {key}: still there: {e}");
        }
    }
}

/// Puts back packs whose update was stopped halfway, then drops what is left of
/// installs.
pub async fn sweep(tf2: &Tf2Install) {
    let staging = tf2.packs_staging_dir();
    let mut keys = set_aside(&staging);
    for dir in [tf2.custom_dir.clone(), tf2.disabled_dir()] {
        keys.extend(left_beside(&dir));
    }
    for key in keys {
        let paths = PackPaths::new(tf2, &key);
        // The only copy of a pack: it stays when it can't go back.
        if paths.recover().await.is_ok() && paths.current().0.is_dir() {
            drop_left(&paths.old);
        }
    }
    for entry in std::fs::read_dir(&staging).into_iter().flatten().filter_map(Result::ok) {
        let name = entry.file_name();
        if name.to_str().is_some_and(|key| is_valid_key(key) && id_of(key).is_none()) {
            drop_left(&entry.path());
        }
    }
    drop_left(&tf2.staging_dir().join("deleted"));
    // Only succeeds when empty.
    for dir in [staging, tf2.staging_dir(), tf2.disabled_dir()] {
        let _ = std::fs::remove_dir(dir);
    }
}

fn drop_left(path: &Path) {
    if let Err(e) = fsutil::clear(path) {
        log::warn!("{} is still there: {e}", path.display());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn game(dir: &Path) -> Tf2Install {
        let tf = dir.join("tf");
        Tf2Install {
            game_dir: dir.to_path_buf(),
            custom_dir: tf.join("custom"),
            tf_dir: tf,
            patch_version: None,
            source: "manual",
        }
    }

    fn write(path: &Path, text: &str) {
        std::fs::create_dir_all(path.parent().expect("parent")).expect("mkdir");
        std::fs::write(path, text).expect("write");
    }

    #[tokio::test]
    async fn packs_go_and_everything_of_the_player_stays() {
        let dir = tempfile::tempdir().expect("tempdir");
        let tf2 = game(dir.path());
        let (custom, disabled, staging) = (tf2.custom_dir.clone(), tf2.disabled_dir(), tf2.packs_staging_dir());
        for pack in [custom.join("titan-core"), disabled.join("titan-maps-cp")] {
            write(&pack.join(STATE_FILE), "{}");
            write(&pack.join("maps/a.bsp"), "12345678");
        }
        // Interrupted between two renames: only the set-aside copy is left.
        write(&staging.join("mode-ff2.old").join(STATE_FILE), "{}");
        let own = [
            custom.join("my hud/info.vdf"),
            custom.join("titan-notes/readme.txt"),
            custom.join("titan-mvm-upgrades").join(STATE_FILE),
            custom.join("gamebanana-5/.gamebanana.json"),
            staging.join("gamebanana-5.old/a.vpk"),
            tf2.pre_restore_dir().join("1/custom/a.vpk"),
        ];
        for file in &own {
            write(file, "mine");
        }
        write(&staging.join("maps-ma/maps/b.bsp.part"), "half");
        write(&tf2.staging_dir().join("deleted/titan-old/a.vpk"), "gone");

        sweep(&tf2).await;
        assert!(!staging.join("maps-ma").exists() && !tf2.staging_dir().join("deleted").exists());
        let left = packs(&tf2);
        assert_eq!(left.keys, ["core", "maps-cp", "mode-ff2"]);
        assert_eq!(left.bytes, 3 * 2 + 2 * 8);

        remove(&tf2, &left.keys);
        assert_eq!(packs(&tf2), Left::default());
        for file in &own {
            assert!(file.is_file(), "{}", file.display());
        }
    }

    #[tokio::test]
    async fn an_empty_staging_folder_goes() {
        let dir = tempfile::tempdir().expect("tempdir");
        let tf2 = game(dir.path());
        write(&tf2.packs_staging_dir().join("core/a.part"), "half");
        sweep(&tf2).await;
        assert!(!tf2.staging_dir().exists() && tf2.tf_dir.is_dir());
        assert_eq!(packs(&tf2), Left::default());
    }
}
