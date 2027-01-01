// The row that holds a player's farm perks (#1754). Every write locks it
// first, so a purchase, the time used in game and a trade bot order never
// overwrite each other. Used by ./perks.ts and services/tradebot/farm-time.ts.
import { FarmPerkTimeModel } from "@hype/db";
import {
	FARM_ALL_PERKS,
	FARM_PERKS,
	FARM_POOLS,
	type FarmPool,
} from "@hype/game-contract";

import type { Player } from "../casino/common";
import type { EventCtx } from "../core/registry";
import type { ObjectId } from "../core/types";
import type { TargetTime } from "./perks-rules";

const DEFAULT_RATE = 5;

export interface PerkRow extends TargetTime {
	mask: number;
	rate: number;
	/** A plain object: the rows are read lean. */
	seconds: Partial<Record<FarmPool, number>>;
	setAt: Date | null;
	/** Kills of our own target. */
	targetKills: number;
}

export const EMPTY_PERKS: PerkRow = {
	earnDay: "",
	earnedSeconds: 0,
	mask: 0,
	rate: DEFAULT_RATE,
	seconds: {},
	setAt: null,
	targetKills: 0,
	targetSeconds: 0,
};

type Session = EventCtx["session"];

export const isPool = (id: string): id is FarmPool =>
	(FARM_POOLS as readonly string[]).includes(id);

/** The bits that new time switches on: its perk, or all of them. */
const bitsOf = (pool: FarmPool): number =>
	pool === "all" ? FARM_ALL_PERKS : 2 ** FARM_PERKS.indexOf(pool);

/** The player's row, created on first use and locked for this transaction. */
export async function lockPerks(
	player: Player,
	session: Session
): Promise<PerkRow> {
	const row = await FarmPerkTimeModel.findOneAndUpdate(
		{ userId: player.userId },
		{
			$inc: { v: 1 },
			$setOnInsert: { steamId: player.steamId, userId: player.userId },
		},
		{ returnDocument: "after", session, upsert: true }
	).lean<PerkRow>();
	return { ...EMPTY_PERKS, ...row };
}

export async function savePerks(
	userId: ObjectId,
	fields: Partial<PerkRow>,
	session: Session
): Promise<void> {
	const set: Record<string, unknown> = { ...fields };
	await FarmPerkTimeModel.updateOne({ userId }, { $set: set }, { session });
}

/** Add seconds to a locked row and switch the perk on. */
export async function addPerkTime(
	player: Player,
	row: PerkRow,
	pool: FarmPool,
	seconds: number,
	session: Session
): Promise<PerkRow> {
	const change = {
		// biome-ignore lint/suspicious/noBitwiseOperators: a set of perks
		mask: row.mask | bitsOf(pool),
		seconds: { ...row.seconds, [pool]: (row.seconds[pool] ?? 0) + seconds },
	};
	await savePerks(player.userId, change, session);
	return { ...row, ...change };
}

/** Take seconds back, down to 0. Returns how many there were to take. */
export async function takePerkTime(
	player: Player,
	pool: FarmPool,
	seconds: number,
	session: Session
): Promise<number> {
	const row = await lockPerks(player, session);
	const before = row.seconds[pool] ?? 0;
	const taken = Math.min(before, Math.max(0, seconds));
	await savePerks(
		player.userId,
		{ seconds: { ...row.seconds, [pool]: before - taken } },
		session
	);
	return taken;
}
