use super::*;

/// A player with a HUD, an installed pack and a turned-off HUD, and a backup
/// with other files that is unpacked and about to be swapped in.
struct Player {
    _dir: tempfile::TempDir,
    tf2: Tf2Install,
    journal: Journal,
}

fn put(path: &Path, text: &str) {
    std::fs::create_dir_all(path.parent().expect("parent")).expect("mkdir");
    std::fs::write(path, text).expect("write");
}

fn text(path: &Path) -> String {
    std::fs::read_to_string(path).unwrap_or_default()
}

impl Player {
    fn new() -> Self {
        let dir = tempfile::tempdir().expect("tempdir");
        let tf = dir.path().join("tf");
        let tf2 = Tf2Install {
            game_dir: dir.path().to_path_buf(),
            custom_dir: tf.join("custom"),
            tf_dir: tf,
            patch_version: None,
            source: "manual",
        };
        let (custom, disabled) = (tf2.custom_dir.clone(), tf2.disabled_dir());
        put(&custom.join("hud/a.res"), "old");
        put(&custom.join("titan-core/a.vtf"), "pack");
        put(&disabled.join("off/a.res"), "old");
        let staging = tf2.restore_staging_dir().join("1");
        put(&staging.join("custom/hud/a.res"), "new");
        put(&staging.join("custom_disabled/off/a.res"), "new");
        let previous = tf2.pre_restore_dir().join("1");
        std::fs::create_dir_all(&previous).expect("mkdir");
        let moves = vec![
            (custom.join("titan-core"), staging.join("custom").join("titan-core")),
            (custom.clone(), previous.join("custom")),
            (staging.join("custom"), custom),
            (disabled.clone(), previous.join("custom_disabled")),
            (staging.join("custom_disabled"), disabled),
        ];
        let journal = Journal { moves, staging: vec![staging], previous: vec![previous], used: false };
        Self { _dir: dir, tf2, journal }
    }

    /// Makes only the first `count` moves, as when the PC loses power.
    fn cut_off_after(&self, count: usize) {
        self.journal.write(&self.tf2).expect("note");
        for (from, to) in &self.journal.moves[..count] {
            std::fs::rename(from, to).expect("rename");
        }
    }

    fn previous(&self) -> &Path {
        &self.journal.previous[0]
    }

    /// The HUD, the pack and the turned-off HUD.
    fn has(&self) -> [String; 3] {
        let custom = &self.tf2.custom_dir;
        let off = self.tf2.disabled_dir().join("off/a.res");
        [text(&custom.join("hud/a.res")), text(&custom.join("titan-core/a.vtf")), text(&off)]
    }

    fn has_note(&self) -> bool {
        exists(&Journal::path(&self.tf2))
    }
}

#[test]
fn a_restore_cut_off_anywhere_is_put_back() {
    let all = Player::new().journal.moves.len();
    for count in 0..all {
        let player = Player::new();
        player.cut_off_after(count);
        put_right(&player.tf2).expect("put right");
        assert_eq!(player.has(), ["old", "pack", "old"], "after {count} moves");
        assert!(!player.has_note());
        assert!(!exists(&player.journal.staging[0]), "after {count} moves");
        // What had been in use is kept, the rest takes no space.
        let kept = player.previous().join(UNFINISHED).join("custom/hud/a.res");
        assert_eq!(text(&kept), if count > 2 { "new" } else { "" }, "after {count} moves");
        assert_eq!(exists(player.previous()), count > 2, "after {count} moves");
    }
}

#[test]
fn a_restore_that_was_done_stays() {
    let player = Player::new();
    player.cut_off_after(player.journal.moves.len());
    put_right(&player.tf2).expect("put right");
    assert_eq!(player.has(), ["new", "pack", "new"]);
    assert_eq!(text(&player.previous().join("custom/hud/a.res")), "old");
    assert!(!player.has_note() && !exists(&player.journal.staging[0]));
}

/// TF2 and Steam make `tf/custom` when it is missing.
#[test]
fn a_custom_folder_that_was_made_anew_is_kept() {
    for file in [None, Some("mine.vpk")] {
        let player = Player::new();
        player.cut_off_after(2);
        std::fs::create_dir(&player.tf2.custom_dir).expect("mkdir");
        if let Some(name) = file {
            put(&player.tf2.custom_dir.join(name), "since");
        }
        put_right(&player.tf2).expect("put right");
        assert_eq!(player.has(), ["old", "pack", "old"]);
        let aside = player.previous().join("custom-since");
        assert_eq!(text(&aside.join("mine.vpk")), if file.is_some() { "since" } else { "" });
        assert_eq!(exists(&aside), file.is_some());
    }
}

/// Then the restored files are the only ones left.
#[test]
fn old_folders_the_player_deleted_do_not_take_the_new_ones_along() {
    let player = Player::new();
    player.cut_off_after(3);
    std::fs::remove_dir_all(player.previous()).expect("remove");
    put_right(&player.tf2).expect("put right");
    assert_eq!(player.has(), ["new", "pack", "old"]);
    assert!(!player.has_note());
}

/// What the player put with the restored files outlives a try that stopped
/// after those were taken back: at the pack, or at the folder that keeps them.
#[test]
fn files_added_to_the_restored_ones_are_kept_by_a_second_try() {
    for name in ["titan-core-since", UNFINISHED] {
        let player = Player::new();
        player.cut_off_after(3);
        put(&player.tf2.custom_dir.join("mine.vpk"), "since");
        // In the pack's place, so it has to be set aside.
        put(&player.previous().join("custom/titan-core/b.vtf"), "other");
        let taken: Vec<_> =
            (1..100).map(|n| if n == 1 { name.to_owned() } else { format!("{name}-{n}") }).map(|n| player.previous().join(n)).collect();
        taken.iter().for_each(|path| put(path, "in the way"));
        put_right(&player.tf2).expect_err("no name is free");
        assert!(player.has_note());
        taken.iter().for_each(|path| std::fs::remove_file(path).expect("remove"));
        put_right(&player.tf2).expect("put right");
        assert_eq!(player.has(), ["old", "pack", "old"], "{name}");
        let kept = player.previous().join(UNFINISHED).join("custom");
        assert_eq!([text(&kept.join("mine.vpk")), text(&kept.join("hud/a.res"))], ["since", "new"], "{name}");
        assert!(!player.has_note() && !exists(&player.journal.staging[0]));
    }
}

/// Windows moves no folder with an open file in it: the one in use, then the
/// old one.
#[cfg(windows)]
#[test]
fn a_move_back_that_fails_is_tried_again() {
    for in_use in [true, false] {
        let player = Player::new();
        player.cut_off_after(3);
        put(&player.tf2.custom_dir.join("mine.vpk"), "since");
        let held = if in_use { player.tf2.custom_dir.clone() } else { player.previous().join("custom") };
        let open = std::fs::File::open(held.join("hud/a.res")).expect("open");
        put_right(&player.tf2).expect_err("a file is open");
        assert!(player.has_note());
        if in_use {
            assert_eq!(player.has(), ["new", "pack", "old"], "nothing is lost meanwhile");
        }
        drop(open);
        put_right(&player.tf2).expect("put right");
        assert_eq!(player.has(), ["old", "pack", "old"]);
        assert_eq!(text(&player.previous().join(UNFINISHED).join("custom/mine.vpk")), "since");
        assert!(!player.has_note() && !exists(&player.journal.staging[0]));
    }
}

#[test]
fn a_note_that_names_other_folders_moves_nothing() {
    let player = Player::new();
    let other = player.tf2.tf_dir.join("maps");
    put(&other.join("a.bsp"), "map");
    // The same folders of another install.
    let foreign = player.tf2.game_dir.join("other/titan_staging/restore/1");
    put(&foreign.join("custom/a.res"), "theirs");
    let [staging, previous] = [&player.journal.staging[0], &player.journal.previous[0]];
    let up = previous.join("..").join("..").join("..").join("maps");
    let bad = [
        Journal { moves: vec![(other.clone(), previous.join("custom"))], ..player.journal.clone() },
        Journal { moves: vec![(up, player.tf2.custom_dir.clone())], ..player.journal.clone() },
        Journal { staging: vec![other.clone()], ..player.journal.clone() },
        Journal { moves: vec![(staging.join("custom"), other.clone())], ..player.journal.clone() },
        Journal { previous: Vec::new(), ..player.journal.clone() },
        Journal { moves: Vec::new(), staging: vec![foreign.clone()], ..player.journal.clone() },
    ];
    for journal in bad {
        journal.write(&player.tf2).expect("note");
        put_right(&player.tf2).expect("put right");
        assert!(!player.has_note());
        assert_eq!(player.has(), ["old", "pack", "old"]);
        assert_eq!(text(&other.join("a.bsp")), "map");
        assert_eq!(text(&foreign.join("custom/a.res")), "theirs");
    }
    put(&Journal::path(&player.tf2), "{\"moves\": [");
    put_right(&player.tf2).expect("put right");
    assert!(!player.has_note());
}

#[tokio::test]
async fn it_waits_while_tf2_is_open() {
    let player = Player::new();
    player.cut_off_after(2);
    let settings = player.tf2.game_dir.join("settings.json");
    let state = AppState::new(crate::settings::Settings::default(), settings).expect("state");
    recover(&state, &player.tf2, || Some(true)).await.expect_err("TF2 is open");
    assert!(player.has_note());
    recover(&state, &player.tf2, || Some(false)).await.expect("recover");
    assert_eq!(player.has(), ["old", "pack", "old"]);
    recover(&state, &player.tf2, || Some(true)).await.expect("nothing to do");
}
