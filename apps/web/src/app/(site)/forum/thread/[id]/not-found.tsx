import type { Metadata } from "next";

import { MissingScreen } from "@/components/core/missing-screen";

const TITLE = "Thread not found";

export const metadata: Metadata = { title: TITLE };

export default function ThreadNotFound() {
	return (
		<MissingScreen
			description="This thread was deleted, or it is not open to you."
			href="/forum"
			label="Go to the forum"
			title={TITLE}
		/>
	);
}
