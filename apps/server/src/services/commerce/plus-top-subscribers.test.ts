// Top subscribers of the Titan+ page: a name can start with a colour code
// ("<#ef8141>Name"), which the page showed as text, and payments in Singapore
// dollars were added up as US dollars.
import { beforeEach, expect, spyOn, test } from "bun:test";
import { DonationModel, FxRateModel, ProfileModel } from "@hype/db";

import { clearCache } from "../stats/cache";
import { topSubscribers } from "./plus";
import { makeUser, setupTestDb } from "./test-helpers";

setupTestDb("plus_top_subscribers");
beforeEach(() => clearCache("plus:"));

async function subscriber(name: string, amountCents: number) {
	const userId = await makeUser({}, { name });
	await DonationModel.create({ amountCents, currency: "USD", userId });
}

test("names come without colour codes, most paid first", async () => {
	await subscriber("<#ef8141>Test Player", 300);
	await subscriber("Plain Name", 200);
	await subscriber("<#ef8141>", 100);
	const rows = await topSubscribers();
	expect(rows.map((row) => row.name)).toEqual([
		"Test Player",
		"Plain Name",
		"Unknown",
	]);
});

test("Singapore dollars count at their worth in US dollars", async () => {
	await FxRateModel.create({ day: "2024-01-10", perUsd: { SGD: 1.25 } });
	const paid = async (name: string, amountCents: number, currency: string) => {
		const userId = await makeUser({}, { name });
		const date = new Date("2024-01-11T12:00:00.000Z");
		await DonationModel.create({ amountCents, currency, date, userId });
		return userId;
	};
	await paid("Old Site", 100_000, "SGD");
	await paid("New Site", 90_000, "USD");
	const both = await paid("Both", 50_000, "SGD");
	await DonationModel.create({
		amountCents: 1000,
		currency: "USD",
		userId: both,
	});
	const rows = await topSubscribers(3);
	expect(rows.map((row) => [row.name, row.totalCents])).toEqual([
		["New Site", 90_000],
		["Old Site", 80_000],
		["Both", 41_000],
	]);
});

test("the next visit does not read every payment again, but shows a new name", async () => {
	const userId = await makeUser({}, { name: "First Name" });
	await DonationModel.create({ amountCents: 500_000, currency: "USD", userId });
	expect((await topSubscribers(1)).map((row) => row.name)).toEqual([
		"First Name",
	]);
	await ProfileModel.updateOne({ userId }, { $set: { name: "New Name" } });
	const read = spyOn(DonationModel, "find");
	try {
		const rows = await topSubscribers(1);
		expect(rows.map((row) => [row.name, row.totalCents])).toEqual([
			["New Name", 500_000],
		]);
		expect(read).not.toHaveBeenCalled();
	} finally {
		read.mockRestore();
	}
});
