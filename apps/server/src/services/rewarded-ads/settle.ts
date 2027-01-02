// Pays a finished ad (titantf/titan#678), called only with a message whose
// signature was checked (./signature.ts). One transaction holds the three
// guards and the gems, so messages that arrive at the same time, a replay and a
// second message for one ad cannot pay twice:
//
// - the ad goes from `open` to `paid` once;
// - the ad company's transaction id is unique over all ads;
// - the day's row counts up only while it is below the daily limit.
//
// An answer that will never change is returned, not thrown: the ad company
// sends a message again until it gets a 200. A database that is away throws,
// so that message does come again.
import { dayKey } from "@hype/contracts/daily-games/week";
import type { RewardedAdCallback } from "@hype/contracts/rewarded-ads";
import {
	REWARDED_AD_GEMS,
	REWARDED_ADS_PER_DAY,
	type RewardedAdRefusal,
} from "@hype/contracts/rewarded-ads-rules";
import {
	GamePresenceModel,
	type mongoose,
	RewardedAdDayModel,
	RewardedAdViewModel,
} from "@hype/db";
import { isDuplicateKeyError } from "@hype/db/lib/errors";
import { withTransaction } from "@hype/db/lib/tx";
import { applyDeltas } from "@hype/db/lib/wallet";

import { logEvent } from "../../lib/request-log";
import { getActiveBan } from "../core/bans";

type Result = RewardedAdCallback["result"];

/** What the ad company says: this player finished this ad. */
export interface AdMessage {
	transactionId: string;
	userId: string;
	viewId: string;
}

interface ViewRow {
	_id: mongoose.Types.ObjectId;
	expiresAt?: Date | null;
	startedAt: Date;
	status: "open" | "paid" | "refused";
	steamId: string;
	userId: mongoose.Types.ObjectId;
}

/** A day's row is read on that day only; two days covers every time zone. */
const DAY_ROW_LIFE_MS = 2 * 24 * 60 * 60_000;

/** Their id of a payment they take back: this, then the id of the payment. */
const TAKEN_BACK = "r-";

/** Undoes the transaction when the day is full. */
class DayFullError extends Error {}

/** Creates the day's row, so the transaction below can lock it. */
async function ensureDay(userId: string, day: string, now: Date) {
	try {
		await RewardedAdDayModel.updateOne(
			{ day, userId },
			{
				$setOnInsert: {
					expiresAt: new Date(now.getTime() + DAY_ROW_LIFE_MS),
					paid: 0,
				},
			},
			{ upsert: true }
		);
	} catch (error) {
		// Two messages at once: the other one made it.
		if (!isDuplicateKeyError(error)) {
			throw error;
		}
	}
}

/** On a server now, or at any moment since the ad started. */
const playedSince = (steamId: string, startedAt: Date) =>
	GamePresenceModel.exists({
		$or: [{ endedAt: null }, { endedAt: { $gte: startedAt } }],
		steamId,
	});

async function refusalOf(
	view: ViewRow,
	now: Date
): Promise<RewardedAdRefusal | null> {
	if (!view.expiresAt || view.expiresAt <= now) {
		return "expired";
	}
	if (await playedSince(view.steamId, view.startedAt)) {
		return "playing";
	}
	return (await getActiveBan(view.steamId, now)) ? "banned" : null;
}

async function refuse(
	view: ViewRow,
	refusedFor: RewardedAdRefusal,
	now: Date
): Promise<Result> {
	const { modifiedCount } = await RewardedAdViewModel.updateOne(
		{ _id: view._id, status: "open" },
		{ $set: { refusedFor, settledAt: now, status: "refused" } }
	);
	// Another message for this ad was faster, and may have paid it.
	return modifiedCount === 0 ? "repeat" : "refused";
}

/** False when the ad was settled by another message. */
async function payInside(
	view: ViewRow,
	{ transactionId, userId }: AdMessage,
	now: Date,
	session: mongoose.ClientSession
): Promise<boolean> {
	const taken = await RewardedAdViewModel.updateOne(
		{ _id: view._id, status: "open" },
		{
			$set: { settledAt: now, status: "paid", transactionId },
			$unset: { expiresAt: 1 },
		},
		{ session }
	);
	if (taken.modifiedCount === 0) {
		return false;
	}
	const counted = await RewardedAdDayModel.updateOne(
		{
			day: dayKey(now.getTime()),
			paid: { $lt: REWARDED_ADS_PER_DAY },
			userId,
		},
		{ $inc: { paid: 1 } },
		{ session }
	);
	if (counted.modifiedCount === 0) {
		throw new DayFullError();
	}
	await applyDeltas(
		userId,
		{ gems: REWARDED_AD_GEMS },
		{
			meta: { transactionId },
			reason: "ads.rewarded",
			ref: { id: view._id, type: "RewardedAdView" },
			session,
		}
	);
	return true;
}

async function settle(message: AdMessage, now: Date): Promise<Result> {
	if (message.transactionId.startsWith(TAKEN_BACK)) {
		return "refused";
	}
	const view = await RewardedAdViewModel.findById(
		message.viewId
	).lean<ViewRow>();
	// An ad nobody started, or one somebody else started.
	if (!view || String(view.userId) !== message.userId) {
		return "refused";
	}
	if (view.status !== "open") {
		return view.status === "paid" ? "repeat" : "refused";
	}
	const refusal = await refusalOf(view, now);
	if (refusal) {
		return await refuse(view, refusal, now);
	}
	await ensureDay(message.userId, dayKey(now.getTime()), now);
	try {
		const paid = await withTransaction((session) =>
			payInside(view, message, now, session)
		);
		return paid ? "paid" : "repeat";
	} catch (error) {
		if (error instanceof DayFullError) {
			return await refuse(view, "limit", now);
		}
		// This transaction id paid another ad.
		if (isDuplicateKeyError(error)) {
			return "repeat";
		}
		throw error;
	}
}

/** Settles one signed message and says what came of it. */
export async function settleRewardedAd(
	message: AdMessage,
	now = new Date()
): Promise<RewardedAdCallback> {
	const result = await settle(message, now);
	logEvent("info", {
		action: "rewarded-ads.message",
		result,
		viewId: message.viewId,
	});
	return { result };
}
