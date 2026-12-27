import type { Metadata } from "next";

import { MissingScreen } from "@/components/core/missing-screen";

const TITLE = "Map not found";

export const metadata: Metadata = { title: TITLE };

export default function MapNotFound() {
	return (
		<MissingScreen
			description="Titan has no map with this name. Check the spelling, or pick one from the list."
			href="/maps"
			label="See all maps"
			title={TITLE}
		/>
	);
}
