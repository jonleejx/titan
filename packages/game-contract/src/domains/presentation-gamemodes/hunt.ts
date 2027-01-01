// The Hunt (#387). A game server asks `GET /api/game/v1/hunt?map=` about twice
// a minute. The answer has a card only for the one server that hides it now,
// and news lines for every server. The server puts the card down, says where
// (`hunt.card.placed`), and names the player who takes it (`hunt.card.claim`).
// The website decides who gets it: there is one copy. A holder who dies drops
// their cards there (`hunt.card.drop`, #6859), and taking one is the same claim.
import { z } from "zod";

import { defineEvent } from "../../registry";

/** Name of one hiding place of one card. */
const HuntPlacementId = z.string().min(1).max(31);

/** Cards of a hunt, so also the most that lie on one server. */
export const HUNT_CARDS_MAX = 9;

/** Names one death on one server, made up by the plugin. */
const HuntDeathId = z.string().min(1).max(31);

export const HuntGameQuery = z.object({
	/** The map that runs now (GetCurrentMap). */
	map: z.string().min(1).max(128),
});

export const HuntCardGameSchema = z.object({
	/** 1 scout ... 9 spy, in the order of the class select menu. */
	card: z.number().int().min(1).max(9),
	hunt: z.number().int(),
	/** "Scout Card". */
	name: z.string().max(63),
	/** Send it back with both events. Another id means: hide it anew. */
	placement: HuntPlacementId,
	/** How the card looks. */
	theme: z.enum(["cards"]),
});
export type HuntCardGame = z.infer<typeof HuntCardGameSchema>;

/** A card on the ground of this server. */
export const HuntGroundSchema = z.object({
	card: z.number().int().min(1).max(HUNT_CARDS_MAX),
	/** The `death` the plugin sent: it knows where that was. */
	death: HuntDeathId,
	/** Claim it with this as the `placement`. */
	drop: HuntPlacementId,
	/** Seconds until it goes back into play. */
	left: z.number().int().min(0),
	/** "Scout Card". */
	name: z.string().max(63),
});
export type HuntGround = z.infer<typeof HuntGroundSchema>;

export const HuntDropsGameSchema = z.object({
	/** Who holds cards of this hunt, on any server or on none. */
	holders: z
		.array(
			z.object({
				cards: z.number().int().min(1).max(HUNT_CARDS_MAX),
				steamId: z.string().max(31),
			})
		)
		.max(HUNT_CARDS_MAX),
	/** How long a card lies on the ground. */
	seconds: z.number().int(),
});
export type HuntDropsGame = z.infer<typeof HuntDropsGameSchema>;

export const HuntNewsSchema = z.object({
	/** Unix seconds. */
	at: z.number().int(),
	/** Print a line once per id. */
	id: z.string().max(63),
	/** Plain text for chat, without colours. */
	text: z.string().max(200),
});
export type HuntNews = z.infer<typeof HuntNewsSchema>;

/** News older than this is not sent. */
export const HUNT_NEWS_SECONDS = 300;

export const HuntGameResponseSchema = z.object({
	/** The card this server hides now; null: take a card that is out away. */
	card: HuntCardGameSchema.nullable(),
	/** Cards drop when their holder dies; null while they don't. */
	drops: HuntDropsGameSchema.nullable(),
	/** What lies here now. Take a dropped card that is not in it away. */
	ground: z.array(HuntGroundSchema).max(HUNT_CARDS_MAX),
	/** Lines of the last five minutes, oldest first. */
	news: z.array(HuntNewsSchema).max(8),
	/** Unix seconds of this answer. */
	now: z.number().int(),
});
export type HuntGameResponse = z.infer<typeof HuntGameResponseSchema>;

export const HUNT_SIDES = ["red", "blu", "middle", "none"] as const;
export const HUNT_COVERS = ["inside", "outside"] as const;
export const HUNT_NEAR = [
	"point",
	"flag",
	"cart",
	"pickup",
	"spawn",
	"none",
] as const;

export const HuntCardPlacedPayload = z.object({
	cover: z.enum(HUNT_COVERS),
	/** The closest thing players know. */
	near: z.enum(HUNT_NEAR),
	placement: HuntPlacementId,
	side: z.enum(HUNT_SIDES),
});
export type HuntCardPlaced = z.infer<typeof HuntCardPlacedPayload>;

export const huntCardPlaced = defineEvent({
	class: "progress",
	description:
		"The card of The Hunt is out on this server (#387). Server-scoped, sent once after the card was put down, and again when it had to move. The website starts the clock of its clues with the first one and words the clue of the area. `live` is false when the card is no longer this server's: take it away.",
	domain: "presentation-gamemodes",
	emitters: ["titan-hunt"],
	immediate: true,
	limits: { perServerPerMinute: 20 },
	payload: HuntCardPlacedPayload,
	result: z.object({ live: z.boolean() }),
	serverScoped: true,
	type: "hunt.card.placed",
});

export const HuntCardClaimPayload = z.object({ placement: HuntPlacementId });
export type HuntCardClaim = z.infer<typeof HuntCardClaimPayload>;

export const HuntCardClaimResult = z.object({
	/** The card, when it is `yours`. */
	card: z.number().int().min(1).max(9).nullable(),
	/** Cards of this hunt found so far, this one included. */
	found: z.number().int(),
	/**
	 * `yours`: the player has it. `gone`: another player was first, or the card
	 * is no longer here: take it away. `noAccount`: the player has no account
	 * on titan.tf; the card stays.
	 */
	result: z.enum(["yours", "gone", "noAccount"]),
});

export const huntCardClaim = defineEvent({
	class: "value",
	description:
		"A player touched the card of The Hunt (#387), or one that a dead holder dropped (#6859: `placement` is its `drop`). There is one copy: the first claim gets it, every later one is `gone`. The game server only sends players who are alive, on a team, not AFK and no bot.",
	domain: "presentation-gamemodes",
	emitters: ["titan-hunt"],
	immediate: true,
	limits: { perPlayerPerMinute: 20, perServerPerMinute: 60 },
	payload: HuntCardClaimPayload,
	result: HuntCardClaimResult,
	type: "hunt.card.claim",
});

/** Why the cards drop. Everything but `death` happened in a fight. */
export const HUNT_DROP_WHY = ["death", "left", "team", "class"] as const;

export const HuntCardDropPayload = z.object({
	death: HuntDeathId,
	/** The map that runs now (GetCurrentMap), as in `GET /hunt`. */
	map: z.string().min(1).max(128),
	why: z.enum(HUNT_DROP_WHY),
});
export type HuntCardDrop = z.infer<typeof HuntCardDropPayload>;

export const HuntCardDropResult = z.object({
	/** What lies there now; empty: the player had none, nothing falls. */
	cards: z.array(HuntGroundSchema).max(HUNT_CARDS_MAX),
});

export const huntCardDrop = defineEvent({
	class: "value",
	description:
		"A player who holds cards of The Hunt died, or left a fight (#6859). All their cards of the running hunt leave them and lie on this server until somebody takes them (`hunt.card.claim`) or the time is up. Put cards down only after this answer: without it the player keeps them. The same `death` again gets the same answer.",
	domain: "presentation-gamemodes",
	emitters: ["titan-hunt"],
	immediate: true,
	limits: { perPlayerPerMinute: 20, perServerPerMinute: 60 },
	payload: HuntCardDropPayload,
	result: HuntCardDropResult,
	type: "hunt.card.drop",
});
