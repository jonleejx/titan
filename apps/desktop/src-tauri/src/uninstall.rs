//! The end of an uninstall (#3289): the uninstaller runs a copy of the launcher
//! (`windows/installer-hooks.nsh`), which offers to take Titan's packs out of
//! TF2. They can be 30 GB, and without the launcher nothing removes them.
//!
//! `--uninstalled <settings.json>` asks; `--yes` after it removes without a
//! question, for a silent uninstall with `/CLEANTF2`.

use std::ffi::OsString;
use std::path::{Path, PathBuf};

use crate::content::leave::{self, Left};
use crate::settings::Settings;
use crate::steam::running::tf2_running;
use crate::tf2;

const FLAG: &str = "--uninstalled";
const YES: &str = "--yes";

/// The settings file and whether the answer is yes already, when the
/// uninstaller started this.
fn order(mut args: impl Iterator<Item = OsString>) -> Option<(PathBuf, bool)> {
    if args.next()? != FLAG {
        return None;
    }
    let settings = PathBuf::from(args.next()?);
    Some((settings, args.any(|arg| arg == YES)))
}

/// True when this start was only for the uninstaller; its work is done then.
pub fn asked() -> bool {
    let Some((settings, sure)) = order(std::env::args_os().skip(1)) else { return false };
    clean(&settings, sure);
    true
}

/// "1 Titan pack" or "5 Titan packs", and what to call them after that.
fn packs(left: &Left) -> (String, &'static str) {
    match left.keys.len() {
        1 => ("1 Titan pack".into(), "it"),
        count => (format!("{count} Titan packs"), "them"),
    }
}

fn question(left: &Left) -> String {
    let (packs, them) = packs(left);
    let is = if them == "it" { "is" } else { "are" };
    let size = crate::friendly::size(left.bytes);
    format!(
        "{packs} {is} still in Team Fortress 2 ({size}).\n\nRemove {them} too? \
         Your settings and your own mods and HUDs stay."
    )
}

fn in_use(left: &Left) -> String {
    let (packs, them) = packs(left);
    format!(
        "{packs} couldn't be removed, because Team Fortress 2 or another program is using {them}.\n\n\
         Close TF2, then press Retry."
    )
}

fn clean(settings: &Path, sure: bool) {
    let settings = tauri::async_runtime::block_on(Settings::load(settings));
    let Ok(tf2) = tf2::resolve(settings.tf2_path.as_deref()) else { return };
    tauri::async_runtime::block_on(leave::sweep(&tf2));
    let mut left = leave::packs(&tf2);
    if left.keys.is_empty() || !(sure || ask(&question(&left), Answer::Yes)) {
        return;
    }
    loop {
        // Each pack that TF2 holds would be tried for 7 seconds.
        if tf2_running() != Some(true) {
            leave::remove(&tf2, &left.keys);
            left = leave::packs(&tf2);
        }
        if left.keys.is_empty() || sure || !ask(&in_use(&left), Answer::Retry) {
            break;
        }
    }
    // The folder that packs are moved to first.
    tauri::async_runtime::block_on(leave::sweep(&tf2));
}

/// The button that goes on.
#[derive(Clone, Copy)]
enum Answer {
    Yes,
    Retry,
}

#[cfg(windows)]
fn ask(text: &str, wanted: Answer) -> bool {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        MessageBoxW, IDRETRY, IDYES, MB_DEFBUTTON2, MB_ICONQUESTION, MB_ICONWARNING, MB_RETRYCANCEL, MB_SETFOREGROUND,
        MB_TOPMOST, MB_YESNO,
    };

    let wide = |s: &str| s.encode_utf16().chain(std::iter::once(0)).collect::<Vec<u16>>();
    let (text, title) = (wide(text), wide("Titan Launcher"));
    let (buttons, yes) = match wanted {
        Answer::Yes => (MB_YESNO | MB_ICONQUESTION | MB_DEFBUTTON2, IDYES),
        Answer::Retry => (MB_RETRYCANCEL | MB_ICONWARNING, IDRETRY),
    };
    // SAFETY: both strings end in a zero and outlive the call; no owner window.
    let pressed = unsafe {
        MessageBoxW(std::ptr::null_mut(), text.as_ptr(), title.as_ptr(), buttons | MB_SETFOREGROUND | MB_TOPMOST)
    };
    pressed == yes
}

/// Only Windows has an uninstaller that starts this.
#[cfg(not(windows))]
fn ask(text: &str, wanted: Answer) -> bool {
    let button = match wanted {
        Answer::Yes => YES,
        Answer::Retry => "again",
    };
    eprintln!("{text} ({button})");
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    fn order_of(args: &[&str]) -> Option<(PathBuf, bool)> {
        order(args.iter().map(OsString::from))
    }

    #[test]
    fn only_the_uninstaller_starts_it() {
        assert_eq!(order_of(&[]), None);
        assert_eq!(order_of(&["titan-desktop://auth?state=--uninstalled"]), None);
        assert_eq!(order_of(&[FLAG]), None, "no settings");
        assert_eq!(order_of(&[FLAG, "C:/s.json"]), Some((PathBuf::from("C:/s.json"), false)));
        assert_eq!(order_of(&[FLAG, "C:/s.json", YES]), Some((PathBuf::from("C:/s.json"), true)));
    }

    #[test]
    fn the_question_says_how_much_there_is() {
        let mut left = Left { keys: vec!["core".into()], bytes: 320 * 1024 * 1024 };
        assert!(question(&left).starts_with("1 Titan pack is still in Team Fortress 2 (320 MB)."));
        left.keys.push("maps-cp".into());
        assert!(question(&left).starts_with("2 Titan packs are still in Team Fortress 2 (320 MB)."));
        assert!(question(&left).contains("Remove them too?"));
        assert!(in_use(&left).starts_with("2 Titan packs couldn't be removed"));
    }
}
