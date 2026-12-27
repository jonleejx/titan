import {
	accountSeen,
	SEEN_BADGES_PATH,
	type SeenBadgesAnswer,
	withAccountSeen,
} from "@hype/contracts/new-badges/account";
import { useQueryClient } from "@tanstack/react-query";
import { usePathname } from "expo-router";
import { useEffect } from "react";

import { useOnline } from "@/components/offline-banner";
import { useApi } from "@/hooks/use-api";
import { useSessionGate } from "@/hooks/use-me";
import { useNewMarks } from "@/hooks/use-new-marks";
import { apiFetch } from "@/lib/api";
import { newMarks, openedBy } from "@/lib/new-marks";
import { keys, paths } from "@/lib/query-keys";
import type { Me } from "@/lib/types";

/** By now the screen has drawn, so its own marks stay for this visit. */
const OPEN_MS = 500;
/** The rows of a screen clear one after another: they are saved together. */
const SAVE_MS = 1000;

/**
 * Keeps the "New" marks: which show for this player, that opening a screen
 * clears them, and that the account knows, so they are gone on the website
 * too. Renders nothing.
 */
export function NewMarksSync() {
	const pathname = usePathname();
	const online = useOnline();
	const queryClient = useQueryClient();
	const userId = useSessionGate().verifiedUserId ?? null;
	const { data: me } = useApi<Me>(userId ? paths.me : null);
	const fresh = useNewMarks();
	// A string, so the save runs when the list changes, not on every refetch.
	const account = accountSeen(me)?.join(" ") ?? null;

	useEffect(() => {
		newMarks.read(userId, me, Date.now());
	}, [me, userId]);

	useEffect(() => {
		const ids = openedBy(pathname).filter((id) => fresh.has(id));
		if (ids.length === 0) {
			return;
		}
		const timer = setTimeout(() => newMarks.open(ids), OPEN_MS);
		return () => clearTimeout(timer);
	}, [fresh, pathname]);

	useEffect(() => {
		if (userId === null || account === null || !online) {
			return;
		}
		let sending = false;
		const save = async () => {
			const ids = newMarks.unsaved(account.split(" "));
			if (sending || ids.length === 0) {
				return;
			}
			sending = true;
			try {
				const answer = await apiFetch<SeenBadgesAnswer>(SEEN_BADGES_PATH, {
					body: { ids },
					method: "PUT",
				});
				// The list has changed, so this effect runs again for the rest.
				queryClient.setQueryData<Me>(keys.me(), (old) =>
					old?.user.id === userId
						? withAccountSeen(old, answer.seenBadges)
						: old
				);
			} catch {
				// Still cleared here; the next change or connection sends it again.
			}
			sending = false;
		};
		let timer: ReturnType<typeof setTimeout> | undefined;
		const soon = () => {
			clearTimeout(timer);
			timer = setTimeout(save, SAVE_MS);
		};
		soon();
		const stop = newMarks.subscribe(soon);
		return () => {
			clearTimeout(timer);
			stop();
		};
	}, [account, online, queryClient, userId]);

	return null;
}
