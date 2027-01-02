// The one push a phone gets when many notifications arrive at once.
import { MAX_SHOWN_IDS } from "@hype/contracts/push";

import type { OutgoingPush } from "./sender";

/** `ids`, oldest first: the app takes the push away once all are read (#6966). */
export const summaryPush = (
	ids: readonly string[]
): Omit<OutgoingPush, "tokens"> => ({
	body: "Open titan.tf to see what's new.",
	collapseId: "summary",
	data: {
		notificationIds: ids.slice(-MAX_SHOWN_IDS),
		type: "summary",
		url: "/notifications",
	},
	title: `You have ${ids.length} new notifications`,
});
