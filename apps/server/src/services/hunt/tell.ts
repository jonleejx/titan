// What the holder of a Hunt Card hears (#2027): on the site, and on Discord
// when they linked it and let Titan message them. Both are written in the
// caller's transaction, so nobody hears of something that did not happen.
import { HUNT_PATH, huntCardName } from "@hype/contracts/hunt";
import { HUNT_KEEP_MINUTES, secondsText } from "@hype/contracts/hunt-limits";
import { AccountModel, type mongoose, SupportRelayModel } from "@hype/db";
import type { HuntCardDrop } from "@hype/game-contract";

import { notify } from "../core/notifications";
import { SITE_URL } from "../support/constants";
import { type DropRule, utcText } from "./drop-rules";
import type { Id } from "./hunts";

type Session = mongoose.ClientSession;

interface Note {
	message: string;
	title: string;
	type: string;
}

export const warnNote = (card: number, leavesAt: Date): Note => ({
	message: `Play ${HUNT_KEEP_MINUTES} minutes on a Titan server before ${utcText(leavesAt)} UTC, or the ${huntCardName(card)} goes back into play and anybody can find it.`,
	title: `Play to keep your ${huntCardName(card)}`,
	type: "hunt.card.leaves",
});

export const backNote = (card: number, why: "banned" | "idle"): Note => ({
	message:
		why === "idle"
			? "You did not play in time, so it will be hidden on one of our servers again. You can find it again too."
			: "A banned account can't keep a card of the hunt that runs.",
	title: `Your ${huntCardName(card)} went back into play`,
	type: "hunt.card.left",
});

export const dropNote = ({ from, seconds }: DropRule): Note => ({
	message: `From ${utcText(from)} UTC, a Hunt Card drops on the ground when its holder dies on a Titan server. Any player can take it for ${secondsText(seconds)}, then it goes back into play.`,
	title: "Your Hunt Cards will drop when you die",
	type: "hunt.drops.soon",
});

const DROP_WHY: Record<HuntCardDrop["why"], string> = {
	class: "You changed your class in a fight, which counts as a death.",
	death: "You died.",
	left: "You left in a fight, which counts as a death.",
	team: "You changed your team in a fight, which counts as a death.",
};

/** The cards of this player fell: on the site only, they saw it in the game. */
export async function tellDropped(
	userId: Id,
	cards: readonly number[],
	why: HuntCardDrop["why"],
	seconds: number,
	session: Session
): Promise<void> {
	const [card = 1] = cards;
	const [what, rest] =
		cards.length === 1
			? [`your ${huntCardName(card)}`, "it goes back into play"]
			: [`${cards.length} Hunt Cards`, "they go back into play"];
	await notify(
		{
			category: "items",
			href: HUNT_PATH,
			message: `${DROP_WHY[why]} Any player can pick up what you dropped for ${secondsText(seconds)}, you too. After that ${rest}.`,
			recipientId: userId,
			title: `You dropped ${what}`,
			type: "hunt.card.dropped",
		},
		session
	);
}

export async function tellHolder(
	userId: Id,
	note: Note,
	session: Session
): Promise<void> {
	await notify(
		{ ...note, category: "items", href: HUNT_PATH, recipientId: userId },
		session
	);
	const link = await AccountModel.findOne(
		{ messageMe: true, providerId: "discord", userId },
		"accountId",
		{ session }
	).lean<{ accountId: string } | null>();
	if (!link) {
		return;
	}
	await SupportRelayModel.create(
		[
			{
				channel: "discord",
				target: link.accountId,
				text: [
					`${note.title}. ${note.message}`,
					`The Hunt: <${SITE_URL}${HUNT_PATH}>`,
					`You get this because you let Titan message you on Discord. Turn it off: <${SITE_URL}/settings/connections>`,
				].join("\n"),
			},
		],
		{ session }
	);
}
