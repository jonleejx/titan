// The state of one pet stadium (#3613). Everything that changes one takes it
// first (`takeStadium`, whose write makes two changes at once go one after the
// other), then brings it up to date (`settleStadium`), and writes it at the end
// (`saveStadium`), all in one transaction.
import {
	STADIUM,
	STADIUM_HOUR_MS,
	type StadiumHolderKind,
	stadiumFood,
	stadiumLimits,
	stadiumPay,
} from "@hype/contracts/pets/stadiums";
import {
	type mongoose,
	PetStadiumDayModel,
	PetStadiumModel,
	PetStadiumReignModel,
} from "@hype/db";

import { InventoryError } from "../errors";
import { changePet } from "../item-gateway-pet";
import { returnHome } from "../item-gateway-trip";
import type { ClientSession, Id } from "../items";
import type { BredPetRow } from "./bred-pets";
import { tellHome } from "./stadium-notices";

type ObjectId = mongoose.Types.ObjectId;

/** A pet in a stadium. */
export interface StadiumPetRow extends BredPetRow {
	food: number;
	foodAt: Date;
	homeAt: Date;
	name: string;
	paidHours: number;
	placedAt: Date;
	stats: { attack: number; defence: number; health: number };
	userId: ObjectId;
}

export interface StadiumDoc {
	_id: ObjectId;
	barred: { holder: string; until: Date } | null;
	heldSince: Date | null;
	holder: string | null;
	map: string;
	pets: StadiumPetRow[];
	protectedUntil: Date | null;
	slot: number | null;
}

/** Who can hold a stadium: a guild, or a player on their own. */
export interface StadiumClaimant {
	guild: { _id: ObjectId; name: string } | null;
	key: string;
	kind: StadiumHolderKind;
	userId: ObjectId;
}

export const guildKey = (guildId: Id): string => `guild:${guildId}`;
export const playerKey = (userId: Id): string => `user:${userId}`;

/** The UTC day of a date, as the pay rows name it. */
export const payDay = (at: Date): string => at.toISOString().slice(0, 10);

export const foodOf = ({ food, foodAt }: StadiumPetRow, now: Date): number =>
	stadiumFood(food, foodAt, now);

/** Take the stadium of `map` for this transaction; null when it has none yet. */
export const takeStadium = (
	map: string,
	session: ClientSession
): Promise<StadiumDoc | null> =>
	PetStadiumModel.findOneAndUpdate(
		{ map },
		{ $inc: { rev: 1 } },
		{ returnDocument: "after", session }
	).lean<StadiumDoc>();

/** Add what a pet earned to its owner's day, up to what a day can bring. */
async function earn(
	userId: ObjectId,
	cents: number,
	now: Date,
	session: ClientSession
): Promise<void> {
	const day = payDay(now);
	const row = await PetStadiumDayModel.findOne(
		{ day, userId },
		{ cents: 1 },
		{
			session,
		}
	).lean<{ cents: number }>();
	const total = Math.min(STADIUM.dayCents, (row?.cents ?? 0) + cents);
	if (total !== row?.cents) {
		await PetStadiumDayModel.updateOne(
			{ day, userId },
			{ $set: { cents: total }, $setOnInsert: { open: true } },
			{ session, upsert: true }
		);
	}
}

/** Count the full hours a pet stayed that are not paid yet. */
async function payHours(
	pet: StadiumPetRow,
	now: Date,
	session: ClientSession
): Promise<void> {
	const until = Math.min(now.getTime(), pet.homeAt.getTime());
	const hours = Math.floor((until - pet.placedAt.getTime()) / STADIUM_HOUR_MS);
	if (hours > pet.paidHours) {
		await earn(pet.userId, stadiumPay(pet.paidHours, hours), now, session);
		pet.paidHours = hours;
	}
}

/** The pets of these owners go home, with the food they have left. */
export async function sendHome(
	stadium: StadiumDoc,
	leaves: (pet: StadiumPetRow) => boolean,
	now: Date,
	session: ClientSession
): Promise<StadiumPetRow[]> {
	const gone = stadium.pets.filter(leaves);
	for (const pet of gone) {
		const at = pet.homeAt < now ? pet.homeAt : now;
		// biome-ignore lint/performance/noAwaitInLoops: one transaction, one write at a time
		const home = await returnHome("stadium", stadium._id, session, pet.userId);
		for (const { inventoryId } of home) {
			// biome-ignore lint/performance/noAwaitInLoops: one transaction, one write at a time
			await changePet(
				inventoryId,
				pet.userId,
				{ food: foodOf(pet, at) },
				session
			);
		}
	}
	stadium.pets = stadium.pets.filter((pet) => !gone.includes(pet));
	if (stadium.holder && stadium.pets.length === 0) {
		await endReign(stadium, now, session);
	}
	return gone;
}

/** Nobody holds it any more. */
async function endReign(
	stadium: StadiumDoc,
	now: Date,
	session: ClientSession
): Promise<void> {
	await PetStadiumReignModel.updateOne(
		{ map: stadium.map, to: null },
		{ $set: { to: now } },
		{ session }
	);
	stadium.heldSince = null;
	stadium.holder = null;
	stadium.protectedUntil = null;
	stadium.slot = null;
}

/**
 * Bring a stadium up to `now`: count what its pets earned, and send those home
 * that have no food left or stayed long enough.
 */
export async function settleStadium(
	stadium: StadiumDoc,
	now: Date,
	session: ClientSession
): Promise<void> {
	for (const pet of stadium.pets) {
		// biome-ignore lint/performance/noAwaitInLoops: one transaction, one write at a time
		await payHours(pet, now, session);
	}
	const gone = await sendHome(
		stadium,
		(pet) => pet.homeAt <= now,
		now,
		session
	);
	await tellHome(gone, stadium.map, session);
}

const stadiumLimit = (most: number) =>
	new InventoryError(
		409,
		"STADIUM_LIMIT",
		`You hold ${most} stadiums already, and that is the most. Call your pets back from one first.`
	);

/** Give the empty stadium to `claimant`, who then puts a pet in. */
export async function startReign(
	stadium: StadiumDoc,
	{ guild, key, kind, userId }: StadiumClaimant,
	now: Date,
	session: ClientSession
): Promise<void> {
	const most = stadiumLimits(kind).stadiums;
	const held = await PetStadiumModel.find(
		{ holder: key },
		{ slot: 1 },
		{
			session,
		}
	).lean<{ slot: number }[]>();
	const taken = new Set(held.map((row) => row.slot));
	const slot = Array.from({ length: most }, (_, i) => i).find(
		(i) => !taken.has(i)
	);
	if (slot === undefined) {
		throw stadiumLimit(most);
	}
	stadium.heldSince = now;
	stadium.holder = key;
	stadium.slot = slot;
	stadium.protectedUntil = new Date(
		now.getTime() + STADIUM.protectedMinutes * 60_000
	);
	await PetStadiumReignModel.create(
		[
			{
				from: now,
				guildId: guild?._id ?? null,
				guildName: guild?.name ?? "",
				map: stadium.map,
				userId: guild ? null : userId,
			},
		],
		{ session }
	);
}

/** The next moment a pet earns something or goes home. */
const dueAtOf = (pets: readonly StadiumPetRow[]): Date | null =>
	pets.length === 0
		? null
		: new Date(
				Math.min(
					...pets.map(({ homeAt, paidHours, placedAt }) =>
						Math.min(
							homeAt.getTime(),
							placedAt.getTime() + (paidHours + 1) * STADIUM_HOUR_MS
						)
					)
				)
			);

export async function saveStadium(
	stadium: StadiumDoc,
	session: ClientSession
): Promise<void> {
	const { barred, heldSince, holder, pets, protectedUntil, slot } = stadium;
	await PetStadiumModel.updateOne(
		{ _id: stadium._id },
		{
			$set: {
				barred,
				dueAt: dueAtOf(pets),
				heldSince,
				holder,
				pets,
				protectedUntil,
				slot,
			},
		},
		{ session }
	);
}
