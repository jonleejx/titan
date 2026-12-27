import type { Metadata } from "next";

import { MissingScreen } from "@/components/core/missing-screen";

const TITLE = "Event not found";

export const metadata: Metadata = { title: TITLE };

export default function EventNotFound() {
	return (
		<MissingScreen
			description="This event was deleted, or it is not open to you."
			href="/events"
			label="See all events"
			title={TITLE}
		/>
	);
}
