// What was read or taken back closes where it is still shown (#6966). Push
// services are faked; the browser a chat or ticket is read in is never told.
import { describe, expect, test } from "bun:test";
import { MAX_SHOWN_IDS } from "@hype/contracts/push";

import {
	addBrowser,
	bell,
	call,
	db,
	dispatch,
	fakeServices,
	makePlayer,
	type Player,
	setupPushDatabase,
	shownIn,
} from "./testing/browsers";

const { summaryPush } = await import("./summary");
const { CLEARS_PER_DAY, clearTakenBack } = await import("./web-dispatch");
const {
	mongoose,
	NotificationModel,
	RateLimitModel,
	WebPushSubscriptionModel,
} = db;

setupPushDatabase();

/** Silent pushes the browser behind `endpoint` used up today. */
async function clearsUsed(endpoint: string): Promise<number> {
	const browser = await WebPushSubscriptionModel.findOne({ endpoint }).lean();
	return RateLimitModel.countDocuments({
		key: { $regex: `^webpush:clear:${String(browser?._id)}` },
	});
}

async function untilEmpty(endpoint: string): Promise<void> {
	for (let i = 0; i < 100; i += 1) {
		// biome-ignore lint/performance/noAwaitInLoops: waits for the clear
		if ((await shownIn(endpoint)).length === 0) {
			return;
		}
		await new Promise((resolve) => setTimeout(resolve, 20));
	}
	throw new Error("still shown");
}

describe("read in this browser", () => {
	/** Shows `row` in the player's Chrome, then reads it there. */
	async function readHere(
		player: Player,
		row: Record<string, unknown>,
		read: () => Response | Promise<Response>
	) {
		const chrome = await addBrowser(player);
		await NotificationModel.create({
			category: "activity",
			message: "m",
			recipientId: player.id,
			title: "t",
			...row,
		});
		await dispatch();
		expect(await shownIn(chrome)).toHaveLength(1);
		const res = await read();
		expect(res.status).toBe(200);
		await untilEmpty(chrome);
		expect(await clearsUsed(chrome)).toBe(0);
	}

	test("a chat uses none of its silent pushes", async () => {
		const [ana, ben] = [await makePlayer(), await makePlayer()];
		await readHere(ben, { senderId: ana.id, type: "social.message" }, () =>
			call("PUT", `/api/social/messages/${ana.steamId}/read`, ben, { seq: 1 })
		);
	});

	test("a ticket uses none of its silent pushes", async () => {
		const player = await makePlayer();
		await readHere(
			player,
			{
				category: "support",
				payload: { ref: 12 },
				type: "support.ticket.reply",
			},
			() =>
				call("POST", "/api/support/tickets/12/read", player, {
					at: new Date(Date.now() + 1000).toISOString(),
				})
		);
	});
});

describe("taken back", () => {
	test("closes in the browsers that show it, and nothing else does", async () => {
		const player = await makePlayer();
		const chrome = await addBrowser(player);
		const safari = await addBrowser(player, { host: "web.push.apple.com" });
		const [gone, stays] = [await bell(player), await bell(player)];
		await dispatch();
		const services = fakeServices();
		expect(await clearTakenBack({ send: services.send })).toEqual({ told: 0 });
		expect(services.calls).toEqual([]);

		await NotificationModel.deleteOne({ _id: gone });
		expect(await clearTakenBack({ send: services.send })).toEqual({ told: 1 });
		expect(services.calls).toEqual([chrome]);
		expect(await shownIn(chrome)).toEqual([stays]);
		expect(await shownIn(safari)).toEqual([stays]);
		// Once: the next run finds nothing.
		expect(await clearTakenBack({ send: services.send })).toEqual({ told: 0 });
		expect(services.calls).toHaveLength(1);
	});

	test("counts as a silent push of the day", async () => {
		const player = await makePlayer();
		const chrome = await addBrowser(player);
		const services = fakeServices();
		for (let i = 0; i <= CLEARS_PER_DAY; i += 1) {
			// biome-ignore lint/performance/noAwaitInLoops: one after another
			const id = await bell(player);
			await dispatch();
			await NotificationModel.deleteOne({ _id: id });
			await clearTakenBack({ send: services.send });
			expect(await shownIn(chrome)).toEqual([]);
		}
		expect(services.calls).toHaveLength(CLEARS_PER_DAY);
	});
});

test("a summary names the newest notifications it stands for", () => {
	const ids = Array.from({ length: MAX_SHOWN_IDS + 5 }, () =>
		String(new mongoose.Types.ObjectId())
	);
	const push = summaryPush(ids);
	expect(push.title).toBe(`You have ${ids.length} new notifications`);
	expect(push.data.notificationIds).toEqual(ids.slice(5));
});
