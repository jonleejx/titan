import type { Metadata } from "next";

import { MissingScreen } from "@/components/core/missing-screen";

const TITLE = "Player not found";

export const metadata: Metadata = { title: TITLE };

export default function PlayerNotFound() {
	return (
		<MissingScreen
			description="No player has this link. Check the address, or search for the name."
			href="/leaderboards"
			label="Leaderboards"
			title={TITLE}
		/>
	);
}
