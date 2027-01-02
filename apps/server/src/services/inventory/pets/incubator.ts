// Special pet eggs (#5430). The player starts one: it leaves the inventory and
// is held by a row of its own, so nobody can trade, sell, gift or hatch it. An
// incubator egg is ready after its hours, a contract egg when its contract is
// finished (./incubator-ready). Then it comes back and hatches like any other
// egg, in one transaction: the change of the row's state lets it happen once.
// Taking it back loses the time and the progress. What the site shows is in
// ./incubator-views.
import type { HatchPetResponse } from "@hype/contracts/pets/api";
import type {
	StartEggResponse,
	TakeEggBackResponse,
} from "@hype/contracts/pets/incubator-api";
import {
	incubatedAt,
	SPECIAL_EGGS,
	specialEggOfItem,
} from "@hype/contracts/pets/special-eggs";
import { mongoose, PetIncubationModel } from "@hype/db";
import { isDuplicateKeyError } from "@hype/db/lib/errors";
import { withTransaction } from "@hype/db/lib/tx";

import {
	endHatchContract,
	startHatchContract,
	tellGameHatchChanged,
} from "../../game/challenges-contracts/hatch-contracts";
import { InventoryError, itemNotFound } from "../errors";
import { holdPet, returnHome } from "../item-gateway-trip";
import { type ClientSession, type Id, loadOwned, type Owner } from "../items";
import { assertNotWrapped } from "../wrapped";
import { hatchStarted } from "./hatch";
import { type IncubationRow, startedEggView } from "./incubator-views";

const busy = () =>
	new InventoryError(
		409,
		"INCUBATOR_BUSY",
		"You have started an egg of this kind already. Hatch it or take it back first."
	);

/** Start a special egg: one of each kind at a time. */
export async function startEgg(
	owner: Owner,
	eggId: Id,
	now = new Date()
): Promise<StartEggResponse> {
	const start = async (session: ClientSession): Promise<IncubationRow> => {
		const { steamId } = owner;
		const userId = new mongoose.Types.ObjectId(String(owner.userId));
		const { item, row } = await loadOwned(owner, eggId, session);
		const egg = specialEggOfItem(item);
		if (!egg) {
			throw new InventoryError(
				400,
				"NOT_A_SPECIAL_EGG",
				"Only incubator eggs and contract eggs can be started."
			);
		}
		assertNotWrapped(row, "started");
		const rules = SPECIAL_EGGS[egg];
		const { kind } = rules;
		if (
			await PetIncubationModel.exists({
				kind,
				state: "growing",
				userId,
			}).session(session)
		) {
			throw busy();
		}
		const started: IncubationRow = {
			_id: new mongoose.Types.ObjectId(),
			egg,
			itemId: item._id,
			kind,
			startedAt: now,
			...(rules.kind === "incubator"
				? { readyAt: incubatedAt(rules.hours, now) }
				: {
						readyAt: null,
						runId: await startHatchContract(
							{ steamId, userId },
							egg,
							now,
							session
						),
					}),
		};
		await PetIncubationModel.create(
			[{ ...started, state: "growing", steamId, userId }],
			{ session }
		);
		if (!(await holdPet("incubator", userId, row._id, started._id, session))) {
			throw itemNotFound();
		}
		return started;
	};
	let started: IncubationRow;
	try {
		started = await withTransaction(start);
	} catch (error) {
		// Two eggs were started at the same moment: the index keeps one.
		throw isDuplicateKeyError(error) ? busy() : error;
	}
	if (started.runId) {
		await tellGameHatchChanged(owner.steamId);
	}
	// After the commit: the view reads its contract outside the transaction.
	return { egg: await startedEggView(started, now) };
}

/** Why this egg does not hatch or come back, for the player. */
async function refusal(
	userId: Id,
	id: Id,
	session: ClientSession
): Promise<InventoryError> {
	const row = await PetIncubationModel.findOne(
		{ _id: id, userId },
		{ state: 1 },
		{ session }
	).lean();
	if (!row) {
		return itemNotFound();
	}
	if (row.state === "growing") {
		return new InventoryError(
			409,
			"EGG_NOT_READY",
			"This egg is not ready yet."
		);
	}
	return row.state === "hatched"
		? new InventoryError(409, "EGG_HATCHED", "This egg has hatched already.")
		: new InventoryError(
				409,
				"EGG_TAKEN_BACK",
				"You took this egg back already."
			);
}

/**
 * End a started egg once, with its contract if that still runs, and put it in
 * the inventory again: with the inventory id it had before. `stopped` tells
 * that its contract still ran.
 */
async function endStarted(
	userId: Id,
	id: Id,
	{
		now,
		only,
		state,
	}: {
		now: Date;
		only?: Record<string, unknown>;
		state: "hatched" | "stopped";
	},
	session: ClientSession
): Promise<{ eggId: mongoose.Types.ObjectId; stopped: boolean }> {
	const row = await PetIncubationModel.findOneAndUpdate(
		{ ...only, _id: id, state: "growing", userId },
		{ $set: { endedAt: now, state }, $unset: { runId: 1 } },
		// As it was before: with the run it may still have.
		{ returnDocument: "before", session }
	).lean<IncubationRow>();
	if (!row) {
		throw await refusal(userId, id, session);
	}
	if (row.runId) {
		await endHatchContract(row.runId, session);
	}
	const [home] = await returnHome("incubator", row._id, session);
	if (!home) {
		throw new Error("A started egg was not held");
	}
	return { eggId: home.inventoryId, stopped: Boolean(row.runId) };
}

/** Hatch a started egg that is ready. */
export async function hatchStartedEgg(
	owner: Owner,
	id: Id,
	now = new Date()
): Promise<HatchPetResponse> {
	return await withTransaction(async (session) => {
		const { eggId } = await endStarted(
			owner.userId,
			id,
			{ now, only: { readyAt: { $lte: now } }, state: "hatched" },
			session
		);
		return await hatchStarted(owner, eggId, session);
	});
}

/** Take a started egg back, ready or not: it starts from nothing next time. */
export async function takeEggBack(
	owner: Owner,
	id: Id,
	now = new Date()
): Promise<TakeEggBackResponse> {
	const { eggId, stopped } = await withTransaction((session) =>
		endStarted(owner.userId, id, { now, state: "stopped" }, session)
	);
	if (stopped) {
		await tellGameHatchChanged(owner.steamId);
	}
	return { eggId: String(eggId) };
}
