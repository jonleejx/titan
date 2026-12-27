import type { Metadata } from "next";

import { MissingScreen } from "@/components/core/missing-screen";

const TITLE = "Guild page not found";

export const metadata: Metadata = { title: TITLE };

export default function GuildNotFound() {
	return (
		<MissingScreen
			description="The guild is gone, its tag changed, or the page is only for its members."
			href="/guilds"
			label="See guilds"
			title={TITLE}
		/>
	);
}
