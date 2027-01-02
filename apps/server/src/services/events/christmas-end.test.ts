// Christmas ends by itself (#6997): the one-time step for what was saved for
// 2026, and the job that follows the season every year.
//
// Run: bun test src/services/events/christmas-end.test.ts
import {
	beforeAll,
	beforeEach,
	describe,
	expect,
	setDefaultTimeout,
	test,
} from "bun:test";
import { christmasSeason } from "@hype/contracts/christmas-season";
import {
	AdventCalendarModel,
	ChallengeSetModel,
	ContractModel,
	ContractOfferModel,
	ContractRunModel,
	mongoose,
	NotificationModel,
	ProfileModel,
	SeasonalEventModel,
	SecretSantaEventModel,
	SupplyOfferModel,
	UserChallengeModel,
} from "@hype/db";

import { CHRISTMAS_SET } from "../challenges/christmas-wonderland-data";
import { clearGameDb, setupGameTests } from "../game/testing/setup";
import { AFK_SPRITE_OFFERS } from "../inventory/afk-sprite-items";
import {
	CHRISTMAS_END_MIGRATION_ID,
	endChristmas2026Once,
	syncChristmas,
} from "./christmas-end";

setDefaultTimeout(30_000);

const oid = () => new mongoose.Types.ObjectId();
const SEASON = christmasSeason(2026);
const END = new Date(SEASON.until);
const BEFORE = new Date("2027-01-02T06:00:00Z");
const OLD_END = new Date("2027-02-28T15:59:00Z");
const DAY = 86_400_000;
const PLAYER = "76561198000006997";

beforeAll(async () => {
	await setupGameTests([
		"AdventCalendar",
		"ChallengeSet",
		"Contract",
		"ContractOffer",
		"ContractRun",
		"SeasonalEvent",
		"SecretSantaEvent",
		"SupplyOffer",
		"UserChallenge",
	]);
}, 120_000);

beforeEach(async () => {
	await clearGameDb();
	await mongoose.connection
		.collection<{ _id: string }>("data_migrations")
		.deleteOne({ _id: CHRISTMAS_END_MIGRATION_ID });
});

describe("the one-time step for Christmas 2026", () => {
	const saveAll = async (end: Date) => {
		const set = await ChallengeSetModel.create({
			categoryId: oid(),
			expiresAt: end,
			name: "Smissmas 2026",
			seasonKey: "smissmas-2026",
		});
		await AdventCalendarModel.create({
			closesAt: end,
			liveAt: new Date(SEASON.from),
			year: 2026,
		});
		await SecretSantaEventModel.create({
			deliverAt: end,
			minItemValueCents: 500,
			opensAt: new Date("2026-12-25T00:00:00Z"),
			signupClosesAt: new Date("2026-12-24T23:00:00Z"),
			signupOpensAt: new Date(SEASON.from),
			year: 2026,
		});
		await SeasonalEventModel.create({
			endsAt: end,
			kind: "smissmas",
			startsAt: new Date(SEASON.from),
			summary: "Snow on the site until 15 January, and our own words.",
			title: "Smissmas 2026",
		});
		await SupplyOfferModel.create({
			_id: AFK_SPRITE_OFFERS.find((o) => o.sprite === "SnowGlobe")?.id,
			currency: "credits",
			endsAt: end,
			price: 500,
			title: "Snow Globe",
		});
		return set._id;
	};
	const ends = async () => {
		const [set, advent, santa, event, offer] = await Promise.all([
			ChallengeSetModel.findOne().lean(),
			AdventCalendarModel.findOne().lean(),
			SecretSantaEventModel.findOne().lean(),
			SeasonalEventModel.findOne().lean(),
			SupplyOfferModel.findOne().lean(),
		]);
		return [
			set?.expiresAt,
			advent?.closesAt,
			santa?.deliverAt,
			event?.endsAt,
			offer?.endsAt,
		];
	};

	test("everything saved with a later end moves, once", async () => {
		const setId = await saveAll(OLD_END);
		const row = await UserChallengeModel.create({
			challengeId: oid(),
			progress: 7,
			setId,
			status: "active",
			steamId: PLAYER,
			userId: oid(),
		});
		expect(await endChristmas2026Once(BEFORE)).toEqual({ changed: 6 });
		expect(await ends()).toEqual([END, END, END, END, END]);
		const event = await SeasonalEventModel.findOne().lean();
		expect(event?.summary).toBe("Snow on the site, and our own words.");
		// The game reads the player's contracts again; the progress stays.
		const after = await UserChallengeModel.findById(row._id).lean();
		expect(after).toMatchObject({ progress: 7, status: "active" });
		expect(await endChristmas2026Once(BEFORE)).toBeNull();
	});

	test("an earlier end that staff chose stays", async () => {
		const early = new Date("2027-01-01T00:00:00Z");
		await saveAll(early);
		await endChristmas2026Once(BEFORE);
		expect(await ends()).toEqual([early, early, early, early, early]);
	});
});

describe("what follows the season every year", () => {
	const wonderland = async () =>
		await ChallengeSetModel.findById(CHRISTMAS_SET).lean();

	test("Christmas Wonderland closes on 2 January and is back on 1 December", async () => {
		await ChallengeSetModel.create({
			_id: new mongoose.Types.ObjectId(CHRISTMAS_SET),
			categoryId: oid(),
			enabled: true,
			expiresAt: null,
			name: "Christmas Wonderland",
		});
		expect((await syncChristmas(BEFORE)).reopened).toBe(true);
		expect((await wonderland())?.expiresAt).toEqual(END);
		for (const time of ["2027-01-02T16:00:00Z", "2027-11-30T23:59:59Z"]) {
			// biome-ignore lint/performance/noAwaitInLoops: the clock walks on
			expect((await syncChristmas(new Date(time))).reopened).toBe(false);
		}
		const next = christmasSeason(2027);
		expect((await syncChristmas(new Date(next.from))).reopened).toBe(true);
		const set = await wonderland();
		expect(set?.unlockAt).toEqual(new Date(next.from));
		expect(set?.expiresAt).toEqual(new Date(next.until));
	});

	test("Christmas contracts end: a fee goes back, a finished one waits, others stay", async () => {
		const userId = oid();
		await ProfileModel.create({
			credits: 100,
			name: "Player",
			steamId: PLAYER,
			userId,
		});
		const [festive, usual] = await ContractModel.create([
			{ enabled: true, event: "christmas", name: "Snow" },
			{ enabled: true, name: "Usual" },
		]);
		await ContractOfferModel.create(
			[festive, usual].map((contract) => ({
				contractId: contract?._id,
				expiresAt: new Date(SEASON.until + DAY),
				slot: 0,
				stockedAt: BEFORE,
			}))
		);
		const run = async (
			contractId: mongoose.Types.ObjectId | undefined,
			status: "active" | "complete",
			entryFee?: { amount: number; currency: "credits" }
		) => {
			const made = await ContractRunModel.create({
				acceptedAt: BEFORE,
				contractId,
				entryFee,
				status,
				userId,
			});
			return made._id;
		};
		const fee = { amount: 500, currency: "credits" } as const;
		const paid = await run(festive?._id, "active", fee);
		const free = await run(festive?._id, "active");
		const finished = await run(festive?._id, "complete");
		const other = await run(usual?._id, "active");

		expect(await syncChristmas(BEFORE)).toMatchObject({ offers: 0, runs: 0 });
		expect(await syncChristmas(END)).toMatchObject({ offers: 1, runs: 2 });
		const statusOf = async (id: unknown) =>
			(await ContractRunModel.findById(id).lean())?.status;
		expect(await statusOf(paid)).toBe("expired");
		expect(await statusOf(free)).toBe("expired");
		expect(await statusOf(finished)).toBe("complete");
		expect(await statusOf(other)).toBe("active");
		const profile = await ProfileModel.findOne({ userId }).lean();
		expect(profile?.credits).toBe(600);
		const told = await NotificationModel.find({ recipientId: userId }).lean();
		expect(told.map((n) => n.type).sort()).toEqual([
			"contracts.feeReturned",
			"contracts.seasonOver",
		]);
		// Again: nothing is left to do, and nothing is paid twice.
		expect(await syncChristmas(new Date(SEASON.until + 1))).toMatchObject({
			offers: 0,
			runs: 0,
		});
	});
});
