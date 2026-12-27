import type { Metadata } from "next";

import { MissingScreen } from "@/components/core/missing-screen";

const TITLE = "Server not found";

export const metadata: Metadata = { title: TITLE };

export default function ServerNotFound() {
	return (
		<MissingScreen
			description="This server is gone, or it moved to a new address."
			href="/servers"
			label="See all servers"
			title={TITLE}
		/>
	);
}
