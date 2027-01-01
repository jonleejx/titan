// Found seeds from play time: one roll per 30 minutes of active play, at most
// 3 found seeds per UTC day, nothing banked past the day's last find. A report
// that only banks its seconds is one step (#1459), with the same outcome.
import { describe, expect, test } from "bun:test";
import { FARM_RULES } from "@hype/contracts/farm-catalog";
import { FarmPlotModel, type mongoose } from "@hype/db";
import { withTransaction } from "@hype/db/lib/tx";

import { setupTestDb } from "../commerce/test-helpers";
import { stepsDuring } from "../game/testing/steps";
import { addPlaySeconds } from "./finds";
import { loadPlot, savePlot } from "./plot";
import type { FarmRng } from "./rolls";
import { at, DAY_MS, LUCKY, player, plotOf, T0, UNLUCKY } from "./test-helpers";

setupTestDb("farm-finds");

const ROLL = FARM_RULES.playRollSeconds;

const play = (
	userId: mongoose.Types.ObjectId,
	seconds: number,
	now = T0,
	rng: FarmRng = LUCKY
) =>
	withTransaction((session) =>
		addPlaySeconds({ now, rng, session, source: "game" }, userId, seconds)
	);

describe("found seeds from play time", () => {
	test("each 30 minutes of active play is one roll", async () => {
		const p = await player();
		expect(await play(p.userId, ROLL - 1)).toEqual([]);
		expect((await plotOf(p.userId))?.playSeconds).toBe(ROLL - 1);
		expect(await play(p.userId, 1)).toEqual(["squash"]);
		const plot = await plotOf(p.userId);
		expect(plot?.playSeconds).toBe(0);
		expect(plot?.seeds).toMatchObject({ squash: 2 });
		expect(plot?.findCount).toBe(1);
	});

	test("a miss uses the roll and finds nothing", async () => {
		const p = await player();
		expect(await play(p.userId, ROLL, T0, UNLUCKY)).toEqual([]);
		const plot = await plotOf(p.userId);
		expect(plot?.playSeconds).toBe(0);
		expect(plot?.findCount).toBe(0);
	});

	test("at most 3 found seeds a UTC day, nothing banked after, new day resets", async () => {
		const p = await player();
		const found = await play(p.userId, 10 * ROLL);
		expect(found).toHaveLength(FARM_RULES.playFindsPerDay);
		expect((await plotOf(p.userId))?.playSeconds).toBe(0);
		expect(await play(p.userId, 5 * ROLL, at(60_000))).toEqual([]);
		const plot = await plotOf(p.userId);
		expect(plot?.findCount).toBe(3);
		expect(plot?.playSeconds).toBe(0);
		expect(plot?.seeds).toMatchObject({ squash: 1 + 3 });
		expect(await play(p.userId, ROLL, at(DAY_MS))).toHaveLength(1);
	});

	test("zero, negative or broken seconds change nothing", async () => {
		const p = await player();
		for (const s of [0, -100, Number.NaN]) {
			// biome-ignore lint/performance/noAwaitInLoops: each call sees the counter the last one left
			expect(await play(p.userId, s)).toEqual([]);
		}
		expect(await plotOf(p.userId)).toBeNull();
	});
});

/** The one step that banks the seconds. */
const BANKED = ["farm_plots.updateOne"];
/** That step finds no plot to bank on: read the plot, decide and save. */
const DECIDED = [
	"farm_plots.updateOne",
	"farm_plots.findOne",
	"farm_plots.findOneAndUpdate",
];

describe("seconds that are only banked", () => {
	/** A player whose plot counted `seconds` at T0. */
	async function counted(seconds: number) {
		const { userId } = await player();
		await play(userId, seconds, T0, UNLUCKY);
		return userId;
	}

	test("take one step, up to the second before a roll", async () => {
		const userId = await counted(5);
		expect(await stepsDuring(() => play(userId, ROLL - 6))).toEqual(BANKED);
		expect((await plotOf(userId))?.playSeconds).toBe(ROLL - 1);

		// The next second is a roll.
		expect(await stepsDuring(() => play(userId, 1))).toEqual(DECIDED);
		expect(await plotOf(userId)).toMatchObject({
			findCount: 1,
			playSeconds: 0,
			seeds: { squash: 2 },
		});

		// What is left of a long report after its rolls is kept.
		await play(userId, 20, T0, UNLUCKY);
		await play(userId, ROLL + 5, T0, UNLUCKY);
		expect((await plotOf(userId))?.playSeconds).toBe(25);
	});

	test("change nothing else, except the version and the time of the change", async () => {
		const userId = await counted(5);
		const before = await plotOf(userId);
		await play(userId, 10.9, at(60_000));
		const after = await plotOf(userId);
		expect(after).toEqual({
			...before,
			playSeconds: 15,
			updatedAt: expect.any(Date),
			v: (before?.v ?? 0) + 1,
		} as never);
	});

	test("open the plot with a first report, and the next day with its first", async () => {
		const { userId } = await player();
		await play(userId, 10);
		expect(await plotOf(userId)).toMatchObject({
			findCount: 0,
			playSeconds: 10,
			seeds: { squash: 1 },
		});

		// What was banked is kept over midnight, and the finds start again.
		await FarmPlotModel.updateOne({ userId }, { $set: { findCount: 2 } });
		const next = at(DAY_MS);
		expect(await stepsDuring(() => play(userId, 10, next))).toEqual(DECIDED);
		expect(await plotOf(userId)).toMatchObject({
			findCount: 0,
			playSeconds: 20,
		});
		expect(await stepsDuring(() => play(userId, 10, next))).toEqual(BANKED);
	});

	test("are not banked after the last find of the day", async () => {
		const userId = await counted(5);
		const findCount = FARM_RULES.playFindsPerDay;
		await FarmPlotModel.updateOne({ userId }, { $set: { findCount } });
		expect(await play(userId, 10)).toEqual([]);
		expect(await plotOf(userId)).toMatchObject({ findCount, playSeconds: 0 });
	});

	test("count once for each report, also when reports race", async () => {
		const userId = await counted(5);
		await Promise.all([play(userId, 10), play(userId, 20), play(userId, 30)]);
		expect((await plotOf(userId))?.playSeconds).toBe(65);
	});

	test("are not kept when the report fails later", async () => {
		const userId = await counted(5);
		const before = await plotOf(userId);
		const failed = withTransaction(async (session) => {
			await addPlaySeconds(
				{ now: T0, rng: LUCKY, session, source: "game" },
				userId,
				10
			);
			throw new Error("a later part failed");
		});
		await expect(failed).rejects.toThrow("a later part failed");
		expect(await plotOf(userId)).toEqual(before);
	});

	test("make a farm action that read the plot before them fail", async () => {
		const userId = await counted(5);
		const stale = await withTransaction((session) =>
			loadPlot(userId, session, T0)
		);
		await play(userId, 10);
		const late = withTransaction((session) =>
			savePlot(stale, { $set: { playSeconds: 0 } }, session)
		);
		await expect(late).rejects.toMatchObject({ code: "FARM_BUSY" });
		expect((await plotOf(userId))?.playSeconds).toBe(15);
	});
});
