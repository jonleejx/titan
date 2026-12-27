// Finished MvM runs for the tests, saved as the recorder saves them, and the
// list and the page of a run without the names of its tags.
import {
	GameServerModel,
	NovusMissionCompletionModel,
	NovusWaveModel,
} from "@hype/db";

import { missionRunDetail } from "./mission-run";
import { missionRunList, type RunsWanted } from "./mission-runs";
import { ago, ObjectId } from "./stats.fixtures";

export const MINUTE = 60_000;
export const ADA = "76561198700000001";
export const BOB = "76561198700000002";
export const CAT = "76561198700000003";

/** The moments of a lost try and the won one after it: its rows share one. */
export const LOST_AT = ago(5 * MINUTE);
export const WON_AT = ago(4 * MINUTE);

const noTags = () => Promise.resolve();
export const list = (wanted: RunsWanted = {}) => missionRunList(wanted, noTags);
export const detail = (id: InstanceType<typeof ObjectId>) =>
	missionRunDetail(String(id), noTags);

/** Saves a finished run, a row per player, and gives its id. */
export async function saveRun(
	fields: object = {},
	players: {
		afk?: boolean;
		afkSec?: number;
		afkWaves?: number;
		aliveSec?: number;
		classes?: number[];
		steamId: string;
		wavesPlayed?: number;
	}[] = [{ steamId: ADA }]
) {
	const sessionId = new ObjectId();
	await NovusMissionCompletionModel.collection.insertMany(
		players.map((player) => ({
			completedAt: ago(MINUTE),
			map: "mvm_coaltown",
			popfile: "",
			sessionId,
			teamSize: players.length,
			time: 300,
			unranked: "",
			waves: 2,
			x1000: false,
			...fields,
			...player,
		}))
	);
	return sessionId;
}

/** Saves one player's row of a try. */
export const saveTry = (
	sessionId: InstanceType<typeof ObjectId>,
	steamId: string,
	fields: object = {}
) =>
	NovusWaveModel.collection.insertOne({
		assists: 0,
		cash: 0,
		class: 0,
		damage: 0,
		deaths: 0,
		kills: 0,
		map: "mvm_coaltown",
		playedAt: LOST_AT,
		popfile: "",
		sessionId,
		steamId,
		success: true,
		tankDamage: 0,
		time: 100,
		wave: 1,
		...fields,
	});

export const server = (fields: object) =>
	GameServerModel.create({
		alias: "MvM",
		countryId: "HK",
		region: "HK",
		...fields,
	});

export const idsOf = async (wanted?: RunsWanted) =>
	(await list(wanted)).items.map((run) => run.id);
