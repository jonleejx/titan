// Christmas ends by itself (titantf/titan#6997): the end stored for 2026 moves
// to the one date of @hype/contracts/christmas-season, once, and a job opens
// and closes what has no end of its own, every year (jobs/pkg-events.ts).
// Nobody loses anything: finished contracts wait for their claim, rows of
// progress stay, and the entry fee of a contract that ends early goes back.
import {
	type ChristmasSeason,
	christmasAt,
	christmasSeason,
	latestChristmas,
} from "@hype/contracts/christmas-season";
import {
	AdventCalendarModel,
	ChallengeSetModel,
	ContractModel,
	ContractOfferModel,
	ContractRunModel,
	mongoose,
	NotificationModel,
	SeasonalEventModel,
	SecretSantaEventModel,
	SupplyOfferModel,
} from "@hype/db";
import { withTransaction } from "@hype/db/lib/tx";

import { CHRISTMAS_SET } from "../challenges/christmas-wonderland-data";
import { returnEntryFee } from "../game/challenges-contracts/contract-entry-fee";
import { AFK_SPRITE_OFFERS } from "../inventory/afk-sprite-items";
import { refreshPlayers } from "./campaign-dates";
import { once } from "./seasonal-seed";

type Id = mongoose.Types.ObjectId;

export const CHRISTMAS_END_MIGRATION_ID = "christmas-2026-ends-with-new-year";
/** The campaigns of Christmas 2026. */
const CAMPAIGNS = ["santa-hat-2026", "smissmas-2026"];
const DATED_SNOW = "Snow on the site until 15 January, ";
/** `event` of a contract that is offered during Christmas (`activeHolidays`). */
const CHRISTMAS_EVENTS = ["christmas", "christmasPhase1", "christmasPhase2"];

/** The saved text named an end of the snow that is over; the rest stays. */
async function undateSnow(startsAt: Date): Promise<number> {
	const event = await SeasonalEventModel.findOne(
		{ startsAt, summary: { $regex: `^${DATED_SNOW}` } },
		{ summary: 1 }
	).lean();
	if (!event) {
		return 0;
	}
	const summary = event.summary.replace(DATED_SNOW, "Snow on the site, ");
	const { modifiedCount } = await SeasonalEventModel.updateOne(
		{ _id: event._id, summary: event.summary },
		{ $set: { summary } }
	);
	return modifiedCount;
}

/**
 * What was saved with the old end (28 February, and 24 January for Secret
 * Santa) ends with Christmas. Only a later end moves, so an earlier one that
 * staff chose stays. Null when the step ran before.
 */
export const endChristmas2026Once = (now: Date) =>
	once(CHRISTMAS_END_MIGRATION_ID, async () => {
		const season = christmasSeason(2026);
		const end = new Date(season.until);
		const startsAt = new Date(season.from);
		const later = { $gt: end };
		const campaigns = await ChallengeSetModel.find(
			{ expiresAt: later, seasonKey: { $in: CAMPAIGNS } },
			{ _id: 1 }
		).lean();
		const snowGlobe = AFK_SPRITE_OFFERS.find((o) => o.sprite === "SnowGlobe");
		const moved = await Promise.all([
			ChallengeSetModel.updateMany(
				{ _id: { $in: campaigns.map((set) => set._id) } },
				{ $set: { expiresAt: end } }
			),
			AdventCalendarModel.updateOne(
				{ closesAt: later, year: season.year },
				{ $set: { closesAt: end } }
			),
			SecretSantaEventModel.updateOne(
				{ deliverAt: later, year: season.year },
				{ $set: { deliverAt: end } }
			),
			SeasonalEventModel.updateOne(
				{ endsAt: later, kind: "smissmas", startsAt },
				{ $set: { endsAt: end } }
			),
			SupplyOfferModel.updateOne(
				{ _id: snowGlobe?.id, endsAt: later },
				{ $set: { endsAt: end } }
			),
		]);
		await Promise.all(campaigns.map((set) => refreshPlayers(set._id, now)));
		const undated = await undateSnow(startsAt);
		return moved.reduce((sum, r) => sum + r.modifiedCount, undated);
	});

/**
 * Christmas Wonderland is open during every Christmas. Its dates are written
 * once a season, so dates that staff set for the running one stay.
 */
async function openWonderland(season: ChristmasSeason, now: Date) {
	const _id = new mongoose.Types.ObjectId(CHRISTMAS_SET);
	const unlockAt = new Date(season.from);
	const { modifiedCount } = await ChallengeSetModel.updateOne(
		{ _id, $or: [{ expiresAt: null }, { expiresAt: { $lt: unlockAt } }] },
		{ $set: { expiresAt: new Date(season.until), unlockAt } }
	);
	if (modifiedCount > 0) {
		await refreshPlayers(_id, now);
	}
	return modifiedCount > 0;
}

const OVER = "Christmas is over, and this contract ended with it.";

/** Ends one open run at no cost; false when a claim or a drop was first. */
async function endRun(runId: Id, name: string, now: Date): Promise<boolean> {
	return await withTransaction(async (session) => {
		const run = await ContractRunModel.findOneAndUpdate(
			{ _id: runId, status: "active" },
			{ $set: { status: "expired" } },
			{ projection: { entryFee: 1, userId: 1 }, session }
		).lean();
		if (!run) {
			return false;
		}
		if (run.userId && !(await returnEntryFee(run, OVER, now, session))) {
			await NotificationModel.create(
				[
					{
						category: "system",
						createdAt: now,
						message: `${OVER} It cost you nothing.`,
						payload: { href: "/contracts", runId: String(runId) },
						recipientId: run.userId,
						title: `${name} has ended`,
						type: "contracts.seasonOver",
					},
				],
				{ session }
			);
		}
		return true;
	});
}

/**
 * After Christmas: its contracts leave the market and the open ones end. A
 * finished run (`complete`) waits for its claim, and points made in time that
 * arrive later still count (contract-counters.ts).
 */
async function endContracts(now: Date) {
	const contracts = await ContractModel.find(
		{ event: { $in: CHRISTMAS_EVENTS } },
		{ name: 1 }
	).lean();
	const contractId = { $in: contracts.map((c) => c._id) };
	const names = new Map(contracts.map((c) => [String(c._id), c.name]));
	const { modifiedCount: offers } = await ContractOfferModel.updateMany(
		{ contractId, expiresAt: { $gt: now } },
		{ $set: { expiresAt: now } }
	);
	const open = await ContractRunModel.find(
		{ contractId, status: "active" },
		{ contractId: 1 }
	).lean();
	let runs = 0;
	for (const run of open) {
		const name = names.get(String(run.contractId)) || "Christmas contract";
		// biome-ignore lint/performance/noAwaitInLoops: a few runs, one transaction each
		if (await endRun(run._id, name, now)) {
			runs += 1;
		}
	}
	return { offers, runs };
}

/** What has no end of its own follows the season. Safe to run any time. */
export async function syncChristmas(now: Date) {
	const time = now.getTime();
	const on = christmasAt(time);
	const reopened = await openWonderland(latestChristmas(time), now);
	const ended = on ? { offers: 0, runs: 0 } : await endContracts(now);
	return { on, reopened, ...ended };
}
