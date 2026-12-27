import type { Metadata } from "next";

import { MissingScreen } from "@/components/core/missing-screen";

const TITLE = "Mission not found";

export const metadata: Metadata = { title: TITLE };

export default function MissionNotFound() {
	return (
		<MissingScreen
			description="No mission has this name. Check the spelling, or pick one from the list."
			href="/leaderboards/missions"
			label="See all missions"
			title={TITLE}
		/>
	);
}
