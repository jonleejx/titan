import type { ListedMission } from "@hype/contracts/staff-mission-pools";

import { type MissionFacts, missionDetail } from "./mission-words";

/** The name, facts and file of one mission, one below the other. */
export function MissionText({
	file,
	mission,
	more,
}: {
	/** Popfile without `.pop`. */
	file: string;
	/** Null when the mission is not on the list (any more). */
	mission: (MissionFacts & Pick<ListedMission, "label">) | null;
	/** One more line below the file. */
	more?: string;
}) {
	return (
		<>
			<span className="block break-words font-medium">
				{mission?.label ?? file}
			</span>
			<span className="block break-words text-muted-foreground text-xs tabular-nums">
				{mission ? missionDetail(mission) : "Not on the mission list"}
			</span>
			{mission ? (
				<span className="block break-all text-muted-foreground text-xs">
					{file}
				</span>
			) : null}
			{more ? (
				<span className="block break-words text-muted-foreground text-xs">
					{more}
				</span>
			) : null}
		</>
	);
}
