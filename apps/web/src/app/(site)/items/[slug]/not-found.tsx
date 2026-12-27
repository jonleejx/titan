import type { Metadata } from "next";

import { MissingScreen } from "@/components/core/missing-screen";

const TITLE = "Item not found";

export const metadata: Metadata = { title: TITLE };

export default function ItemPageNotFound() {
	return (
		<MissingScreen
			description="No item has this name. Check the spelling, or look through the list."
			href="/items"
			label="See all items"
			title={TITLE}
		/>
	);
}
