// An uploaded mission out of the library again (titantf/titan#690), such as a
// wrong file or one from a test. Only once no mission pool has it, on or off, so
// that no server loses a mission it plays. A mission a player made is taken down
// where staff review it (../mission-submissions), and one that ships has no row.
import { missionKey } from "@hype/contracts/staff-mission-pools";
import { ServerMissionModel } from "@hype/db";
import { withTransaction } from "@hype/db/lib/tx";

import { HttpError, notFound } from "../../../lib/errors";
import type { LogSave, MayChange } from "../templates/shared";
import { allMissionPools, serversWithTemplate } from "./lookup";
import { MISSION_IN_POOLS, MISSION_NOT_UPLOADED } from "./shared";

/** Removes the mission and its file from the library. */
export const removeUploadedMission = (
	name: string,
	log: LogSave,
	mayChange?: MayChange
): Promise<void> =>
	withTransaction(async (session) => {
		const mission = await ServerMissionModel.findOne({ name })
			.collation({ locale: "en", strength: 2 })
			.select("map name source")
			.session(session)
			.lean();
		if (!mission) {
			throw notFound("There is no uploaded mission with this name");
		}
		if (mission.source !== "upload") {
			throw new HttpError(
				409,
				MISSION_NOT_UPLOADED.code,
				`A player made ${mission.name}. Take it down on the page with the missions players sent in.`
			);
		}
		// The library is for every server.
		await mayChange?.([...(await serversWithTemplate(session)).keys()]);
		const key = missionKey(mission.name);
		const pools = (await allMissionPools(session))
			.filter((pool) =>
				pool.entries.some((entry) => missionKey(entry.mission) === key)
			)
			.map((pool) => pool.name);
		if (pools.length > 0) {
			throw new HttpError(
				409,
				MISSION_IN_POOLS.code,
				`${mission.name} is still in ${pools.join(", ")}. Take it out there first.`
			);
		}
		await ServerMissionModel.deleteOne({ _id: mission._id }, { session });
		await log(
			`removed the uploaded mission ${mission.name} for ${mission.map}`,
			session
		);
	});
