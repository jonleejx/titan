// Rewarded ads (`/bank/ads`, titantf/titan#678): one document per ad a player
// starts, and how many paid each day. Rules live in
// @hype/contracts/rewarded-ads-rules; writes go through services/rewarded-ads.
import { REWARDED_AD_REFUSALS } from "@hype/contracts/rewarded-ads-rules";
import { type InferSchemaType, Schema } from "mongoose";

import { defineModel } from "../lib/model";

/** One started ad. It pays once, when the ad company's message is in. */
const rewardedAdViewSchema = new Schema(
	{
		/** TTL: an ad that never paid goes; taken off when it pays. */
		expiresAt: { type: Date },
		/** Why it paid nothing. */
		refusedFor: {
			default: null,
			enum: [...REWARDED_AD_REFUSALS, null],
			type: String,
		},
		/** When it was paid or refused. */
		settledAt: { default: null, type: Date },
		startedAt: { immutable: true, required: true, type: Date },
		status: {
			default: "open",
			enum: ["open", "paid", "refused"],
			type: String,
		},
		steamId: { required: true, type: String },
		/** The ad company's id of the paid view: it pays one ad, ever. */
		transactionId: { type: String },
		userId: { required: true, type: Schema.Types.ObjectId },
	},
	{ collection: "rewarded_ad_views", versionKey: false }
);
rewardedAdViewSchema.index(
	{ transactionId: 1 },
	{
		partialFilterExpression: { transactionId: { $type: "string" } },
		unique: true,
	}
);
// A player's own ads: the account export and deletion read them.
rewardedAdViewSchema.index({ userId: 1, startedAt: -1 });
rewardedAdViewSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RewardedAdViewModel = defineModel(
	"RewardedAdView",
	rewardedAdViewSchema
);
export type RewardedAdView = InferSchemaType<typeof rewardedAdViewSchema>;

/** Paid ads of one player on one UTC day: the row the daily limit locks. */
const rewardedAdDaySchema = new Schema(
	{
		/** UTC day, `YYYY-MM-DD`. */
		day: { required: true, type: String },
		/** TTL: only today's row is ever read. */
		expiresAt: { required: true, type: Date },
		paid: { default: 0, type: Number },
		userId: { required: true, type: Schema.Types.ObjectId },
	},
	{ collection: "rewarded_ad_days", versionKey: false }
);
rewardedAdDaySchema.index({ userId: 1, day: 1 }, { unique: true });
rewardedAdDaySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RewardedAdDayModel = defineModel(
	"RewardedAdDay",
	rewardedAdDaySchema
);
export type RewardedAdDay = InferSchemaType<typeof rewardedAdDaySchema>;
