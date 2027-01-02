// Two staff members who open the same staff vote of a weapon change: the values
// of the second one do not replace those of the first unseen (titantf/titan#6964).
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import type { BalanceAttribute } from "@hype/contracts/balance/lists";
import type { BalanceSuggestion } from "@hype/contracts/balance/suggestions";

import type { AppEnv } from "../lib/http";
import { addVoters, settleByVote } from "../testing/staff-vote";
import {
	buildApp,
	connect,
	db,
	disconnect,
	errorCode,
	freshData,
	send,
} from "./servers/admin/maps-commands.testing";

const { Hono } = await import("hono");
const { onError } = await import("../lib/http");
const { balanceRoutes } = await import("./balance");
const { closeBalanceVotes } = await import(
	"../services/balance/suggestion-decisions"
);

const {
	BalanceSuggestionModel,
	BalanceVersionModel,
	BalanceVoteModel,
	mongoose,
	UpdateEntryModel,
} = db;
const admin = buildApp("admin");

/** The player routes, signed in as a player. */
const site = new Hono<AppEnv>();
site.use(async (c, next) => {
	c.set("user", {
		id: String(new mongoose.Types.ObjectId()),
		name: "Player",
		role: "user",
	} as unknown as NonNullable<AppEnv["Variables"]["user"]>);
	await next();
});
site.route("/", balanceRoutes);
site.onError(onError);

beforeAll(connect, 60_000);
beforeEach(async () => {
	await freshData();
	await addVoters();
	await Promise.all([
		BalanceSuggestionModel.deleteMany({}),
		BalanceVersionModel.deleteMany({}),
		BalanceVoteModel.deleteMany({}),
		UpdateEntryModel.deleteMany({}),
	]);
});
afterAll(disconnect);

const bat = (damage: string): BalanceAttribute[] => [
	{ name: "fire rate bonus", value: "0.4" },
	{ name: "damage bonus", value: damage },
];
/** Other values, by staff who looked at this revision of the staff vote. */
const propose = (id: string, damage: string, revision: number | null) =>
	send(admin, "PUT", `/admin/balance/suggestions/${id}/proposal`, {
		attributes: bat(damage),
		base: 0,
		note: "",
		revision,
	});

test("other values do not replace the ones other staff set meanwhile", async () => {
	const made = await send(site, "POST", "/x1000/suggestions", {
		attributes: bat("8"),
		base: 0,
		id: "tf_weapon_bat",
		reason: "It is too strong",
	});
	expect(made.status).toBe(200);
	const { id } = (await made.json()) as BalanceSuggestion;
	// The players voted for it, so it waits for the staff vote.
	await BalanceSuggestionModel.updateOne(
		{ _id: id },
		{ closesAt: new Date(Date.now() - 1000), downvotes: 0, upvotes: 10 }
	);
	await closeBalanceVotes();

	// Both opened the same vote; the second one saves last.
	expect((await propose(id, "9", 1)).status).toBe(200);
	for (const seen of [1, null]) {
		// biome-ignore lint/performance/noAwaitInLoops: one after the other
		const late = await propose(id, "7", seen);
		expect(late.status).toBe(409);
		expect(await errorCode(late)).toBe("REVIEW_CHANGED");
	}
	// Who has seen those values may change them.
	expect((await propose(id, "10", 2)).status).toBe(200);
	await settleByVote(id);
	const read = await site.request(`/suggestions/${id}`);
	expect(((await read.json()) as BalanceSuggestion).accepted).toEqual(
		bat("10")
	);
});
