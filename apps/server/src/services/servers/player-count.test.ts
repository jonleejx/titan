// GET /api/servers/playercount counts the servers of the public list only, and
// every person once.
import { afterAll, beforeAll, expect, test } from "bun:test";

import { GameServerModel, mongoose, ProfileModel } from "@hype/db";

import {
	clearTestDatabase,
	resetTestDatabase,
	SERVER_TEST_DB_URL,
} from "../../testing/db";
import { seedLive } from "./live-state/testing";
import { getPlayerCount } from "./player-count";

beforeAll(async () => {
	await mongoose.connect(SERVER_TEST_DB_URL);
	await resetTestDatabase();
}, 60_000);

afterAll(async () => {
	await clearTestDatabase();
	await mongoose.disconnect();
});

test("a server that is switched off is not in the player count", async () => {
	const listed = await GameServerModel.create({ address: "10.8.0.1:27015" });
	const off = await GameServerModel.create({
		address: "10.8.0.2:27015",
		enabled: false,
	});
	await seedLive(listed._id, { connecting: 1, players: 3 });
	await seedLive(off._id, { players: 5 });
	expect(await getPlayerCount()).toMatchObject({ ingame: 4, servers: 1 });
});

test("someone who plays with the website open is counted once", async () => {
	const before = await getPlayerCount();
	const server = await GameServerModel.create({ address: "10.8.0.3:27015" });
	await seedLive(server._id, {
		playerList: [
			{ class: 5, sessionTime: 600, steamId: "[U:1:39738593]", team: 2 },
		],
		players: 1,
	});
	const visitor = (steamId: string, minutesAgo: number) => ({
		lastSeenWebAt: new Date(Date.now() - minutesAgo * 60_000),
		name: steamId,
		steamId,
		userId: new mongoose.Types.ObjectId(),
	});
	await ProfileModel.collection.insertMany([
		// The player above, with the website open.
		visitor("76561198000004321", 1),
		visitor("76561198000004322", 1),
		visitor("76561198000004323", 31),
	]);
	const after = await getPlayerCount();
	expect(after.ingame).toBe(before.ingame + 1);
	expect(after.web).toBe(before.web + 2);
	expect(after.total).toBe(before.total + 2);
});
