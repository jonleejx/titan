// The modes of the daily raid (./raid-pool.ts), also right after the API was
// away, before it looked at a game server again (#6979).
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";

import { DAILY_RAID_GAMEMODES, mongoose, ServerLiveModel } from "@hype/db";

import { clearTestDatabase, SERVER_TEST_DB_URL } from "../../testing/db";
import { seedLive } from "../servers/live-state/testing";
import { liveRaidPool } from "./raid-pool";

const HOUR = 3_600_000;
const NOW = new Date("2027-01-15T03:00:00.000Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);

/** A server of this name whose plugin last reported at `at`. */
async function server(hostname: string, at: Date) {
	const id = new mongoose.Types.ObjectId();
	await seedLive(id, { hostname }, at);
	return id;
}

/** What the poller found when it asked the server just now. */
const polled = (serverId: mongoose.Types.ObjectId, online: boolean) =>
	ServerLiveModel.updateOne(
		{ serverId },
		{ $set: { "a2s.polledAt": NOW, online } }
	);

beforeAll(async () => {
	await mongoose.connect(SERVER_TEST_DB_URL);
}, 60_000);
beforeEach(async () => {
	await ServerLiveModel.deleteMany({});
});
afterAll(async () => {
	await clearTestDatabase();
	await mongoose.disconnect();
}, 60_000);

test("after three hours away only the modes that ran before count", async () => {
	await server("Titan.TF | Machine Attacks", ago(3 * HOUR));
	await server("Titan.TF | Idle", ago(3 * HOUR));
	await server("Titan.TF | Dodgeball", ago(48 * HOUR));
	expect(await liveRaidPool(NOW)).toEqual(["Machine Attacks"]);
});

test("once the servers were asked, one that is down does not count", async () => {
	const up = await server("Titan.TF | Machine Attacks", ago(HOUR));
	const down = await server("Titan.TF | Dodgeball", ago(HOUR));
	await polled(up, true);
	await polled(down, false);
	expect(await liveRaidPool(NOW)).toEqual(["Machine Attacks"]);
});

test("without any server every mode is in", async () => {
	await server("Titan.TF | Dodgeball", ago(48 * HOUR));
	expect(await liveRaidPool(NOW)).toEqual(DAILY_RAID_GAMEMODES);
});
