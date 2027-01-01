// Items of a payment or a gift that is not finished: no withdrawal may use
// them, and while the bot can't tell which ones they are, nothing is claimed.
import { describe, expect, test } from "bun:test";

import { BackendError } from "../src/backend";
import { PayoutSender } from "../src/payouts";
import type { EconItemLike } from "../src/steam-mapping";
import {
	type PayoutManager,
	type PayoutOffer,
	SteamPayouts,
} from "../src/steam-payouts";
import { uncreditedItems } from "../src/uncredited";
import { type OfferItem, OfferState, TradeStatus } from "../src/validator";
import { FakeBackend } from "./fake-backend";
import { FakeOrderBackend } from "./fake-order-offers";
import { FakePayoutBackend, FakePayoutSteam } from "./fake-payouts";
import { captureLogger, FakeSteam, metal, metals, offer } from "./fixtures";

const DOWN = new BackendError(503, "UNAVAILABLE", "down");

/** The bot's Steam account and backpack, wired as in index.ts. */
function setup() {
	const backend = new FakeBackend();
	const orderOffers = new FakeOrderBackend();
	const steam = new FakeSteam();
	const own = metal();
	const backpack: EconItemLike[] = [own];
	/** Offers of the bot that are still out. */
	const live: Partial<PayoutOffer>[] = [];
	const manager: PayoutManager = {
		createOffer: () => {
			throw new Error("no offer is made here");
		},
		getOffer: (_id, cb) => cb(new Error("not used"), {} as PayoutOffer),
		getOffers: (_filter, _since, cb) => cb(null, live as PayoutOffer[], []),
		on: () => undefined,
	};
	const payouts = new SteamPayouts({
		backpack: { read: () => Promise.resolve([...backpack]) },
		enabled: true,
		isStopped: () => false,
		manager,
	});
	payouts.leaveOut((out) =>
		uncreditedItems({ backend, live: out, orderOffers, steam })
	);
	/** An offer of a player that Steam shows as accepted; its items are here. */
	const arrived = (items: OfferItem[], isOurOffer = false) => {
		const made = steam.add(
			offer({ isOurOffer, itemsToReceive: items, state: OfferState.Accepted })
		);
		const got = items.map((i) => ({ ...i, assetid: `9${i.assetid}` }));
		backpack.push(...got);
		return { got: got.map((i) => i.assetid), id: made.id };
	};
	const free = async () => (await payouts.freeItems()).map((i) => i.assetid);
	return { arrived, backend, free, live, orderOffers, own, payouts, steam };
}

describe("items that are not credited yet", () => {
	test("of a paid order: left out by their new ids, free once it is credited", async () => {
		const { arrived, backend, free, own } = setup();
		const { got, id } = arrived(metals(2));
		const order = backend.addOrder({ status: "accepted", tradeOfferId: id });
		expect(await free()).toEqual([own.assetid]);
		order.status = "fulfilled";
		expect(await free()).toEqual([own.assetid, ...got]);
	});

	test("of an order on hold that staff accepted on Steam: left out", async () => {
		const { arrived, backend, free, own } = setup();
		const { id } = arrived(metals(2));
		backend.addOrder({ status: "held", tradeOfferId: id });
		expect(await free()).toEqual([own.assetid]);
	});

	test("of a donation that is not written down yet: left out", async () => {
		const { arrived, backend, free, own } = setup();
		const { got, id } = arrived(metals(1));
		await backend.decideDonation({
			items: [],
			message: "",
			partner: "1",
			tradeOfferId: id,
		});
		expect(await free()).toEqual([own.assetid]);
		backend.donations.clear();
		expect(await free()).toEqual([own.assetid, ...got]);
	});

	test("of the bot's own offer the player just accepted: left out", async () => {
		const { arrived, free, orderOffers, own } = setup();
		const { id } = arrived(metals(2), true);
		orderOffers.add({ state: "sent", tradeOfferId: id });
		expect(await free()).toEqual([own.assetid]);
	});

	test("a trade Steam took back: its items are not used either", async () => {
		const { arrived, backend, free, own, steam } = setup();
		const { id } = arrived(metals(1));
		steam.tradeStatus.set(id, TradeStatus.FullSupportRollback);
		backend.addOrder({ status: "accepted", tradeOfferId: id });
		expect(await free()).toEqual([own.assetid]);
	});
});

describe("offers that brought nothing hold nothing back", () => {
	test.each([
		["open", OfferState.Active],
		["on hold at Steam", OfferState.InEscrow],
		["declined", OfferState.Declined],
	])("%s", async (_name, state) => {
		const { backend, free, own, steam } = setup();
		const { id } = steam.add(offer({ state }));
		backend.addOrder({ status: "accepted", tradeOfferId: id });
		expect(await free()).toEqual([own.assetid]);
		expect(steam.callsOf("getExchange")).toHaveLength(0);
	});

	test("an accepted trade that Steam holds", async () => {
		const { arrived, backend, free, steam } = setup();
		const { id } = arrived([]);
		steam.tradeStatus.set(id, TradeStatus.InEscrow);
		backend.addOrder({ status: "accepted", tradeOfferId: id });
		expect(await free()).toHaveLength(1);
	});

	test("an own offer that still waits for the player is not asked about", async () => {
		const { free, live, orderOffers, own, steam } = setup();
		live.push({ id: "77", itemsToGive: [], state: OfferState.Active });
		orderOffers.add({ state: "sent", tradeOfferId: "77" });
		expect(await free()).toEqual([own.assetid]);
		expect(steam.calls).toHaveLength(0);
	});

	test("a server from before the offers for orders has none", async () => {
		const { free, orderOffers, own } = setup();
		orderOffers.openOrderOffers = () =>
			Promise.reject(new BackendError(404, "HTTP_404", "no such page"));
		expect(await free()).toEqual([own.assetid]);
	});
});

type Made = ReturnType<typeof setup>;
/** A paid order whose trade is not the plain finished one. */
const paid = ({ arrived, backend }: Made, items = metals(2)) => {
	const { id } = arrived(items);
	backend.addOrder({ status: "accepted", tradeOfferId: id });
	return id;
};

const UNCLEAR: [string, (made: Made) => void][] = [
	[
		"Steam is still busy with the trade",
		(made) => {
			paid(made);
			made.steam.exchangeDelayPolls = 99;
		},
	],
	[
		"Steam does not show the trade",
		(made) => {
			paid(made);
			made.steam.exchangeErrors = 99;
		},
	],
	[
		"Steam names no items",
		(made) => {
			made.steam.received.set(paid(made), []);
		},
	],
	[
		"Steam names only some of the items",
		(made) => {
			made.steam.received.set(paid(made), [metal()]);
		},
	],
	[
		"Steam names the ids from before the trade",
		(made) => {
			const items = metals(2);
			made.steam.received.set(paid(made, items), items);
		},
	],
	[
		"Steam does not know the offer",
		(made) => {
			made.backend.addOrder({ status: "accepted", tradeOfferId: "404" });
		},
	],
	[
		"the server does not list the orders",
		(made) => {
			made.backend.unfulfilled = () => Promise.reject(DOWN);
		},
	],
	[
		"the server does not list the donations",
		(made) => {
			made.backend.pendingDonations = () => Promise.reject(DOWN);
		},
	],
	[
		"the server does not list the bot's offers",
		(made) => {
			made.orderOffers.down.add("open");
		},
	],
	[
		"the list of orders is cut off",
		(made) => {
			for (let n = 0; n < 100; n += 1) {
				const { id } = made.steam.add(offer());
				made.backend.addOrder({ id, status: "accepted", tradeOfferId: id });
			}
		},
	],
	[
		"an own offer has no number yet",
		(made) => {
			made.orderOffers.add({ state: "sending" });
		},
	],
];

describe("nothing is claimed while it is not clear what is free", () => {
	test.each(UNCLEAR)("%s", async (_name, prepare) => {
		const made = setup();
		prepare(made);
		await expect(made.payouts.freeItems()).rejects.toThrow();

		const queue = new FakePayoutBackend();
		const steam = new FakePayoutSteam();
		steam.freeItems = () => made.payouts.freeItems();
		const row = queue.add({ refined: 1 });
		const sender = new PayoutSender({
			alert: () => undefined,
			backend: queue,
			enabled: true,
			logger: captureLogger().logger,
			retryBaseMs: 1,
			sleep: () => Promise.resolve(),
			steam,
		});
		await sender.tick();
		expect(queue.calls).not.toContain("claim");
		expect(row.state).toBe("approved");
		expect(steam.sends).toBe(0);
	});
});
