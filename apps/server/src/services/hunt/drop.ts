// A Hunt Card on the ground (#6859): its holder died, so their cards of the
// running hunt lie where they fell and any player can take them. The drop is
// one transaction: what holds the copy is closed (./copy.ts), the copy ends,
// and the card waits on that server. A pick-up is a claim (./game.ts). A card
// nobody took goes back into play, also when its server never answers again.
import { huntCardName } from "@hype/contracts/hunt";
import { HuntCardModel, HuntModel, mongoose } from "@hype/db";
import {
	HUNT_CARDS_MAX,
	type HuntCardDrop,
	type HuntCardDropResult,
	type HuntDropsGame,
	type HuntGround,
} from "@hype/game-contract";
import type { z } from "zod";

import type { EventCtx } from "../game/core/registry";
import { clearItemCaches } from "../market/settlement";
import { endCardCopy, findCopies, findCopy } from "./copy";
import { dropsNow } from "./drop-rules";
import {
	backInPlay,
	cardsOf,
	type HuntCardDoc,
	type HuntDoc,
	type HuntDrop,
	type Id,
	runningHunt,
} from "./hunts";
import { type HuntSettingsDoc, huntSettings } from "./settings";
import { tellDropped } from "./tell";

type Session = mongoose.ClientSession;
type DropResult = z.input<typeof HuntCardDropResult>;

/** A drop that comes in later than this is not one any more. */
const LATE_MS = 60_000;
/** A pick-up in the last second may still be on its way. */
const GRACE_MS = 15_000;

const groundOf = (
	card: number,
	{ death, id, until }: HuntDrop,
	now: Date
): HuntGround => ({
	card,
	death,
	drop: id,
	left: Math.max(0, Math.ceil((until.getTime() - now.getTime()) / 1000)),
	name: huntCardName(card),
});

/** Ends the copy of `card` and puts the card on the ground. */
async function dropOne(
	ctx: EventCtx,
	card: HuntCardDoc,
	drop: HuntDrop
): Promise<boolean> {
	const { session } = ctx;
	// Read for each card: closing a bundle moves the other cards in it too.
	const copy = await findCopy(card, session);
	if (
		!(
			copy?.userId.equals(drop.by) &&
			(await endCardCopy(card, copy, drop.at, session, "hunt-drop"))
		)
	) {
		return false;
	}
	await HuntCardModel.updateOne(
		{ _id: card._id, serial: card.serial },
		// It is not back in play yet: the news of that waits.
		{ $set: { ...backInPlay(drop.at), backAt: card.backAt ?? null, drop } },
		{ session }
	);
	ctx.afterCommit(() => clearItemCaches(card.itemId));
	return true;
}

/** The cards this player would drop now; none when a game holds them. */
async function cardsOfPlayer(
	cards: readonly HuntCardDoc[],
	userId: Id,
	session: Session
): Promise<HuntCardDoc[]> {
	const copies = await findCopies(cards, session);
	return cards.filter((_, index) => {
		const copy = copies[index];
		return copy?.userId.equals(userId) && copy.place !== "elsewhere";
	});
}

/** `hunt.card.drop`: a holder died, so their cards lie on the ground there. */
export async function applyHuntCardDrop(
	ctx: EventCtx,
	p: HuntCardDrop
): Promise<DropResult> {
	const { receivedAt: now, session, userId } = ctx;
	const hunt = await runningHunt(session);
	if (!(hunt && userId)) {
		return { cards: [] };
	}
	const cards = await cardsOf(hunt._id, session);
	// The answer to this very death got lost: say it again.
	const before = cards.flatMap(({ card, drop }) =>
		drop?.death === p.death && drop.serverId.equals(ctx.server._id)
			? [groundOf(card, drop, now)]
			: []
	);
	if (before.length > 0) {
		return { cards: before };
	}
	const rule = dropsNow(await huntSettings(session), now);
	if (!rule || now.getTime() - ctx.occurredAt.getTime() > LATE_MS) {
		return { cards: [] };
	}
	const mine = await cardsOfPlayer(cards, userId, session);
	if (mine.length === 0) {
		return { cards: [] };
	}
	// A win or an end at the same moment writes this row too: one of the two
	// starts over and sees what the other did.
	const open = await HuntModel.updateOne(
		{ _id: hunt._id, state: "running" },
		{ $inc: { moves: 1 } },
		{ session }
	);
	if (open.matchedCount === 0) {
		ctx.retry("HUNT_CHANGED");
	}
	const ground: HuntGround[] = [];
	for (const card of mine) {
		const drop: HuntDrop = {
			at: now,
			by: userId,
			byName: ctx.profile?.name || "A player",
			bySteamId: ctx.steamId ?? "",
			death: p.death,
			id: new mongoose.Types.ObjectId().toHexString(),
			map: p.map,
			serverId: ctx.server._id,
			until: new Date(now.getTime() + rule.seconds * 1000),
		};
		// biome-ignore lint/performance/noAwaitInLoops: one session, nine cards at most
		if (await dropOne(ctx, card, drop)) {
			ground.push(groundOf(card.card, drop, now));
		}
	}
	if (ground.length > 0) {
		const numbers = ground.map(({ card }) => card);
		await tellDropped(userId, numbers, p.why, rule.seconds, session);
		ctx.audit({ cards: numbers, hunt: hunt.number, why: p.why });
	}
	return { cards: ground };
}

/** Put the card of this drop back into play, unless somebody just took it. */
async function giveBack(cardId: Id, drop: HuntDrop, now: Date) {
	const res = await HuntCardModel.updateOne(
		{ _id: cardId, "drop.id": drop.id },
		{ $set: backInPlay(now) }
	);
	return res.modifiedCount;
}

/** The minute job: cards nobody took in time go back into play. */
export async function returnDropped(now: Date = new Date()): Promise<number> {
	const hunt = await runningHunt();
	const cards = hunt ? await cardsOf(hunt._id) : [];
	let back = 0;
	for (const { _id, drop } of cards) {
		if (drop && drop.until.getTime() + GRACE_MS <= now.getTime()) {
			// biome-ignore lint/performance/noAwaitInLoops: nine cards at most, one write each
			back += await giveBack(_id, drop, now);
		}
	}
	return back;
}

/**
 * The cards that lie on this server. The map they fell on is over when the
 * server plays another one: they go back into play.
 */
export async function groundOn(
	cards: readonly HuntCardDoc[],
	serverId: Id | string,
	map: string,
	now: Date
): Promise<HuntGround[]> {
	const ground: HuntGround[] = [];
	for (const { _id, card, drop } of cards) {
		if (!drop || String(drop.serverId) !== String(serverId)) {
			continue;
		}
		if (drop.map !== map) {
			// biome-ignore lint/performance/noAwaitInLoops: nine cards at most, one write each
			await giveBack(_id, drop, now);
		} else if (drop.until > now) {
			ground.push(groundOf(card, drop, now));
		}
	}
	return ground;
}

/** Who holds cards, for the game servers; null while no card drops. */
export async function dropsForGame(
	hunt: HuntDoc | null,
	cards: readonly HuntCardDoc[],
	settings: HuntSettingsDoc,
	now: Date
): Promise<HuntDropsGame | null> {
	const rule = dropsNow(settings, now);
	if (!(hunt && rule)) {
		return null;
	}
	const count = new Map<string, number>();
	for (const copy of await findCopies(cards)) {
		if (copy?.steamId && copy.place !== "elsewhere") {
			count.set(copy.steamId, (count.get(copy.steamId) ?? 0) + 1);
		}
	}
	return {
		holders: [...count]
			.slice(0, HUNT_CARDS_MAX)
			.map(([steamId, held]) => ({ cards: held, steamId })),
		seconds: rule.seconds,
	};
}
