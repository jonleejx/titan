import { isAsked } from "@hype/site/components/servers/challenge-now/challenge-model";
import { useChallenge } from "@hype/site/components/servers/challenge-now/use-challenge";
import { useParty } from "@hype/site/components/servers/party/use-party";
import { isQueued } from "@hype/site/components/servers/queue/queue-model";
import { useServerQueue } from "@hype/site/components/servers/queue/use-queue";
import { useEffect, useRef } from "react";

import { useKeepWindow } from "../lib/keep-window";

/**
 * In the tray Windows lets the launcher's window go (src-tauri/src/unload.rs),
 * and a page that is gone can't tell titan.tf the player is still here: they
 * would lose their party and their place in the queue. This keeps the window,
 * hidden, for as long as they have one.
 *
 * `alone`: no bar on this page keeps asking (a titan.tf page is open). What the
 * player joined there is asked for when the window hides, and when they go back
 * to a page of the launcher: the bars ask for what this page knows of only.
 */
export function KeepWindow({ alone }: { alone: boolean }) {
	const { data: party, refetch: askParty } = useParty({ poll: alone });
	const { data: queue, refetch: askQueue } = useServerQueue({
		ask: false,
		poll: alone,
	});
	const { data: challenge, refetch: askChallenge } = useChallenge({
		ask: false,
		poll: alone,
	});
	const keep = Boolean(party?.party) || isQueued(queue) || isAsked(challenge);

	const wasAlone = useRef(alone);
	useEffect(() => {
		const ask = () => {
			Promise.all([askParty(), askQueue(), askChallenge()]).catch(
				() => undefined
			);
		};
		const left = wasAlone.current && !alone;
		wasAlone.current = alone;
		if (left) {
			ask();
		}
		if (!alone) {
			return;
		}
		const askHidden = () => {
			if (document.visibilityState === "hidden") {
				ask();
			}
		};
		document.addEventListener("visibilitychange", askHidden);
		return () => document.removeEventListener("visibilitychange", askHidden);
	}, [alone, askChallenge, askParty, askQueue]);

	useKeepWindow(keep);
	return null;
}
