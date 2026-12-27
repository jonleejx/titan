// One-time data step (#3297): the job "Evacuation Notice" asked for 60 robots in
// Episode 12, a mission with five. It asks for damage now
// (./campaign-ideas-jobs.ts). ./seed.ts never writes a contract twice, so this
// changes the one already in the database. A goal staff changed stays as they
// left it, and runs players already took keep their own copies.
import {
	ContractModel,
	ContractTaskModel,
	LawModuleModel,
	mongoose,
} from "@hype/db";

import { CAMPAIGN_IDEA_JOBS } from "./campaign-ideas-jobs";

export const EPISODE_12_MIGRATION_ID = "job-episode-12-3297";

const NAME = "Evacuation Notice";
const BEFORE = { description: "Destroy 60 robots in Episode 12", goal: 60 };

interface Marker {
	_id: string;
	at: Date;
	changed: number;
}

/** Runs the step once; the goals it changed, or null when it already ran. */
export async function fixEpisode12JobOnce(): Promise<number | null> {
	const markers = mongoose.connection.collection<Marker>("data_migrations");
	if (await markers.findOne({ _id: EPISODE_12_MIGRATION_ID })) {
		return null;
	}
	const after = CAMPAIGN_IDEA_JOBS.find((job) => job.name === NAME)?.tasks[0];
	if (!after) {
		return null;
	}
	const [contract, counter] = await Promise.all([
		ContractModel.findOne({ name: NAME, origin: "pool" }, { _id: 1 }).lean(),
		LawModuleModel.findOne({ code: after.module }, { _id: 1 }).lean(),
	]);
	if (!counter) {
		return null; // this database lacks the counter: the next run tries again
	}
	let changed = 0;
	if (contract) {
		const { modifiedCount } = await ContractTaskModel.updateOne(
			{ ...BEFORE, contractId: contract._id, runId: null },
			{
				$set: {
					description: after.description,
					goal: after.goal,
					lawModuleId: counter._id,
				},
			}
		);
		changed = modifiedCount;
	}
	await markers.updateOne(
		{ _id: EPISODE_12_MIGRATION_ID },
		{ $setOnInsert: { at: new Date(), changed } },
		{ upsert: true }
	);
	return changed;
}
