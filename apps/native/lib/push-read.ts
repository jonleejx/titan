// Takes notifications off the phone that were read, or taken back, elsewhere.
import { MAX_SHOWN_IDS } from "@hype/contracts/push-limits";
import * as Notifications from "expo-notifications";

import { apiFetch } from "@/lib/api";
import { idsOfShown, readPushes } from "@/lib/push-state";
import { paths } from "@/lib/query-keys";

/** The server says which: the app's own unread count can be older. */
export async function closeReadPushes(): Promise<void> {
	const presented = await Notifications.getPresentedNotificationsAsync();
	const shown = presented.map(({ request }) => ({
		data: request.content.data,
		identifier: request.identifier,
	}));
	const ids = idsOfShown(shown);
	const pages = Array.from(
		{ length: Math.ceil(ids.length / MAX_SHOWN_IDS) },
		(_, page) => ids.slice(page * MAX_SHOWN_IDS, (page + 1) * MAX_SHOWN_IDS)
	);
	const answers = await Promise.all(
		pages.map((page) =>
			apiFetch<{ read: string[] }>(paths.notificationsReadState, {
				query: { ids: page.join(",") },
			})
		)
	);
	const read = new Set(answers.flatMap((answer) => answer.read));
	await Promise.all(
		readPushes(shown, read).map((identifier) =>
			Notifications.dismissNotificationAsync(identifier)
		)
	);
}
