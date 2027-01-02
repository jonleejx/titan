// The contract that hatches a pet egg (#5430). It is a contract like any other
// (same rules, same counters, same game section), with these differences:
// - the player starts it from the egg (services/inventory/pets), never from the
//   board, and stops it by taking the egg back;
// - it takes no contract place, has no time limit and no fee, and gives nothing:
//   the egg is what it is for;
// - its run is deleted when it ends. What stays is the egg that is ready, so no
//   list, statistic, medal or claim ever sees a finished one.

import type { HatchContractProgress } from "@hype/contracts/pets/incubator-api";
import {
	type HatchContract,
	SPECIAL_EGGS,
	type SpecialEggKey,
} from "@hype/contracts/pets/special-eggs";
import {
	ContractModel,
	ContractRunModel,
	ContractTaskModel,
	LawModuleModel,
	type mongoose,
} from "@hype/db";
import { CONTRACTS_EGG_READY_NOTICE } from "@hype/game-contract";

import { logEvent } from "../../../lib/request-log";
import { eggContractDone } from "../../inventory/pets/incubator-ready";
import { taskFilter } from "../../progression/contract-templates";
import type { EventCtx } from "../core/registry";
import { bumpRevs, revFromDate } from "../core/revs";
import type { Id, Session } from "./contract-info";

interface Owner {
	steamId: string;
	userId: Id;
}

const contractOf = (key: SpecialEggKey): HatchContract => {
	const egg = SPECIAL_EGGS[key];
	if (egg.kind !== "contract") {
		throw new Error(`${key} hatches without a contract`);
	}
	return egg.contract;
};

/** Stable id of the contract of an egg (`Contract.legacyId`). */
export const hatchContractKey = (key: SpecialEggKey) => `egg_${key}`;

/** The contract of an egg, written on first use (inside `session`). */
async function ensureHatchContract(
	key: SpecialEggKey,
	session: Session
): Promise<Id> {
	const { description, name } = contractOf(key);
	const contract = await ContractModel.findOneAndUpdate(
		{ legacyId: hatchContractKey(key) },
		{
			$set: { description, enabled: false, kind: "egg", name },
			$setOnInsert: { chance: 0, expireSeconds: 0, maxQuantity: 0 },
		},
		{
			projection: { _id: 1 },
			returnDocument: "after",
			session,
			upsert: true,
		}
	).lean<{ _id: Id }>();
	if (!contract) {
		throw new Error(`Hatch contract ${hatchContractKey(key)} was not written`);
	}
	return contract._id;
}

/** The tasks of a run, with the rules the game and the site read. */
async function runTasks(key: SpecialEggKey, session: Session) {
	const { tasks } = contractOf(key);
	const modules = await LawModuleModel.find(
		{ code: { $in: tasks.map((t) => t.module) } },
		{ code: 1 },
		{ session }
	).lean<{ _id: mongoose.Types.ObjectId; code: string }[]>();
	const ids = new Map(modules.map((m) => [m.code, m._id]));
	return tasks.map(
		({ description, goal, map = "", module, parameters = "" }) => {
			const lawModuleId = ids.get(module);
			if (!lawModuleId) {
				throw new Error(`${hatchContractKey(key)}: no law module ${module}`);
			}
			const law = { gamemode: "", map, parameters };
			return {
				data: law,
				description,
				filter: taskFilter({
					...law,
					description,
					goal,
					lawModuleId: String(lawModuleId),
				}),
				goal,
				lawModuleId,
				progress: 0,
			};
		}
	);
}

/** Starts the contract of an egg; the caller holds the egg for it. */
export async function startHatchContract(
	{ steamId, userId }: Owner,
	key: SpecialEggKey,
	at: Date,
	session: Session
): Promise<Id> {
	const contractId = await ensureHatchContract(key, session);
	const tasks = await runTasks(key, session);
	const [run] = await ContractRunModel.create(
		[
			{
				acceptedAt: at,
				category: "egg",
				contractId,
				playedSeconds: 0,
				score: 0,
				status: "active",
				steamId,
				userId,
			},
		],
		{ session }
	);
	if (!run) {
		throw new Error(`${hatchContractKey(key)}: run insert failed`);
	}
	await ContractTaskModel.insertMany(
		tasks.map((task) => ({ ...task, contractId, runId: run._id })),
		{ session }
	);
	return run._id;
}

/** Ends the contract of an egg that is ready or was taken back. */
export async function endHatchContract(
	runId: Id,
	session: Session
): Promise<void> {
	const gone = await ContractRunModel.deleteOne(
		{ _id: runId, category: "egg" },
		{ session }
	);
	if (gone.deletedCount > 0) {
		await ContractTaskModel.deleteMany({ runId }, { session });
	}
}

/** All tasks are done: the egg can be opened. In the transaction of the counters. */
export async function finishHatchContract(
	ctx: EventCtx,
	runId: Id,
	name: string
): Promise<void> {
	// The clock of a game server can be ahead: the egg is ready now, not later.
	const at = new Date(Math.min(ctx.occurredAt.getTime(), Date.now()));
	const egg = await eggContractDone(runId, at, ctx.session);
	await endHatchContract(runId, ctx.session);
	ctx.notice(ctx.steamId, CONTRACTS_EGG_READY_NOTICE, {
		egg: egg ? SPECIAL_EGGS[egg].name : "",
		name,
		runId: String(runId),
	});
	ctx.touch(ctx.steamId as string, "contracts");
}

/**
 * Tells a running game that the hatch contract started or is gone. Call it after
 * the commit. Never throws: the egg is what counts, the game asks again anyway.
 */
export async function tellGameHatchChanged(steamId: string): Promise<void> {
	// A revision counts seconds: the next one is new also when the game read the
	// contracts in this second.
	const next = new Date(Date.now() + 1000);
	await bumpRevs(steamId, ["contracts"], revFromDate(next)).catch(
		(error: unknown) => {
			logEvent("warn", { action: "pets.incubator.rev" }, error);
		}
	);
}

const words = (
	key: SpecialEggKey,
	progressOf: (task: { description: string; goal: number }) => number
): HatchContractProgress => {
	const { description, name, tasks } = contractOf(key);
	return {
		description,
		name,
		tasks: tasks.map((task) => ({
			description: task.description,
			goal: task.goal,
			progress: progressOf(task),
		})),
	};
};

/** The contract of an egg that is ready: every task done. */
export const finishedHatchContract = (
	key: SpecialEggKey
): HatchContractProgress => words(key, (task) => task.goal);

/** The contract of an egg as its run has it now, by run id. */
export async function hatchRunViews(
	runs: readonly { egg: SpecialEggKey; runId: Id }[],
	session?: Session
): Promise<Map<string, HatchContractProgress>> {
	if (runs.length === 0) {
		return new Map();
	}
	const tasks = await ContractTaskModel.find(
		{ runId: { $in: runs.map((r) => r.runId) } },
		{ description: 1, progress: 1, runId: 1 },
		{ session }
	).lean<{ description?: string; progress?: number; runId: Id }[]>();
	return new Map(
		runs.map(({ egg, runId }) => {
			const rows = tasks.filter((t) => String(t.runId) === String(runId));
			return [
				String(runId),
				words(egg, ({ description, goal }) => {
					const row = rows.find((r) => r.description === description);
					return Math.min(goal, Math.max(0, Math.floor(row?.progress ?? 0)));
				}),
			];
		})
	);
}
