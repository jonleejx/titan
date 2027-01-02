// A piece that is sold at the moment a design with it is worn or saved is left
// out: both write the copy, so the two cannot both go through (#6867). The
// same for a single look: ../sold-while-worn.test.ts.
// Requires the local replica set: bun test apps/server/src/services/flair
import { beforeAll, describe, expect, test } from "bun:test";
import type { ThemeLookInput } from "@hype/contracts/theme-look-schemas";
import { FlairUnlockModel, InventoryItemModel } from "@hype/db";
import { withTransaction } from "@hype/db/lib/tx";
import { sleep } from "bun";

import { makeUser, profileOf, setupTestDb } from "../../commerce/test-helpers";
import { ensureSiteItems } from "../../inventory/site-items";
import { itemiseFlairUnlocks } from "../../inventory/site-unlocks";
import { equippedFlair } from "../flair";
import { takeOffLostLook } from "../lost-look";
import {
	createDesign,
	type DesignOwner,
	saveDesign,
	wearDesign,
} from "./designs";

setupTestDb("own-theme-sold");

const DAY_MS = 86_400_000;
const NAME = "Winter";
const RING = "frame-ring";

const PLAIN: ThemeLookInput = {
	day: { button: "#7a4300", card: "#ffffff", page: "#f4efe4", text: "#221a10" },
	motion: "snow",
	night: {
		button: "#ffc46b",
		card: "#1d2230",
		page: "#10131c",
		text: "#f2f4fa",
	},
	pieces: {},
	scene: { id: "2fort", kind: "ready" },
};
const RINGED: ThemeLookInput = { ...PLAIN, pieces: { frame: RING } };

beforeAll(async () => {
	await ensureSiteItems();
}, 60_000);

async function ringOwner(): Promise<DesignOwner> {
	const plusUntil = new Date(Date.now() + 30 * DAY_MS);
	const userId = await makeUser({}, { plusUntil });
	const steamId = (await profileOf(userId))?.steamId ?? "";
	await FlairUnlockModel.create({ itemId: RING, steamId });
	await itemiseFlairUnlocks(steamId);
	expect(await InventoryItemModel.countDocuments({ userId })).toBe(1);
	return { plusUntil, steamId, userId };
}

async function designOf(owner: DesignOwner, look: ThemeLookInput) {
	const { id } = await createDesign(owner, { look, name: NAME });
	await saveDesign(owner, id, { look, name: NAME });
	return id;
}

/** Sells the ring, and does `work` before the sale is through. */
async function whileSold<T>(
	{ userId }: DesignOwner,
	work: () => Promise<T>
): Promise<T> {
	let working: Promise<T> | undefined;
	await withTransaction(async (session) => {
		await InventoryItemModel.deleteMany({ userId }, { session });
		await takeOffLostLook(userId, session);
		working ??= work();
		// Time to do it before the sale commits.
		await Promise.race([working, sleep(150)]);
	});
	return await (working ?? work());
}

const wornPieces = async ({ steamId }: DesignOwner) =>
	(await equippedFlair(steamId)).own?.look.pieces;

describe("a design with a piece that has a copy", () => {
	test("is worn with the piece while the player has it", async () => {
		const owner = await ringOwner();
		await wearDesign(owner, await designOf(owner, RINGED));
		expect(await wornPieces(owner)).toEqual({ frame: RING });
	});

	test("is worn without a piece that is sold meanwhile", async () => {
		const owner = await ringOwner();
		const id = await designOf(owner, RINGED);
		await whileSold(owner, () => wearDesign(owner, id));
		expect(await wornPieces(owner)).toEqual({});
	});

	test("is saved without a piece that is sold meanwhile", async () => {
		const owner = await ringOwner();
		const id = await designOf(owner, PLAIN);
		await wearDesign(owner, id);
		const { design, dropped } = await whileSold(owner, () =>
			saveDesign(owner, id, { look: RINGED, name: NAME })
		);
		expect(dropped).toEqual(["frame"]);
		expect(design.look?.pieces).toEqual({});
		expect(await wornPieces(owner)).toEqual({});
	});
});
