// Ad earnings over HTTP (#953): the chat page's counts reach the admin page,
// which only admins read and write.
import { describe, expect, test } from "bun:test";
import type {
	AdEarnings,
	AdFigure,
	AdFigureInput,
} from "@hype/contracts/ad-earnings";
import { mongoose, SponsorLineModel, UserModel } from "@hype/db";

import { loadParityAdminSuite } from "./parity-admin.fixtures";

const { call, makeUser, staff } = await loadParityAdminSuite();
const PATH = "/api/admin/ad-earnings";
const COUNT = "/api/chat/sponsor/count";
const DAY_MS = 86_400_000;

const figure = (): AdFigureInput => ({
	cents: 1234,
	currency: "USD",
	day: new Date(Date.now() - DAY_MS).toISOString().slice(0, 10),
	opened: 4,
	payer: "Example network",
	place: "launcher",
	requests: 1000,
	shown: 900,
	source: "slot",
});

const read = async () => {
	const res = await call("GET", PATH, { user: staff.admin });
	expect(res.status).toBe(200);
	return (await res.json()) as AdEarnings;
};

describe("ad earnings", () => {
	test("a page's counts reach the page", async () => {
		const player = await makeUser("user");
		await UserModel.updateOne({ _id: player.id }, { ageBracket: "18plus" });
		const line = await SponsorLineModel.create({
			approvedAt: new Date(),
			createdById: new mongoose.Types.ObjectId(),
			endsAt: new Date(Date.now() + DAY_MS),
			href: "https://example.com/titan",
			price: "Example price",
			sponsor: "Example",
			startsAt: new Date(Date.now() - DAY_MS),
			status: "approved",
			surfaces: ["site", "home"],
			text: "Example text.",
		});
		const count = async (kind: string, user?: typeof player, where = {}) =>
			await call("POST", COUNT, {
				body: { id: String(line._id), kind, ...where },
				user,
			});

		expect((await count("shown")).status).toBe(401);
		expect((await count("bought", player)).status).toBe(400);
		for (const kind of ["shown", "opened"]) {
			// biome-ignore lint/performance/noAwaitInLoops: shown before opened
			const res = await count(kind, player);
			expect(res.status).toBe(200);
			expect(await res.json()).toEqual({ counted: true });
		}

		const home = { place: "launcher", surface: "home" };
		const counted = await count("shown", player, home);
		expect(await counted.json()).toEqual({ counted: true });
		const elsewhere = await count("shown", player, { surface: "play" });
		expect(await elsewhere.json()).toEqual({ counted: false });
		const odd = await count("shown", player, { surface: "game" });
		expect(odd.status).toBe(400);

		const { bookings, rows } = await read();
		const sums = rows.filter((row) => row.source === "message");
		expect(sums.reduce((sum, row) => sum + (row.shown ?? 0), 0)).toBe(1);
		expect(sums.reduce((sum, row) => sum + (row.opened ?? 0), 0)).toBe(1);
		expect(bookings[0]).toMatchObject({
			opened: { home: 0, site: 1 },
			shown: { game: null, home: 1, play: null, site: 1 },
		});
	});

	test("only admins read the page and change figures", async () => {
		expect((await call("GET", PATH, { user: staff.mod })).status).toBe(403);
		const odd = await call("GET", `${PATH}?days=8`, { user: staff.admin });
		expect(odd.status).toBe(400);
		const save = (user: typeof staff.admin, body = figure()) =>
			call("PUT", `${PATH}/figures`, { body, user });
		expect((await save(staff.mod)).status).toBe(403);
		const nameless = await save(staff.admin, { ...figure(), payer: " " });
		expect(nameless.status).toBe(400);

		const saved = await save(staff.admin);
		expect(saved.status).toBe(200);
		const { id } = (await saved.json()) as AdFigure;
		expect((await read()).figures.map((f) => f.id)).toEqual([id]);

		const remove = (user: typeof staff.admin) =>
			call("DELETE", `${PATH}/figures/${id}`, { user });
		expect((await remove(staff.mod)).status).toBe(403);
		expect((await remove(staff.admin)).status).toBe(200);
		expect((await remove(staff.admin)).status).toBe(404);
		expect((await read()).figures).toEqual([]);
	});
});
