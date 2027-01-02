// A class with a title of its own (#6957): the game gets it next to the shared
// title, only while the preset differs per class, with everything a shared
// title has. The site keeps showing the shared one.
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "bun:test";
import { loadoutLayer } from "@hype/contracts/preset-ids";

import {
	clearTestDatabase,
	resetTestDatabase,
	SERVER_TEST_DB_URL,
} from "../../testing/db";

process.env.DATABASE_URL = SERVER_TEST_DB_URL;
process.env.JOBS_ENABLED = "false";

const { InventoryItemModel, RoleLevelModel, StoreItemModel } = await import(
	"@hype/db"
);
await import("../../services");
const { equipItem, setActivePreset, unequipSlot } = await import(
	"../inventory"
);
const { changePreset } = await import("../inventory/presets/edit");
const { classTitlesOf, clearEquippedTitleCache, equippedTitleOf } =
	await import("./equipped");
const { gameTitleOf } = await import("./game-tag");
const { ensureGrant, ensureTitleDefinition } = await import("./grants");
const { makePlayer } = await import("./testing");

const ADMIN = { color: "#e7b53b", key: "role.admin", text: "Admin" };
const HERO = { color: "#4fe3d0", key: "hero", text: "Hero" };
const SPONSOR = { color: "#3b9be7", key: "sponsor", text: "Sponsor" };
const TITLE_SLOT = 77;
const SCOUT = 1;
const SPY = 8;
const HEX = /^[0-9A-F]{6}$/;

beforeAll(async () => {
	await resetTestDatabase();
}, 120_000);

beforeEach(async () => {
	await clearTestDatabase();
	clearEquippedTitleCache();
});

afterAll(async () => {
	await clearTestDatabase();
});

/** A player who holds `defs`; `wear` puts one of them on, for a class or for all. */
async function holderOf(...defs: (typeof ADMIN)[]) {
	const player = await makePlayer();
	const owner = { steamId: player.steamId, userId: player.userId };
	for (const def of defs) {
		// biome-ignore lint/performance/noAwaitInLoops: one grant after the other, as in the game
		await ensureTitleDefinition(def);
		await ensureGrant({
			key: def.key,
			silent: true,
			source: "test",
			userId: player.id,
		});
	}
	const copyOf = async (def: typeof ADMIN) => {
		const item = await StoreItemModel.findOne({ titleKey: def.key }).lean();
		const copy = await InventoryItemModel.findOne({
			itemId: item?._id,
			userId: player.userId,
		}).lean();
		if (!copy) {
			throw new Error("the grant made no copy");
		}
		return copy;
	};
	const wear = async (def: typeof ADMIN, classType = 0, preset = 0) =>
		equipItem(
			owner,
			String((await copyOf(def))._id),
			loadoutLayer(preset, classType),
			TITLE_SLOT
		);
	const perClass = (on: boolean, preset = 0) =>
		changePreset(owner, preset, { perClass: on });
	return { copyOf, owner, perClass, player, wear };
}

describe("the titles of single classes", () => {
	test("go to the game while the preset differs per class", async () => {
		const { owner, perClass, player, wear } = await holderOf(ADMIN, HERO);
		await wear(ADMIN);
		await wear(HERO, SCOUT);
		expect(await gameTitleOf(player.id)).not.toHaveProperty("classes");

		await perClass(true);
		expect(await gameTitleOf(player.id)).toMatchObject({
			classes: { "1": { color: expect.stringMatching(HEX), name: "Hero" } },
			name: "Admin",
		});
		// The site has no class: it shows the shared one.
		expect((await equippedTitleOf(player.id))?.name).toBe("Admin");

		await unequipSlot(owner, loadoutLayer(0, SCOUT), TITLE_SLOT);
		expect(await gameTitleOf(player.id)).not.toHaveProperty("classes");
	});

	test("show without a shared title", async () => {
		const { perClass, player, wear } = await holderOf(HERO);
		await perClass(true);
		await wear(HERO, SPY);
		expect(await gameTitleOf(player.id)).toMatchObject({
			classes: { "8": { name: "Hero" } },
			color: "",
			name: "",
		});
	});

	test("are those of the active preset, or of the one tied to the server (#169)", async () => {
		const { owner, perClass, player, wear } = await holderOf(ADMIN, HERO);
		await perClass(true, 0);
		await perClass(true, 2);
		await wear(ADMIN, SCOUT, 0);
		await wear(HERO, SPY, 2);
		const now = new Date();
		const classesOf = async (preset: number | null) =>
			Object.entries((await gameTitleOf(player.id, now, preset)).classes ?? {})
				.map(([classType, { name }]) => `${classType} ${name}`)
				.join();
		expect(await classesOf(null)).toBe("1 Admin");
		expect(await classesOf(2)).toBe("8 Hero");
		expect(await classesOf(1)).toBe("");
		await setActivePreset(owner, 2);
		expect(await classesOf(null)).toBe("8 Hero");
	});

	test("have their own paint, size, effect and level", async () => {
		const { copyOf, perClass, player, wear } = await holderOf(ADMIN, HERO);
		await perClass(true);
		await wear(ADMIN);
		await wear(HERO, SCOUT);
		await RoleLevelModel.create({
			level: 3,
			reason: "Test",
			role: "hero",
			setAt: new Date(),
			setBy: player.userId,
			userId: player.userId,
		});
		await InventoryItemModel.updateOne(
			{ _id: (await copyOf(HERO))._id },
			{
				$set: {
					paint: {
						at: new Date(),
						key: "custom",
						spec: "sweep 7 4FE3D0 B48CFF",
					},
					styles: ["level"],
					titleSize: { at: new Date(), percent: 130 },
					unusual: 13,
				},
			}
		);
		const title = await gameTitleOf(player.id);
		expect(title.classes?.["1"]).toMatchObject({
			gradient: expect.stringContaining("sweep 7 "),
			name: "Hero Lv 3",
			size: 130,
			unusual: expect.any(String),
		});
		for (const field of ["gradient", "size", "unusual"]) {
			expect(title).not.toHaveProperty(field);
		}
	});

	test("a copy that is gone leaves the class with the shared title", async () => {
		const { copyOf, perClass, player, wear } = await holderOf(ADMIN, HERO);
		await perClass(true);
		await wear(ADMIN);
		await wear(HERO, SCOUT);
		expect((await classTitlesOf(player.id)).get(SCOUT)?.name).toBe("Hero");
		await InventoryItemModel.deleteOne({ _id: (await copyOf(HERO))._id });
		expect((await classTitlesOf(player.id)).size).toBe(0);
		expect(await gameTitleOf(player.id)).not.toHaveProperty("classes");
	});

	test("a Sponsor title shows nothing in game, for a class too (#1129)", async () => {
		const { perClass, player, wear } = await holderOf(ADMIN, SPONSOR);
		await perClass(true);
		await wear(ADMIN);
		await wear(SPONSOR, SCOUT);
		expect(await gameTitleOf(player.id)).toMatchObject({
			classes: { "1": { color: "", name: "" } },
			name: "Admin",
		});
	});
});
