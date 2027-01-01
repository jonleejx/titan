// The last writes of a report go out in one trip, with the event's own row
// (#1459): the played contracts, the season, the credit of the session and the
// event. They count once when the report is sent again or raced, and not at all
// when a part before them or one of them fails.
//
// Run: bun test src/services/game/core/last-writes.test.ts
import { afterEach, beforeAll, describe, expect, spyOn, test } from "bun:test";
import {
	ContractRunModel,
	FarmPlotModel,
	GameEventModel,
	GamePlaytimeDayModel,
	GamePresenceModel,
	mongoose,
	SeasonPlayerModel,
} from "@hype/db";

import { addSeasonStats } from "../../progression/seasons/xp";
import {
	A,
	B,
	profileOf,
	setupEconomyTests,
	simServer,
} from "../economy/economy.fixtures";
import { onPlaytime } from "../players-chat";
import type { SimServer } from "../testing/sim";
import { stepsDuring, timesOf } from "../testing/steps";
import { singleWriteError } from "./last-writes";

setupEconomyTests();

/** Makes the last listener of the play time fail. */
let broken = false;

beforeAll(() => {
	onPlaytime(() =>
		broken ? Promise.reject(new Error("a part failed")) : Promise.resolve()
	);
});

afterEach(() => {
	broken = false;
});

/** A server with A on it, on one contract, for long enough to report twice. */
async function start() {
	const sim = await simServer();
	const now = sim.now();
	sim.connect(A, "Player", now - 560);
	await sim.flush();
	await ContractRunModel.create({
		contractId: new mongoose.Types.ObjectId(),
		playedSeconds: 0,
		status: "active",
		userId: (await profileOf(A))?.userId,
	});
	/** Queue a report of `seconds` played in the `n`th ten seconds. */
	const queue = (n: number, seconds = 10) => {
		sim.counter(A, "playtime:red", seconds);
		const from = now - 540 + n * 10;
		sim.flushCounters(A, { from, to: from + 10 });
	};
	return { queue, sim };
}

const resultsOf = ({ results }: Awaited<ReturnType<SimServer["flush"]>>) => [
	...results.values(),
];

const rowsOfReports = () =>
	GameEventModel.find({ steamId: A, type: "counters.delta" }).lean();

/** What the reports left in every row that they add to. */
async function counted() {
	const steamId = A;
	const [contract, day, events, plot, presence, season] = await Promise.all([
		ContractRunModel.findOne({ status: "active" }).lean(),
		GamePlaytimeDayModel.findOne({ steamId }).lean(),
		rowsOfReports(),
		FarmPlotModel.findOne({ steamId }).lean(),
		GamePresenceModel.findOne({ steamId }).lean(),
		SeasonPlayerModel.findOne({ steamId }).lean(),
	]);
	const credited = presence?.credited as Record<string, number> | undefined;
	return {
		contract: contract?.playedSeconds ?? 0,
		credit: credited?.["playtime:red"] ?? 0,
		day: day?.total ?? 0,
		events: events.length,
		farm: plot?.playSeconds ?? 0,
		season: season?.stats?.timePlayed ?? 0,
	};
}

/** `seconds` in every row, from `events` reports. */
const everywhere = (seconds: number, events: number) => ({
	contract: seconds,
	credit: seconds,
	day: seconds,
	events,
	farm: seconds,
	season: seconds,
});

/** The rows that every report of play time reads or adds to. */
const REPORT_ROWS: ReadonlySet<string> = new Set([
	"bulkWrite",
	"contract_runs",
	"farm_plots",
	"game_events",
	"game_player_states",
	"game_playtime_days",
	"game_presences",
	"season_players",
	"seasons",
	"server_playtimes",
]);

describe("the steps of a report", () => {
	test("play time takes nine, and the last four writes are one of them", async () => {
		const { queue, sim } = await start();
		// The first report opens the rows of the player.
		queue(0);
		await sim.flush();
		queue(1);
		const steps = await stepsDuring(() => sim.flush());
		expect(
			steps.filter((step) => REPORT_ROWS.has(step.split(".")[0] ?? ""))
		).toEqual([
			"game_events.insertOne",
			"game_presences.findOne",
			"game_player_states.findOne",
			"game_playtime_days.findOneAndUpdate",
			"server_playtimes.findOneAndUpdate",
			"game_player_states.updateOne",
			// Was a read and a write.
			"farm_plots.updateOne",
			"seasons.findOne",
			// Was a step for each.
			"bulkWrite.ContractRun+SeasonPlayer+GamePresence+GameEvent",
		]);
		expect(await counted()).toEqual(everywhere(20, 2));
	});

	test("an event without last writes saves its own row as before", async () => {
		const sim = await simServer();
		sim.connect(A);
		const steps = await stepsDuring(() => sim.flush());
		expect(timesOf(steps, "game_events.updateOne")).toBe(1);
		expect(steps.filter((step) => step.startsWith("bulkWrite."))).toEqual([]);
	});
});

describe("the last writes", () => {
	test("count once when the report is sent twice", async () => {
		const { queue, sim } = await start();
		queue(0);
		await sim.flush({ duplicate: true });
		expect(await counted()).toEqual(everywhere(10, 1));
	});

	test("count once when copies of the report race", async () => {
		const { queue, sim } = await start();
		queue(0);
		await sim.flush({ concurrent: 4 });
		await sim.drain();
		expect(await counted()).toEqual(everywhere(10, 1));
	});

	test("save the answer, which is given again when it was lost", async () => {
		const { queue, sim } = await start();
		queue(0);
		await sim.flush({ dropResponse: true });
		expect(resultsOf(await sim.flush())).toMatchObject([
			{
				original: "applied",
				result: { clamped: [], ignored: [] },
				status: "duplicate",
			},
		]);
		expect(await counted()).toEqual(everywhere(10, 1));
		const [row] = await rowsOfReports();
		expect(row?.durationMs).toBeGreaterThanOrEqual(0);
	});

	test("keep the caps: the same seconds reported again add nothing", async () => {
		const { queue, sim } = await start();
		// 30 seconds into the session, so at most 30 and the 30 of the burst may
		// be credited, and 40 of them fit in the ten seconds of the report.
		queue(0, 200);
		expect(resultsOf(await sim.flush())).toMatchObject([
			{ result: { clamped: ["playtime:red"] }, status: "applied" },
		]);
		expect(await counted()).toEqual({ ...everywhere(40, 1), credit: 60 });
		const [row] = await rowsOfReports();
		expect(row?.clamped).toBe(true);

		// The credit that the last writes saved leaves nothing.
		queue(0, 200);
		expect(resultsOf(await sim.flush())).toMatchObject([
			{ result: { clamped: ["playtime:red"] }, status: "applied" },
		]);
		expect(await counted()).toEqual({ ...everywhere(40, 2), credit: 60 });
	});

	test("are not sent when a part before them fails, and count when the report comes again", async () => {
		const { queue, sim } = await start();
		queue(0);
		broken = true;
		expect(resultsOf(await sim.flush())).toMatchObject([{ status: "retry" }]);
		expect(await counted()).toEqual(everywhere(0, 0));

		broken = false;
		expect(resultsOf(await sim.flush())).toMatchObject([{ status: "applied" }]);
		expect(await counted()).toEqual(everywhere(10, 1));
	});

	test("save nothing when one of them fails, and count when the report comes again", async () => {
		const { queue, sim } = await start();
		queue(0);
		await sim.flush();
		// MongoDB does not add to a text: the second of the four fails.
		const setSeason = (timePlayed: number | string) =>
			SeasonPlayerModel.collection.updateOne(
				{ steamId: A },
				{ $set: { "stats.timePlayed": timePlayed } }
			);
		await setSeason("broken");
		queue(1);
		expect(resultsOf(await sim.flush())).toMatchObject([
			{ code: "INTERNAL", status: "retry" },
		]);
		await setSeason(10);
		expect(await counted()).toEqual(everywhere(10, 1));

		expect(resultsOf(await sim.flush())).toMatchObject([{ status: "applied" }]);
		expect(await counted()).toEqual(everywhere(20, 2));
	});

	test("run the event again when another write was first", async () => {
		const { queue, sim } = await start();
		queue(0);
		await sim.flush();
		queue(1);
		const { connection } = mongoose;
		const send = connection.bulkWrite.bind(connection);
		const sendLate = async (...args: Parameters<typeof send>) => {
			// Outside the transaction, after it began: a write conflict.
			await SeasonPlayerModel.collection.updateOne(
				{ steamId: A },
				{ $inc: { "stats.timePlayed": 100 } }
			);
			return await send(...args);
		};
		const sent = spyOn(connection, "bulkWrite");
		sent.mockImplementationOnce(sendLate as never);
		try {
			expect(resultsOf(await sim.flush())).toMatchObject([
				{ status: "applied" },
			]);
			expect(sent).toHaveBeenCalledTimes(2);
		} finally {
			sent.mockRestore();
		}
		expect(await counted()).toEqual({ ...everywhere(20, 2), season: 120 });
	});

	test("open the same season row as a write of its own", async () => {
		const { queue, sim } = await start();
		queue(0);
		await sim.flush();
		await addSeasonStats({
			inc: { timePlayed: 10 },
			now: new Date(),
			steamId: B,
			userId: new mongoose.Types.ObjectId(),
		});
		const [inBulk, alone] = await Promise.all(
			[A, B].map((steamId) => SeasonPlayerModel.findOne({ steamId }).lean())
		);
		expect(Object.keys(inBulk ?? {}).sort()).toEqual(
			Object.keys(alone ?? {}).sort()
		);
		expect(inBulk?.stats).toEqual(alone?.stats);
		expect(inBulk?.xp).toBe(alone?.xp);
		expect(inBulk).toMatchObject({
			createdAt: expect.any(Date),
			updatedAt: expect.any(Date),
		});
	});
});

describe("the error of a failed write", () => {
	const { MongoClientBulkWriteError, MongoServerError } = mongoose.mongo;
	const AGAIN = "TransientTransactionError";

	test("is the server's own when the whole command failed", () => {
		const cause = new MongoServerError({
			code: 112,
			errorLabels: [AGAIN],
			message: "Write conflict",
		});
		const error = new MongoClientBulkWriteError({ message: "bulk" });
		error.cause = cause;
		expect(singleWriteError(error)).toBe(cause);
	});

	/** The error of a bulk write whose second write failed. */
	const failedWrite = (code: number, message: string) => {
		const error = new MongoClientBulkWriteError({ message: "bulk" });
		error.writeErrors.set(1, { code, message });
		return singleWriteError(error) as InstanceType<typeof MongoServerError>;
	};

	test("asks for another run after a write conflict", () => {
		const error = failedWrite(112, "Write conflict");
		expect(error).toBeInstanceOf(MongoServerError);
		expect(error.code).toBe(112);
		expect(error.hasErrorLabel(AGAIN)).toBe(true);
	});

	test("keeps the code and the message of any other", () => {
		const message = "E11000 duplicate key error collection: season_players";
		const error = failedWrite(11_000, message);
		expect(error.code).toBe(11_000);
		expect(error.message).toBe(message);
		expect(error.hasErrorLabel(AGAIN)).toBe(false);
	});

	test("is left as it is when it is no bulk write error", () => {
		const error = new Error("connection closed");
		expect(singleWriteError(error)).toBe(error);
	});
});
