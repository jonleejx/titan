import type { Metadata } from "next";

import { MissingScreen } from "@/components/core/missing-screen";

const TITLE = "Player page not found";

export const metadata: Metadata = { title: TITLE };

export default function PlayerPageNotFound() {
	return (
		<MissingScreen
			description="This player never joined Titan, or the page is not open to you."
			href="/leaderboards"
			label="Leaderboards"
			title={TITLE}
		/>
	);
}
