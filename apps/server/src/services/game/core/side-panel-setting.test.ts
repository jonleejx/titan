// The side panel turns its pages only for a player who chose that (#1413), and
// never on Auto (#6868): what the game and the website read for each kind of
// stored choice.
import { beforeAll, beforeEach, expect, test } from "bun:test";
import { ProfileModel } from "@hype/db";

import type { App } from "../../../app";
import { savePlayerSettings } from "../../core/player-settings";
import { clearGameDb, setupGameTests } from "../testing/setup";
import { createSimServer } from "../testing/sim";
import { A, type Sections } from "./protocol.fixtures";

let app: App;

beforeAll(async () => {
	app = await setupGameTests();
}, 120_000);

beforeEach(async () => {
	await clearGameDb();
});

/** A choice on the website, newer than any made in the game before. */
const soon = () => new Date(Date.now() + 1000);

async function connected() {
	const sim = await createSimServer(app);
	sim.connect(A);
	await sim.flush();
	const settings = async () => {
		const snap = await sim.snapshot(A);
		return ((snap.body?.sections ?? {}) as Sections).settings;
	};
	const profile = await ProfileModel.findOne({ steamId: A }).lean();
	if (!profile) {
		throw new Error("no profile");
	}
	return { profileId: profile._id, settings, sim };
}

test("the side panel rotates only for a player who chose it (#1413, #6868)", async () => {
	const { profileId, settings, sim } = await connected();
	const steady = { panelMode: 1, sidePanel: 1 };
	expect(await settings()).toMatchObject(steady);
	// The database default of an older release: stored, but nobody chose it.
	await ProfileModel.updateOne(
		{ _id: profileId },
		{ $set: { "gameSettings.panelMode": 0 } }
	);
	expect(await settings()).toMatchObject(steady);
	// Auto never turns pages: who chose Rotate and no mode is on Manual.
	sim.emit("player.settings.set", A, { patch: { panelMode: 0 } });
	await sim.flush();
	expect(await settings()).toMatchObject({ panelMode: 0, sidePanel: 0 });
	// A chosen mode stays as it is, and so does the choice to rotate.
	await savePlayerSettings(profileId, { sidePanel: 1 }, soon());
	expect(await settings()).toMatchObject({ panelMode: 0, sidePanel: 1 });
	await savePlayerSettings(profileId, { panelMode: 1 }, soon());
	expect(await settings()).toMatchObject(steady);
});
