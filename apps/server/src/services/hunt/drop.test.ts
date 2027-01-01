// Hunt Cards that drop when their holder dies (#6859): who can pick them up,
// what happens when nobody does, and that there is always one copy at most.
// What holds a card when it drops is in drop-places.test.ts.
//
// Run: bun test src/services/hunt/drop.test.ts
import {
	beforeAll,
	beforeEach,
	describe,
	expect,
	setDefaultTimeout,
	test,
} from "bun:test";
import {
	HuntCardModel,
	HuntModel,
	InventoryItemModel,
	ItemHistoryModel,
	NotificationModel,
} from "@hype/db";
import {
	type HuntGameResponse,
	HuntGameResponseSchema,
	type HuntGround,
} from "@hype/game-contract";

import type { App } from "../../app";
import {
	A,
	B,
	join,
	ok,
	run,
} from "../game/presentation-gamemodes/presentation-gamemodes.fixtures";
import { clearGameDb, setupGameTests } from "../game/testing/setup";
import { createSimServer, type SimServer } from "../game/testing/sim";
import { cancelHunt } from "./admin";
import { claimHunt } from "./claim";
import { returnDropped } from "./drop";
import { tellDropsSoon } from "./drop-notice";
import {
	cardRow,
	findCard,
	HUNT_TEST_MODELS,
	huntRow,
	MAP,
	makePlayer,
	type Player,
	runHunt,
	STAFF,
	setLive,
	setRun,
} from "./hunt.fixtures";
import { tendHunt } from "./place";
import { publicHunt } from "./view";

setDefaultTimeout(30_000);

const HOUR_MS = 60 * 60_000;
const LONG_AGO = new Date("2026-01-01T00:00:00Z");

let app: App;
let sim: SimServer;
let a: Player;
let b: Player;

const poll = async (
	server: SimServer = sim,
	map = MAP
): Promise<HuntGameResponse> => {
	const res = await server.request("GET", `/hunt?map=${map}`);
	expect(res.status).toBe(200);
	return HuntGameResponseSchema.parse(await res.json());
};

/** `steamId` dies on `sim`; what lies on the ground after it. */
async function die(
	steamId: string,
	more: { death?: string; server?: SimServer; why?: string } = {}
): Promise<HuntGround[]> {
	const r = await run(more.server ?? sim, "hunt.card.drop", steamId, {
		death: more.death ?? "death-1",
		map: MAP,
		why: more.why ?? "death",
	});
	return ok<{ cards: HuntGround[] }>(r).cards;
}

async function take(steamId: string, drop: string, server = sim) {
	const r = await run(server, "hunt.card.claim", steamId, { placement: drop });
	return ok<{ card: number | null; found: number; result: string }>(r);
}

/** How many Hunt Cards they hold, without prizes. */
const copiesOf = async (player: Player) =>
	InventoryItemModel.countDocuments({
		itemId: { $in: await HuntCardModel.distinct("itemId") },
		userId: player.userId,
	});

beforeAll(async () => {
	app = await setupGameTests(HUNT_TEST_MODELS);
}, 120_000);

beforeEach(async () => {
	await clearGameDb();
	a = await makePlayer(A);
	b = await makePlayer(B);
	sim = await createSimServer(app);
	await join(sim, [A, B]);
	await setLive(sim.serverId);
	await runHunt();
	await setRun({ drops: true, dropsFrom: LONG_AGO });
});

describe("a holder dies", () => {
	test("all their cards fall, and the copies end", async () => {
		const serial = await findCard(a, 1);
		await findCard(a, 3);
		await findCard(b, 5);
		expect((await poll()).drops).toEqual({
			holders: [
				{ cards: 2, steamId: A },
				{ cards: 1, steamId: B },
			],
			seconds: 120,
		});
		const ground = await die(A);
		expect(ground.map(({ card }) => card)).toEqual([1, 3]);
		expect(ground.every(({ left }) => left > 100 && left <= 120)).toBe(true);
		expect(await copiesOf(a)).toBe(0);
		expect(await copiesOf(b)).toBe(1);
		const last = await ItemHistoryModel.findOne({ serial })
			.sort({ _id: -1 })
			.lean();
		expect(last).toMatchObject({ event: "revoked", via: "hunt-drop" });
		const after = await poll();
		expect(after.ground.map(({ card }) => card)).toEqual([1, 3]);
		expect(after.drops?.holders).toEqual([{ cards: 1, steamId: B }]);
		expect(
			await NotificationModel.countDocuments({
				recipientId: a.userId,
				type: "hunt.card.dropped",
			})
		).toBe(1);
	});

	test("said twice, it happens once", async () => {
		await findCard(a, 1);
		const [first] = await die(A);
		await findCard(a, 2);
		const again = await die(A);
		expect(again.map(({ drop }) => drop)).toEqual([first?.drop ?? ""]);
		expect(await copiesOf(a)).toBe(1);
	});

	test("nothing falls without cards, while it is off or still to come", async () => {
		expect(await die(A)).toEqual([]);
		await findCard(a, 1);
		for (const rule of [
			{ drops: false },
			{ drops: true, dropsFrom: new Date(Date.now() + HOUR_MS) },
		]) {
			// biome-ignore lint/performance/noAwaitInLoops: one rule after the other
			await setRun(rule);
			expect((await poll()).drops).toBeNull();
			expect(await die(A)).toEqual([]);
		}
		expect(await copiesOf(a)).toBe(1);
	});

	test("the cards of a hunt that is over stay", async () => {
		await findCard(a, 1);
		await cancelHunt(STAFF, 1);
		expect(await die(A)).toEqual([]);
		expect(await copiesOf(a)).toBe(1);
	});
});

describe("picking it up", () => {
	test("another player gets the one copy, and no new card waits for it", async () => {
		await findCard(a, 1);
		const { nextAt } = await huntRow();
		const [card] = await die(A);
		expect(await take(B, card?.drop ?? "")).toEqual({
			card: 1,
			found: 1,
			result: "yours",
		});
		expect([await copiesOf(a), await copiesOf(b)]).toEqual([0, 1]);
		expect(await cardRow(1)).toMatchObject({
			drop: null,
			foundMap: MAP,
			foundSteamId: B,
			pickedUp: true,
		});
		expect((await huntRow()).nextAt).toEqual(nextAt);
		expect((await poll()).ground).toEqual([]);
		// The answer got lost: the same player hears it again.
		expect((await take(B, card?.drop ?? "")).result).toBe("yours");
		expect(await copiesOf(b)).toBe(1);
	});

	test("the old holder can take it back", async () => {
		await findCard(a, 1);
		const [card] = await die(A);
		expect((await take(A, card?.drop ?? "")).result).toBe("yours");
		expect(await copiesOf(a)).toBe(1);
		// And drops it again at the next death.
		const next = await die(A, { death: "death-2" });
		expect(next.map(({ card: number }) => number)).toEqual([1]);
	});

	test("two at once: one gets it", async () => {
		await findCard(a, 1);
		const [card] = await die(A);
		const drop = card?.drop ?? "";
		const rows = [A, B].map((steamId) =>
			sim.emit("hunt.card.claim", steamId, { placement: drop })
		);
		const { results } = await sim.flush();
		const said = rows.map(({ seq }) => {
			const r = results.get(sim.eventId(seq));
			return r ? ok<{ result: string }>(r).result : "";
		});
		expect(said.sort()).toEqual(["gone", "yours"]);
		expect((await copiesOf(a)) + (await copiesOf(b))).toBe(1);
	});

	test("only on the server where it lies", async () => {
		const other = await createSimServer(app);
		await join(other, [B]);
		await findCard(a, 1);
		const [card] = await die(A);
		expect((await poll(other)).ground).toEqual([]);
		expect((await take(B, card?.drop ?? "", other)).result).toBe("gone");
	});
});

describe("nobody picks it up", () => {
	test("after its time it goes back into play, once", async () => {
		await findCard(a, 1);
		await die(A);
		const { drop } = await cardRow(1);
		const until = drop?.until.getTime() ?? 0;
		expect(await returnDropped(new Date(until + 1000))).toBe(0);
		expect(await returnDropped(new Date(until + 20_000))).toBe(1);
		expect(await returnDropped(new Date(until + 30_000))).toBe(0);
		expect(await cardRow(1)).toMatchObject({
			drop: null,
			foundBy: null,
			placement: null,
			serial: null,
		});
		expect((await take(B, drop?.id ?? "")).result).toBe("gone");
		expect((await poll()).ground).toEqual([]);
	});

	test("on the ground it is not hidden somewhere else; after it, it is", async () => {
		await findCard(a, 1);
		await HuntCardModel.updateMany(
			{ card: { $gt: 1 } },
			{ $set: { foundAt: new Date(), foundBy: b.userId } }
		);
		await HuntModel.updateMany({}, { $set: { nextAt: LONG_AGO } });
		await die(A);
		expect((await tendHunt()).hidden).toBe(0);
		const { drop } = await cardRow(1);
		const after = new Date((drop?.until.getTime() ?? 0) + 20_000);
		expect(await returnDropped(after)).toBe(1);
		await HuntModel.updateMany({}, { $set: { nextAt: LONG_AGO } });
		expect((await tendHunt()).hidden).toBe(1);
	});

	test("the map ends: back into play at once", async () => {
		await findCard(a, 1);
		await die(A);
		expect((await poll(sim, "cp_dustbowl")).ground).toEqual([]);
		expect(await cardRow(1)).toMatchObject({ drop: null, foundBy: null });
	});
});

describe("at the same moment", () => {
	test("the win and the death: one of them, never both", async () => {
		for (const card of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
			// biome-ignore lint/performance/noAwaitInLoops: one card after the other
			await findCard(a, card);
		}
		const [win, ground] = await Promise.all([
			claimHunt(a, 1).then(
				() => true,
				() => false
			),
			die(A),
		]);
		const { state } = await huntRow();
		if (win) {
			expect(ground).toEqual([]);
			expect(state).not.toBe("running");
			expect(await copiesOf(a)).toBe(9);
		} else {
			expect(ground).toHaveLength(9);
			expect(state).toBe("running");
			expect(await copiesOf(a)).toBe(0);
		}
	});

	test("staff end the hunt: no card stays on the ground", async () => {
		await findCard(a, 1);
		const [card] = await die(A);
		await cancelHunt(STAFF, 1);
		expect((await cardRow(1)).drop ?? null).toBeNull();
		expect((await take(B, card?.drop ?? "")).result).toBe("gone");
	});
});

describe("what people see", () => {
	test("the page says who dropped it and for how long, not where", async () => {
		await findCard(a, 1);
		await die(A);
		const answer = await publicHunt();
		const card = answer.hunt?.cards[0];
		expect(card?.ground?.by?.steamId).toBe(A);
		expect(card?.foundBy).toBeNull();
		expect(JSON.stringify(answer)).not.toContain(sim.serverId);
		expect(answer.drops).toMatchObject({ on: true, seconds: 120 });
	});

	test("the notice: each holder once, and a line in chat each hour", async () => {
		await findCard(a, 1);
		await findCard(a, 2);
		await findCard(b, 3);
		const from = new Date(Date.now() + 5 * HOUR_MS);
		await setRun({ drops: true, dropsFrom: from });
		expect(await tellDropsSoon()).toBe(2);
		expect(await tellDropsSoon()).toBe(0);
		const line = (await poll()).news.find(({ id }) => id.includes("drops"));
		expect(line?.text).toContain("Hunt Cards drop when their holder dies");
		expect((await publicHunt()).drops).toMatchObject({ on: false });
	});
});
