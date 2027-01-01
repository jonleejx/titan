// The backup or restore of the custom folders that runs now. It goes on when
// the player leaves Installations or the window goes to the tray, so its
// progress is kept here for the whole app (#5651).
import { useSyncExternalStore } from "react";

import { formatBytes, formatNumber } from "./format";
import type { BackupInfo, BackupProgress, Commands } from "./types";

export type RestoreReport = Commands["restore_custom_backup"]["result"];

const SHOWN = 5;

/** `what` with the first few names, or nothing when there are none. */
function named(what: string, names: readonly string[]): string {
	if (names.length === 0) {
		return "";
	}
	const more = names.length - SHOWN;
	return ` ${what}: ${names.slice(0, SHOWN).join(", ")}${more > 0 ? ` and ${formatNumber(more)} more` : ""}.`;
}

export const backupText = (backup: BackupInfo) =>
	`Backup saved: ${backup.path} (${formatBytes(backup.size)}). Titan's own packs are left out, with any files you edited in them.${named("Also left out, because their names can't be restored", backup.leftOut)}${named("Not in the backup, because they could not be read", backup.unread)}`;

export const restoreText = ({ files, previous }: RestoreReport) =>
	`Restored ${formatNumber(files)} files${previous.length > 0 ? `. Previous folders kept in ${previous.join(" and ")}` : ""}`;

let run: BackupProgress | null = null;
/** An event is newer than what the page was told as it started. */
let heard = false;
const watchers = new Set<() => void>();

export function showBackup(progress: BackupProgress | null) {
	run = progress;
	heard = true;
	for (const notify of watchers) {
		notify();
	}
}

/** What ran when the page started. */
export function backupAtStart(progress: BackupProgress | null) {
	if (!heard) {
		showBackup(progress);
	}
}

const subscribe = (notify: () => void) => {
	watchers.add(notify);
	return () => {
		watchers.delete(notify);
	};
};

export const useBackupRun = () => useSyncExternalStore(subscribe, () => run);
