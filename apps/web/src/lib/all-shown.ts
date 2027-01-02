interface PlayerRow {
	/** `null` for a SteamID with no site profile: the row has the SteamID. */
	player: { steamId: string } | null;
	steamId?: string;
}

const idOf = (row: PlayerRow) => row.player?.steamId ?? row.steamId;

/**
 * Whether every row of an "Around you" table is on the board beside it
 * already: a second table of the same players says nothing new. True for no
 * rows too.
 */
export function allShown(
	around: readonly PlayerRow[],
	board: readonly PlayerRow[]
): boolean {
	const shown = new Set(board.map(idOf));
	return around.every((row) => shown.has(idOf(row)));
}
