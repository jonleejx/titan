// The Hunt (#387) as the game servers see it: which card this server hides
// now, what lies on its ground, and the events of a hidden card. A card has
// one copy: the claim is one conditional write in the transaction that gives
// the item, so of two players at once one gets it and the other is told it is
// gone. A card that a dead holder dropped (./drop.ts) is claimed the same way.
import { huntCardName } from "@hype/contracts/hunt";
import { HuntCardModel, HuntModel, InventoryItemModel } from "@hype/db";
import type {
	HuntCardClaim,
	HuntCardClaimResult,
	HuntCardPlaced,
	HuntGameResponse,
} from "@hype/game-contract";
import type { z } from "zod";

import type { EventCtx } from "../game/core/registry";
import { areaText, canHide } from "./clues";
import { dropsForGame, groundOn } from "./drop";
import { dropNews } from "./drop-notice";
import {
	cardsOf,
	closePlacement,
	type HuntCardDoc,
	type Id,
	MINUTE_MS,
	runningHunt,
} from "./hunts";
import { huntNews, unix } from "./news";
import { huntSettings } from "./settings";

/** `GET /api/game/v1/hunt`. Asking also says that the server is still there. */
export async function gameHunt(
	serverId: Id | string,
	map: string,
	now: Date = new Date()
): Promise<HuntGameResponse> {
	const [hunt, settings] = await Promise.all([runningHunt(), huntSettings()]);
	const cards = hunt ? await cardsOf(hunt._id) : [];
	const news = await huntNews(hunt, cards, now);
	const answer: HuntGameResponse = {
		card: null,
		drops: await dropsForGame(hunt, cards, settings, now),
		ground: await groundOn(cards, serverId, map, now),
		news: [...news, ...(hunt ? dropNews(settings, now) : [])].slice(-8),
		now: unix(now),
	};
	const mine = cards.find(
		(card) =>
			!card.foundBy && String(card.placement?.serverId) === String(serverId)
	);
	if (!(hunt && mine?.placement)) {
		return answer;
	}
	const place = mine.placement;
	// The first question settles the map: the list of servers can be behind.
	const wrongMap = place.seenAt ? place.map !== map : !canHide(map);
	if (wrongMap) {
		await closePlacement(mine._id, place.id);
		return answer;
	}
	const seen = await HuntCardModel.updateOne(
		{ _id: mine._id, foundBy: null, "placement.id": place.id },
		{ $set: { "placement.map": map, "placement.seenAt": now } }
	);
	if (seen.matchedCount > 0) {
		answer.card = {
			card: mine.card,
			hunt: hunt.number,
			name: huntCardName(mine.card),
			placement: place.id,
			theme: hunt.theme,
		};
	}
	return answer;
}

/** `hunt.card.placed`: the card is out. The first one starts the clues. */
export async function applyHuntCardPlaced(
	ctx: EventCtx,
	p: HuntCardPlaced
): Promise<{ live: boolean }> {
	const hunt = await runningHunt(ctx.session);
	if (!hunt) {
		return { live: false };
	}
	const place = {
		foundBy: null,
		huntId: hunt._id,
		"placement.id": p.placement,
		"placement.serverId": ctx.server._id,
	};
	const res = await HuntCardModel.updateOne(
		place,
		{ $set: { "placement.area": areaText(p) } },
		{ session: ctx.session }
	);
	if (res.matchedCount === 0) {
		return { live: false };
	}
	await HuntCardModel.updateOne(
		{ ...place, "placement.confirmedAt": null },
		{ $set: { "placement.confirmedAt": ctx.receivedAt } },
		{ session: ctx.session }
	);
	return { live: true };
}

type ClaimResult = z.input<typeof HuntCardClaimResult>;

/** `hunt.card.claim`: the first player who touches the card gets its one copy. */
export async function applyHuntCardClaim(
	ctx: EventCtx,
	p: HuntCardClaim
): Promise<ClaimResult> {
	const { session, userId } = ctx;
	const hunt = await runningHunt(session);
	const foundCount = async () =>
		hunt
			? await HuntCardModel.countDocuments(
					{ foundBy: { $ne: null }, huntId: hunt._id },
					{ session }
				)
			: 0;
	if (!hunt) {
		return { card: null, found: 0, result: "gone" };
	}
	if (!userId) {
		return { card: null, found: await foundCount(), result: "noAccount" };
	}
	const now = ctx.receivedAt;
	const card = await HuntCardModel.findOneAndUpdate(
		{
			$or: [
				{
					"placement.id": p.placement,
					"placement.serverId": ctx.server._id,
				},
				{ "drop.id": p.placement, "drop.serverId": ctx.server._id },
			],
			foundBy: null,
			huntId: hunt._id,
		},
		{
			$set: {
				foundAt: now,
				foundBy: userId,
				foundName: ctx.profile?.name || "A player",
				foundPlacement: p.placement,
				foundSteamId: ctx.steamId,
			},
		},
		{ returnDocument: "before", session }
	).lean<HuntCardDoc>();
	if (!card) {
		// The answer to an earlier claim of the same player got lost.
		const mine = await HuntCardModel.findOne(
			{ foundBy: userId, foundPlacement: p.placement, huntId: hunt._id },
			{ card: 1 },
			{ session }
		).lean<{ card: number }>();
		return {
			card: mine?.card ?? null,
			found: await foundCount(),
			result: mine ? "yours" : "gone",
		};
	}
	const dropped = card.drop?.id === p.placement ? card.drop : null;
	// Staff ending the hunt at the same moment writes this row too: one of the
	// two starts over and sees what the other did. Only a card that was hidden
	// makes the next one wait.
	const open = await HuntModel.updateOne(
		{ _id: hunt._id, state: "running" },
		dropped
			? { $inc: { moves: 1 } }
			: {
					$set: {
						nextAt: new Date(now.getTime() + hunt.gapMinutes * MINUTE_MS),
					},
				},
		{ session }
	);
	if (open.matchedCount === 0) {
		ctx.retry("HUNT_CHANGED");
	}
	const granted = await ctx.rewards.grant(
		userId,
		[
			{
				earned: { kind: "hunt" },
				itemRef: String(card.itemId),
				kind: "item",
				qty: 1,
			},
		],
		{ reason: ctx.type }
	);
	const copyId = granted.items[0]?.inventoryIds[0];
	const copy = copyId
		? await InventoryItemModel.findById(
				copyId,
				{ serial: 1 },
				{ session }
			).lean<{ serial?: number | null }>()
		: null;
	if (typeof copy?.serial !== "number") {
		throw new Error(`hunt ${hunt.number}: card ${card.card} has no copy`);
	}
	await HuntCardModel.updateOne(
		{ _id: card._id },
		{
			$set: {
				drop: null,
				foundMap: dropped?.map ?? card.placement?.map ?? null,
				pickedUp: dropped !== null,
				placement: null,
				serial: copy.serial,
			},
		},
		{ session }
	);
	ctx.audit({ card: card.card, hunt: hunt.number, serial: copy.serial });
	return { card: card.card, found: await foundCount(), result: "yours" };
}
