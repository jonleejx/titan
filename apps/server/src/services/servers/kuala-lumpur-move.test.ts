// The servers that moved to Kuala Lumpur get Malaysia's code, flag and name
// (#1190), once; every other server stays. Against the local replica set
// (throwaway database).
import {
	afterAll,
	beforeAll,
	beforeEach,
	expect,
	setDefaultTimeout,
	test,
} from "bun:test";
import { GameServerModel, mongoose } from "@hype/db";

import {
	clearTestDatabase,
	resetTestDatabase,
	SERVER_TEST_DB_URL,
} from "../../testing/db";
import { serverRegion } from "./format";
import {
	moveToKualaLumpurOnce,
	resetKualaLumpurMoveMemo,
} from "./kuala-lumpur-move";

setDefaultTimeout(60_000);

const servers = () => GameServerModel.collection;
const markers = () => mongoose.connection.collection("data_migrations");

beforeAll(async () => {
	await mongoose.connect(SERVER_TEST_DB_URL);
	await resetTestDatabase();
	await GameServerModel.createCollection();
	await markers().insertOne({ at: new Date() });
});

afterAll(async () => {
	await clearTestDatabase();
	await mongoose.disconnect();
});

beforeEach(async () => {
	await Promise.all([servers().deleteMany({}), markers().deleteMany({})]);
	resetKualaLumpurMoveMemo();
});

async function addServer(address: string, alias: string, countryId = "HK") {
	const { insertedId } = await servers().insertOne({
		address,
		alias,
		countryId,
		flagId: countryId.toLowerCase(),
		region: "SEA",
	});
	return insertedId;
}

async function rowOf(id: unknown) {
	const row = await servers().findOne({ _id: id as never });
	return {
		alias: row?.alias,
		countryId: row?.countryId,
		flagId: row?.flagId,
		region: row?.region,
	};
}

test("the moved servers say Malaysia and list under Southeast Asia, others stay", async () => {
	const mvm = await addServer("mvm.titan.tf:27015", "titan.tf HK | MvM");
	const idle = await addServer("idle.titan.tf:27015", "");
	const x1000 = await addServer("x1000.titan.tf:27015", "titan.tf HK | x1000");
	const other = await addServer("other.titan.tf:27015", "titan.tf HK | Other");
	const changed = await moveToKualaLumpurOnce();
	expect(changed?.toSorted()).toEqual(
		[String(mvm), String(idle), String(x1000)].toSorted()
	);
	expect(await rowOf(mvm)).toEqual({
		alias: "titan.tf MY | MvM",
		countryId: "MY",
		flagId: "my",
		region: "SEA",
	});
	expect(await rowOf(idle)).toEqual({
		alias: "",
		countryId: "MY",
		flagId: "my",
		region: "SEA",
	});
	expect(serverRegion(await rowOf(mvm))).toBe("SEA");
	expect(await rowOf(x1000)).toEqual({
		alias: "titan.tf MY | x1000",
		countryId: "MY",
		flagId: "my",
		region: "SEA",
	});
	expect(await rowOf(other)).toEqual({
		alias: "titan.tf HK | Other",
		countryId: "HK",
		flagId: "hk",
		region: "SEA",
	});
});

test("a server staff already gave another country stays", async () => {
	const picked = await addServer("mvm.titan.tf:27015", "titan.tf SG", "SG");
	expect(await moveToKualaLumpurOnce()).toEqual([]);
	expect((await rowOf(picked)).countryId).toBe("SG");
});

test("the x1000 step still runs where the first step ran before", async () => {
	await markers().insertOne({
		_id: "server-kuala-lumpur-move" as never,
		at: new Date(),
	});
	const mvm = await addServer("mvm.titan.tf:27015", "titan.tf HK | MvM");
	const x1000 = await addServer("x1000.titan.tf:27015", "titan.tf HK | x1000");
	expect(await moveToKualaLumpurOnce()).toEqual([String(x1000)]);
	expect((await rowOf(mvm)).countryId).toBe("HK");
	expect((await rowOf(x1000)).countryId).toBe("MY");
});

test("it runs once: a later staff edit stays", async () => {
	expect(await moveToKualaLumpurOnce()).toEqual([]);
	const later = await addServer("mvm.titan.tf:27015", "titan.tf HK | MvM");
	expect(await moveToKualaLumpurOnce()).toBeNull();
	resetKualaLumpurMoveMemo();
	expect(await moveToKualaLumpurOnce()).toBeNull();
	expect((await rowOf(later)).countryId).toBe("HK");
});
