// Pet eggs found while playing (#2001): a roll of its own on top of what
// already drops, so nothing drops less than before. How often, and which egg:
// @hype/contracts/pets/egg-drops. One daily limit covers every source, and an
// egg is only given for play that our own servers report.
//
// Special eggs (#5430) have a roll and a daily limit of their own, so the other
// eggs come as often as before.
//
// To count them: events with `extra.petEggs`.
import {
	EGG_DROPS,
	EGG_PLAY_MINUTES,
	type EggSource,
	PET_EGGS_PER_DAY,
	SPECIAL_EGG_RARER,
	SPECIAL_EGG_WEIGHTS,
	SPECIAL_EGGS_PER_DAY,
} from "@hype/contracts/pets/egg-drops";
import {
	PET_EGG_KEYS,
	type PetEggKey,
	petEggFunction,
} from "@hype/contracts/pets/eggs";
import {
	SPECIAL_EGG_KEYS,
	type SpecialEggKey,
	specialEggFunction,
} from "@hype/contracts/pets/special-eggs";
import {
	GamePlayerStateModel,
	type mongoose,
	ProfileModel,
	StoreItemModel,
} from "@hype/db";
import { pickWeighted, randomInt } from "@hype/db/lib/fair";
import { ITEMS_EGG_FOUND_NOTICE } from "@hype/game-contract";

import { activeSecondsOf } from "../../welcome-boost/start";
import { playPaysNothing } from "../core/idle-server";
import type { EventCtx } from "../core/registry";
import type { ObjectId } from "../core/types";
import type { PlaytimeCount, PlaytimePay } from "../players-chat/playtime";
import { utcDayKey } from "./clock";
import { isLucky } from "./pet-luck";
import { petTenths } from "./pet-perks";
import { countPlay } from "./play-clock";

const PLAY_SECONDS = EGG_PLAY_MINUTES * 60;

interface EggAccrual {
	/** The UTC day of `petEggs`. */
	petEggDay?: string;
	/** Eggs found on that day. */
	petEggs?: number;
	/** The UTC day of `specialEggs`. */
	specialEggDay?: string;
	/** Special eggs found on that day. */
	specialEggs?: number;
}

/** A daily limit: where it is counted, and how many. */
interface DayLimit {
	count: "petEggs" | "specialEggs";
	day: "petEggDay" | "specialEggDay";
	max: number;
}

const EGGS_A_DAY: DayLimit = {
	count: "petEggs",
	day: "petEggDay",
	max: PET_EGGS_PER_DAY,
};
const SPECIAL_A_DAY: DayLimit = {
	count: "specialEggs",
	day: "specialEggDay",
	max: SPECIAL_EGGS_PER_DAY,
};

export interface FoundEgg {
	itemId: ObjectId;
	key: PetEggKey | SpecialEggKey;
	name: string;
	quality: string;
}

/** What decides a drop; tests give their own. */
export interface EggDraws {
	/** Which egg. */
	pick: (source: EggSource) => PetEggKey;
	roll: (min: number, max: number) => number;
	/** Those of the special eggs; a test without them finds none. */
	special?: SpecialEggDraws;
}

export interface SpecialEggDraws {
	pick: (source: EggSource) => SpecialEggKey;
	roll: (min: number, max: number) => number;
}

const SPECIAL_DRAWS: SpecialEggDraws = {
	pick: (source) =>
		pickWeighted(SPECIAL_EGG_KEYS, (key) => SPECIAL_EGG_WEIGHTS[source][key]),
	roll: randomInt,
};

const DRAWS: EggDraws = {
	pick: (source) =>
		pickWeighted(PET_EGG_KEYS, (key) => EGG_DROPS[source].weights[key]),
	roll: randomInt,
	special: SPECIAL_DRAWS,
};

async function accrualOf(
	steamId: string,
	session: mongoose.ClientSession
): Promise<EggAccrual> {
	const state = await GamePlayerStateModel.findOne(
		{ steamId },
		{ accrual: 1 },
		{ session }
	).lean<{ accrual?: EggAccrual }>();
	return state?.accrual ?? {};
}

/** Take one of today's eggs; false when the player found all of them. */
async function claimToday(
	steamId: string,
	{ count, day: dayField, max }: DayLimit,
	at: Date,
	session: mongoose.ClientSession
): Promise<boolean> {
	const day = utcDayKey(at);
	const accrual = await accrualOf(steamId, session);
	const found = accrual[dayField] === day ? (accrual[count] ?? 0) : 0;
	if (found >= max) {
		return false;
	}
	await GamePlayerStateModel.updateOne(
		{ steamId },
		{
			$set: {
				[`accrual.${dayField}`]: day,
				[`accrual.${count}`]: found + 1,
			},
			$setOnInsert: { steamId },
		},
		{ session, upsert: true }
	);
	return true;
}

/** The egg with this `function`, when it can drop and today has room for it. */
async function takeEgg(
	steamId: string,
	egg: { fn: string; key: FoundEgg["key"]; limit: DayLimit },
	{ at, session }: { at: Date; session: mongoose.ClientSession }
): Promise<FoundEgg | null> {
	const item = await StoreItemModel.findOne(
		{ function: egg.fn, retiredAt: null },
		{ name: 1, quality: 1 },
		{ session }
	).lean();
	if (!(item && (await claimToday(steamId, egg.limit, at, session)))) {
		return null;
	}
	return {
		itemId: item._id,
		key: egg.key,
		name: item.name,
		quality: item.quality ?? "Common",
	};
}

/**
 * The egg one player finds, if any. `luck` is asked only when the first roll
 * fails. The caller gives the egg, in the same transaction. Null too while the
 * catalogue does not have the egg.
 */
export async function rollEgg(
	player: { luck?: () => Promise<number>; steamId: string },
	source: EggSource,
	when: { at: Date; session: mongoose.ClientSession },
	draws: EggDraws = DRAWS
): Promise<FoundEgg | null> {
	const { oneIn } = EGG_DROPS[source];
	const hit = () => draws.roll(0, oneIn) === 0;
	const lucky = async () =>
		isLucky((await player.luck?.()) ?? 0, draws.roll) && hit();
	if (!(hit() || (await lucky()))) {
		return null;
	}
	const key = draws.pick(source);
	return await takeEgg(
		player.steamId,
		{ fn: petEggFunction(key), key, limit: EGGS_A_DAY },
		when
	);
}

/**
 * The special egg (#5430) one player finds on top of that, if any. The luck of
 * a pet does not count for it. The caller gives the egg, as for `rollEgg`.
 */
export async function rollSpecialEgg(
	steamId: string,
	source: EggSource,
	when: { at: Date; session: mongoose.ClientSession },
	draws: SpecialEggDraws = SPECIAL_DRAWS
): Promise<FoundEgg | null> {
	if (draws.roll(0, EGG_DROPS[source].oneIn * SPECIAL_EGG_RARER) !== 0) {
		return null;
	}
	const key = draws.pick(source);
	return await takeEgg(
		steamId,
		{ fn: specialEggFunction(key), key, limit: SPECIAL_A_DAY },
		when
	);
}

/** Puts a found egg in the inventory, and the game hears of it. */
async function giveEgg(
	ctx: EventCtx,
	{ steamId, userId }: { steamId: string; userId: ObjectId },
	source: EggSource,
	egg: FoundEgg
): Promise<void> {
	await ctx.rewards.grant(
		userId,
		[
			{
				// The chat line is not the new items window: that still shows it.
				found: { method: "drop", untold: true },
				itemRef: String(egg.itemId),
				kind: "item",
				qty: 1,
			},
		],
		{ reason: "loot:petEgg" }
	);
	ctx.notice(steamId, ITEMS_EGG_FOUND_NOTICE, {
		name: egg.name,
		quality: egg.quality,
		source,
	});
}

/** One player's chances: an egg, and a special egg on top. */
async function dropTo(
	ctx: EventCtx,
	source: EggSource,
	steamId: string,
	draws: EggDraws
): Promise<FoundEgg[]> {
	const { receivedAt: at, session } = ctx;
	const profile = await ProfileModel.findOne(
		{ steamId },
		{ userId: 1 },
		{ session }
	).lean<{ userId?: ObjectId }>();
	const userId = profile?.userId;
	if (!userId) {
		return [];
	}
	const egg = await rollEgg(
		{ luck: () => petTenths(ctx, userId, "luck"), steamId },
		source,
		{ at, session },
		draws
	);
	if (egg) {
		await giveEgg(ctx, { steamId, userId }, source, egg);
	}
	const special =
		draws.special &&
		(await rollSpecialEgg(steamId, source, { at, session }, draws.special));
	if (special) {
		await giveEgg(ctx, { steamId, userId }, source, special);
	}
	return [egg, special].flatMap((found) => found ?? []);
}

/**
 * One chance of an egg, and one of a special egg, for each of these players.
 * The game tells the player, and everyone on the server about the rarest ones
 * (titan-players/eggs.sp).
 */
export async function dropEggs(
	ctx: EventCtx,
	source: EggSource,
	steamIds: Iterable<string>,
	draws: EggDraws = DRAWS
): Promise<(FoundEgg & { steamId: string })[]> {
	const drops: (FoundEgg & { steamId: string })[] = [];
	if (ctx.server.trust !== "official" || playPaysNothing(ctx.server)) {
		return drops;
	}
	for (const steamId of new Set(steamIds)) {
		// biome-ignore lint/performance/noAwaitInLoops: grants are ordered inside one transaction
		const found = await dropTo(ctx, source, steamId, draws);
		drops.push(...found.map((egg) => ({ ...egg, steamId })));
	}
	if (drops.length > 0) {
		ctx.audit({
			petEggs: drops.map(({ key, steamId }) => ({ key, source, steamId })),
		});
	}
	return drops;
}

/**
 * Playtime listener: one chance for every EGG_PLAY_MINUTES of active play. It
 * counts the seconds, and returns the chance when one is due.
 */
export async function countEggPlay(
	ctx: EventCtx,
	{ afk, state, team, window }: PlaytimeCount,
	draws: EggDraws = DRAWS
): Promise<PlaytimePay | undefined> {
	const { steamId, userId } = ctx;
	const active = activeSecondsOf({ ...team, afk });
	if (
		!(steamId && userId && active > 0) ||
		ctx.server.trust !== "official" ||
		playPaysNothing(ctx.server)
	) {
		return;
	}
	const { petEggSec = 0, petEggUntil = 0 } = (await state.load()).accrual;
	const clock = countPlay(
		{ seconds: petEggSec, until: petEggUntil },
		{ active, now: ctx.occurredAt, window }
	);
	// One chance per report: what is left over counts for the next one.
	const due = clock.seconds >= PLAY_SECONDS;
	state.setAccrual({
		petEggSec: due ? clock.seconds - PLAY_SECONDS : clock.seconds,
		petEggUntil: clock.until,
	});
	if (!due) {
		return;
	}
	return async () => {
		await dropEggs(ctx, "play", [steamId], draws);
	};
}
