// Withdrawal offers that Steam shows after the bot gave up on them: they are the
// bot's own, never pay, and are taken back. Anything else stays an intruder's.
import { describe, expect, test } from "bun:test";

import { BackendError } from "../src/backend";
import { PayoutSender } from "../src/payouts";
import type { SentOffer } from "../src/steam-payouts";
import { OfferState } from "../src/validator";
import { FakePayoutBackend, FakePayoutSteam } from "./fake-payouts";
import { captureLogger, metals, OTHER, PARTNER } from "./fixtures";

const MINUTE = 60_000;
const DOWN = new BackendError(503, "UNAVAILABLE", "down");
const ORDER_ID = "65a1b2c3d4e5f60718293a4b";
const MESSAGE = `titan.tf withdrawal ${ORDER_ID}`;

function setup() {
	const backend = new FakePayoutBackend();
	const steam = new FakePayoutSteam();
	const { logger } = captureLogger();
	const alerts: string[] = [];
	let now = Date.now();
	backend.now = () => now;
	steam.now = () => now;
	/** A new sender knows nothing of the last one: the bot after a restart. */
	const start = (enabled = true) =>
		new PayoutSender({
			alert: (event) => alerts.push(event),
			backend,
			enabled,
			logger,
			now: () => now,
			retryBaseMs: 1,
			sleep: () => Promise.resolve(),
			steam,
		});
	const advance = (ms: number) => {
		now += ms;
	};
	const row = backend.add({ message: MESSAGE, orderId: ORDER_ID });
	/** Steam shows an offer from the bot's account. */
	const show = (over: Partial<SentOffer> = {}): SentOffer => {
		const offer: SentOffer = {
			createdAt: now,
			id: String(9_100_000_000 + steam.offers.size),
			itemsToGive: metals(3),
			itemsToReceive: 0,
			message: MESSAGE,
			partner: PARTNER,
			state: OfferState.Active,
			...over,
		};
		steam.offers.set(offer.id, offer);
		return offer;
	};
	return { advance, alerts, backend, row, sender: start(), show, start, steam };
}

/** Steam did not answer the send, and no offer was found for ten minutes. */
async function gaveUp() {
	const made = setup();
	const { advance, alerts, row, sender, steam } = made;
	steam.sendMode = "failed";
	await sender.tick();
	advance(11 * MINUTE);
	await sender.tick();
	expect(row).toMatchObject({ reason: "SEND_UNCLEAR", state: "review" });
	expect(steam.sends).toBe(1);
	alerts.length = 0;
	return made;
}

/** Staff took the withdrawal back while its send had no answer. */
async function takenBack() {
	const made = setup();
	const { alerts, row, sender, steam } = made;
	steam.sendMode = "failed";
	await sender.tick();
	expect(row.state).toBe("sending");
	row.state = "review";
	row.reason = "STAFF";
	alerts.length = 0;
	return made;
}

type Made = Awaited<ReturnType<typeof gaveUp>>;
const BOTS: [string, (made: Made) => PayoutSender][] = [
	["in the same run", (made) => made.sender],
	["after a restart", (made) => made.start()],
	["after a restart with sending switched off", (made) => made.start(false)],
];

describe.each(BOTS)("a late offer %s", (_name, botOf) => {
	test("is the bot's own and taken back at once; staff are told once", async () => {
		const made = await gaveUp();
		const { alerts, row, show, steam } = made;
		const bot = botOf(made);
		const late = show();
		// It does not pay the withdrawal, and it is no intruder's.
		expect(await bot.owns(late.id)).toBe(false);
		expect(
			await Promise.all([bot.cancelling(late.id), bot.cancelling(late.id)])
		).toEqual([true, true]);
		expect(late.state).toBe(OfferState.Canceled);
		await bot.tick();
		await bot.tick();
		expect(await bot.cancelling(late.id)).toBe(true);
		expect(row).toMatchObject({
			offerIds: [late.id],
			reason: "SEND_UNCLEAR",
			state: "review",
			tradeOfferId: null,
		});
		expect(alerts).toEqual(["payout.found_late"]);
		expect(steam.sends).toBe(1);
	});

	test("also when the player has the gems again", async () => {
		const made = await gaveUp();
		made.row.state = "returned";
		const late = made.show();
		expect(await botOf(made).cancelling(late.id)).toBe(true);
		expect(late.state).toBe(OfferState.Canceled);
		expect(made.row.state).toBe("returned");
	});

	test("also when staff had taken the withdrawal back", async () => {
		const made = await takenBack();
		const bot = botOf(made);
		const late = made.show();
		expect(await bot.owns(late.id)).toBe(false);
		expect(await bot.cancelling(late.id)).toBe(true);
		expect(late.state).toBe(OfferState.Canceled);
		expect(made.row).toMatchObject({ reason: "STAFF", state: "review" });
	});

	test("is followed until Steam shows it closed", async () => {
		const made = await gaveUp();
		const { alerts, show, steam } = made;
		const bot = botOf(made);
		const late = show();
		steam.cancelError = new Error("Steam said no");
		expect(await bot.cancelling(late.id)).toBe(true);
		await bot.tick();
		expect(late.state).toBe(OfferState.Active);
		late.state = OfferState.Accepted; // the player was faster
		await bot.tick();
		await bot.tick();
		expect(alerts).toEqual(["payout.found_late", "payout.leftover_accepted"]);
	});

	test.each<[string, Partial<SentOffer>]>([
		["goes to somebody else", { partner: OTHER }],
		["gives something else", { itemsToGive: metals(4) }],
		["asks for an item", { itemsToReceive: 1 }],
		["has another text", { message: "hello" }],
		["names no withdrawal", { message: `${MESSAGE.slice(0, -1)}c` }],
	])("that %s is an intruder's", async (_case, over) => {
		const made = await gaveUp();
		const bot = botOf(made);
		const foreign = made.show(over);
		expect(await bot.owns(foreign.id)).toBe(false);
		expect(await bot.cancelling(foreign.id)).toBe(false);
		expect(made.alerts).toEqual([]);
	});

	test("is an intruder's when the bot has found its only one already", async () => {
		const made = await gaveUp();
		const bot = botOf(made);
		expect(await bot.cancelling(made.show().id)).toBe(true);
		expect(await bot.cancelling(made.show().id)).toBe(false);
	});

	test("for a withdrawal that was delivered is an intruder's", async () => {
		const made = setup();
		const { row, sender, show, steam } = made;
		await sender.tick();
		const [paid] = steam.offers.values();
		expect(row.tradeOfferId).toBe(paid?.id as string);
		if (paid) {
			paid.state = OfferState.Accepted;
		}
		await sender.tick();
		expect(row.state).toBe("done");
		const bot = botOf(made);
		const copy = show();
		expect(await bot.owns(copy.id)).toBe(false);
		expect(await bot.cancelling(copy.id)).toBe(false);
		expect(row).toMatchObject({ offerIds: [], state: "done" });
	});

	test("next to one that is still out is an intruder's, and closes nothing", async () => {
		const made = setup();
		const { row, sender, show } = made;
		await sender.tick();
		expect(row.state).toBe("sent");
		const bot = botOf(made);
		const copy = show();
		expect(await bot.owns(copy.id)).toBe(false);
		expect(await bot.cancelling(copy.id)).toBe(false);
		expect(row).toMatchObject({ offerIds: [], state: "sent" });
	});
});

describe("the server is away", () => {
	test("this run knows its late offer all the same, and reports it later", async () => {
		const { backend, row, sender, show } = await gaveUp();
		backend.outage = DOWN;
		const late = show();
		expect(await sender.owns(late.id)).toBe(false);
		expect(await sender.cancelling(late.id)).toBe(true);
		expect(late.state).toBe(OfferState.Canceled);
		expect(row.offerIds).toEqual([]);
		backend.outage = null;
		await sender.tick();
		expect(row).toMatchObject({
			offerIds: [late.id],
			reason: "SEND_UNCLEAR",
			state: "review",
		});
	});

	test("after a restart nobody can tell: an intruder's", async () => {
		const { backend, show, start } = await gaveUp();
		backend.outage = DOWN;
		expect(await start().cancelling(show().id)).toBe(false);
	});

	test("within the ten minutes the offer still pays the withdrawal", async () => {
		const { backend, row, sender, steam } = setup();
		steam.sendMode = "lost";
		await sender.tick();
		const [offer] = steam.offers.values();
		const offerId = offer?.id as string;
		backend.outage = DOWN;
		expect(await sender.owns(offerId)).toBe(true);
		backend.outage = null;
		await sender.tick();
		expect(row).toMatchObject({ state: "sent", tradeOfferId: offerId });
		expect(steam.cancels).toBe(0);
		expect(steam.sends).toBe(1);
	});
});

describe("a late offer Steam does not name by itself", () => {
	test("accepted at once: the bot finds it on its next look, staff are told once", async () => {
		const { advance, alerts, row, sender, show, steam } = await gaveUp();
		await sender.tick();
		const late = show({ state: OfferState.Accepted });
		for (let look = 0; look < 3; look += 1) {
			advance(11 * MINUTE);
			// biome-ignore lint/performance/noAwaitInLoops: one look after the other
			await sender.tick();
		}
		expect(alerts).toEqual(["payout.found_late", "payout.leftover_accepted"]);
		expect(row).toMatchObject({ offerIds: [late.id], state: "review" });
		expect(steam.sends).toBe(1);
	});
});

test("a cut-off list of open withdrawals answers nothing", async () => {
	const { backend, row, show, start } = await gaveUp();
	for (let n = 0; n < 100; n += 1) {
		backend.add({ state: "sent", tradeOfferId: `${n}` });
	}
	expect(await start().cancelling(show().id)).toBe(false);
	expect(row.offerIds).toEqual([]);
});
