import type { Metadata } from "next";

import { MissingScreen } from "@/components/core/missing-screen";

const TITLE = "Workshop page not found";

export const metadata: Metadata = { title: TITLE };

export default function WorkshopNotFound() {
	return (
		<MissingScreen
			description="This work was deleted, or it is not open to you."
			href="/workshop"
			label="Go to the workshop"
			title={TITLE}
		/>
	);
}
