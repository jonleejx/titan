import type { Metadata } from "next";

import { MissingScreen } from "@/components/core/missing-screen";

const TITLE = "Post not found";

export const metadata: Metadata = { title: TITLE };

export default function PostNotFound() {
	return (
		<MissingScreen
			description="This post was deleted, or it is not open to you."
			href="/"
			label="Home"
			title={TITLE}
		/>
	);
}
