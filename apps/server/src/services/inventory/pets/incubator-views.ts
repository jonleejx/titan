// What the site shows of the incubator (#5430): the special eggs a player
// started, those that wait, and the egg two of their pets have.
import type {
	HatchContractProgress,
	PetIncubatorResponse,
	StartedEgg,
} from "@hype/contracts/pets/incubator-api";
import type {
	SpecialEggKey,
	SpecialEggKind,
} from "@hype/contracts/pets/special-eggs";
import { type mongoose, PetIncubationModel, StoreItemModel } from "@hype/db";

import {
	finishedHatchContract,
	hatchRunViews,
} from "../../game/challenges-contracts/hatch-contracts";
import { toItemDefView } from "../catalog";
import { itemNotFound } from "../errors";
import type { Id, StoreItemDoc } from "../items";
import { myBredEgg } from "./breeding-views";
import { specialEggStock } from "./stock";

type ObjectId = mongoose.Types.ObjectId;

/** An egg that was started, as its row keeps it. */
export interface IncubationRow {
	_id: ObjectId;
	egg: SpecialEggKey;
	itemId: ObjectId;
	kind: SpecialEggKind;
	/** Null while its contract is not finished. */
	readyAt: Date | null;
	/** The run of its contract, until that is finished. */
	runId?: ObjectId | null;
	startedAt: Date;
}

/** Null for an incubator egg. A finished contract has no run any more. */
async function contractOf({
	egg,
	kind,
	runId,
}: IncubationRow): Promise<HatchContractProgress | null> {
	if (kind !== "contract") {
		return null;
	}
	const running =
		runId && (await hatchRunViews([{ egg, runId }])).get(String(runId));
	return running || finishedHatchContract(egg);
}

export async function startedEggView(
	row: IncubationRow,
	now: Date
): Promise<StartedEgg> {
	const item = await StoreItemModel.findById(row.itemId).lean<StoreItemDoc>();
	if (!item) {
		throw itemNotFound();
	}
	return {
		contract: await contractOf(row),
		egg: row.egg,
		id: String(row._id),
		item: toItemDefView(item),
		ready: row.readyAt !== null && row.readyAt <= now,
		readyAt: row.readyAt?.toISOString() ?? null,
		startedAt: row.startedAt.toISOString(),
	};
}

/** `GET /api/pets/incubator`. */
export async function myIncubator(
	userId: Id,
	now = new Date()
): Promise<PetIncubatorResponse> {
	const [bred, started, waiting] = await Promise.all([
		myBredEgg(userId),
		PetIncubationModel.find({ state: "growing", userId }).lean<
			IncubationRow[]
		>(),
		specialEggStock(userId),
	]);
	const viewOf = async (kind: SpecialEggKind) => {
		const row = started.find((one) => one.kind === kind);
		return row ? await startedEggView(row, now) : null;
	};
	const [contract, incubator] = await Promise.all([
		viewOf("contract"),
		viewOf("incubator"),
	]);
	return { bred, contract, incubator, now: now.toISOString(), waiting };
}
