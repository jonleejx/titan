use super::*;
use crate::content::listing::local_info;

const LIMIT: Duration = Duration::from_secs(30);

/// A pack folder with three files, and its record.
fn pack(dir: &Path) -> Vec<LocalFile> {
    let files = [("maps/cp_a.bsp", "map"), ("models/CoF/a.mdl", "model"), ("sound/sound.cache", "cache")];
    files
        .into_iter()
        .map(|(path, text)| {
            let full = dir.join(path);
            std::fs::create_dir_all(full.parent().expect("parent")).expect("mkdir");
            std::fs::write(full, text).expect("write");
            LocalFile { path: path.into(), size: text.len() as u64, sha256: "a".repeat(64) }
        })
        .collect()
}

fn found(dir: &Path, files: Option<&[LocalFile]>) -> bool {
    look(vec![("core".into(), dir.to_path_buf(), files.map(<[_]>::to_vec))], LIMIT).contains("core")
}

#[test]
fn finds_a_file_that_is_gone_or_cut() {
    let dir = tempfile::tempdir().expect("tempdir");
    let files = pack(dir.path());
    assert!(!found(dir.path(), Some(&files)));
    // TF2 writes these anew.
    std::fs::write(dir.path().join("sound/sound.cache"), "another one").expect("write");
    assert!(!found(dir.path(), Some(&files)));

    std::fs::write(dir.path().join("maps/cp_a.bsp"), "m").expect("write");
    assert!(found(dir.path(), Some(&files)), "cut");
    std::fs::write(dir.path().join("maps/cp_a.bsp"), "map").expect("write");
    assert!(!found(dir.path(), Some(&files)));
    std::fs::remove_dir_all(dir.path().join("models")).expect("remove");
    assert!(found(dir.path(), Some(&files)), "gone");
    let left: Vec<_> = whole(dir.path(), &files).into_iter().map(|file| file.path).collect();
    assert_eq!(left, ["maps/cp_a.bsp"], "the rest is fetched");
}

#[cfg(windows)]
#[test]
fn a_folder_spelled_another_way_is_not_damage() {
    let dir = tempfile::tempdir().expect("tempdir");
    let mut files = pack(dir.path());
    files[1].path = "models/cof/A.mdl".into();
    assert!(!found(dir.path(), Some(&files)));
}

#[test]
fn a_pack_without_a_record_is_found_by_its_files() {
    let dir = tempfile::tempdir().expect("tempdir");
    assert!(!found(&dir.path().join("missing"), None));
    std::fs::write(dir.path().join(STATE_FILE), "{").expect("write");
    std::fs::write(dir.path().join("sound.cache"), "x").expect("write");
    assert!(!found(dir.path(), None), "nothing of the pack is left");
    pack(dir.path());
    assert!(found(dir.path(), None));
}

#[test]
fn a_slow_drive_calls_nothing_damaged() {
    let dir = tempfile::tempdir().expect("tempdir");
    let files = pack(dir.path());
    std::fs::remove_file(dir.path().join("maps/cp_a.bsp")).expect("remove");
    let packs = vec![("core".into(), dir.path().to_path_buf(), Some(files))];
    assert!(look(packs, Duration::ZERO).is_empty());
}

#[test]
fn tells_a_repair_from_an_update() {
    let summary: PackSummary = serde_json::from_value(serde_json::json!({
        "key": "core", "name": "Core", "description": "", "version": "2", "treeHash": "new",
        "totalSize": 1, "fileCount": 1, "publishedAt": ""
    }))
    .expect("summary");
    let local = |tree: &str| LocalPack {
        key: "core".into(),
        name: "Core".into(),
        version: "1".into(),
        tree_hash: tree.into(),
        installed_at: 0,
        files: Vec::new(),
    };
    let view = |local: Option<LocalPack>, status| PackView {
        key: "core".into(),
        name: "Core".into(),
        description: String::new(),
        remote: Some(summary.clone()),
        local: local.as_ref().map(local_info),
        status,
        busy: false,
        target: PackTarget::Tf,
        folder: None,
    };
    assert!(is_repair(&view(Some(local("new")), PackStatus::Outdated)));
    assert!(is_repair(&view(None, PackStatus::Outdated)), "no record");
    assert!(!is_repair(&view(Some(local("old")), PackStatus::Outdated)), "a new version");
    assert!(!is_repair(&view(Some(local("new")), PackStatus::Installed)));
}
