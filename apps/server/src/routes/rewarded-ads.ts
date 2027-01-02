// Rewarded ads (`/bank/ads`, titantf/titan#678). Mounted at /api/rewarded-ads
// by ./index.ts. Every route answers 404 while the `rewardedAds` switch is off
// or one of the REWARDED_ADS_* settings is missing (then as FEATURE_OFF).
//
//   GET  /            user        whether an ad can start, and today's count
//   POST /views       user        start one ad
//   GET  /views/:id   user        whether that ad has paid
//   GET  /callback    ayeT        their signed message, the only way to pay
//
// The browser never says that an ad was watched. What a message needs to pay
// is in services/rewarded-ads/settle.ts.
import { isMinor } from "@hype/contracts/age";
import {
	rewardedAdCallbackSchema,
	rewardedAdMessageSchema,
	rewardedAdStartSchema,
	rewardedAdsStateSchema,
	rewardedAdViewSchema,
} from "@hype/contracts/rewarded-ads";
import { ProfileModel } from "@hype/db";
import { Hono } from "hono";
import { z } from "zod";

import { ageBracketOf } from "../lib/age-gate";
import { badRequest, HttpError, unauthorized } from "../lib/errors";
import { requireFlag } from "../lib/flags";
import {
	type AppContext,
	type AppEnv,
	currentUser,
	objectId,
	rateLimit,
	requireUser,
	validate,
} from "../lib/http";
import { logEvent } from "../lib/request-log";
import { describe, documentAuth } from "../lib/route-meta";
import {
	RewardedAdsError,
	rewardedAdsErrorDocs,
} from "../services/rewarded-ads/errors";
import {
	type RewardedAdsSettings,
	rewardedAdsSettings,
} from "../services/rewarded-ads/settings";
import { settleRewardedAd } from "../services/rewarded-ads/settle";
import {
	messageSignatureValid,
	SIGNATURE_HEADER,
} from "../services/rewarded-ads/signature";
import {
	type AdPlayer,
	rewardedAdsState,
	rewardedAdView,
	startRewardedAd,
} from "../services/rewarded-ads/views";

const TAGS = ["rewarded-ads"];

async function playerOf(c: AppContext): Promise<AdPlayer> {
	const user = currentUser(c);
	const profile =
		c.get("profile") ??
		(await ProfileModel.findOne({ userId: user.id }, { steamId: 1 }).lean<{
			steamId?: string;
		}>());
	if (!profile?.steamId) {
		throw new RewardedAdsError("PROFILE_NOT_FOUND");
	}
	return {
		minor: isMinor(ageBracketOf(user)),
		steamId: profile.steamId,
		userId: String(user.id),
	};
}

/** `readSettings` is replaced by tests only. */
export function createRewardedAdsRoutes(
	readSettings: () => RewardedAdsSettings | null = rewardedAdsSettings
) {
	const settingsOr404 = (): RewardedAdsSettings => {
		const settings = readSettings();
		if (!settings) {
			throw new HttpError(404, "FEATURE_OFF", "Not found");
		}
		return settings;
	};

	return new Hono<AppEnv>()
		.use("*", requireFlag("rewardedAds"))
		.use("*", async (_c, next) => {
			settingsOr404();
			await next();
		})
		.get(
			"/",
			describe({
				errors: rewardedAdsErrorDocs("PROFILE_NOT_FOUND"),
				response: rewardedAdsStateSchema,
				summary:
					"Whether you can watch an ad for gems now, and how many paid today",
				tags: TAGS,
			}),
			requireUser,
			async (c) =>
				c.json(await rewardedAdsState(await playerOf(c), settingsOr404()))
		)
		.post(
			"/views",
			describe({
				description:
					"Answers what the ad player in the browser needs. This pays nothing: the gems come with the ad company's signed message after the ad.",
				errors: rewardedAdsErrorDocs(
					"AD_UNDER_18",
					"BANNED",
					"AD_ON_SERVER",
					"AD_LIMIT",
					"PROFILE_NOT_FOUND"
				),
				response: rewardedAdStartSchema,
				summary: "Start one ad; refused while you are on a server",
				tags: TAGS,
			}),
			requireUser,
			rateLimit({ key: "rewarded-ads.start", max: 20, windowMs: 60_000 }),
			async (c) =>
				c.json(await startRewardedAd(await playerOf(c), settingsOr404()))
		)
		.get(
			"/views/:id",
			describe({
				errors: rewardedAdsErrorDocs("AD_VIEW_NOT_FOUND", "PROFILE_NOT_FOUND"),
				response: rewardedAdViewSchema,
				summary: "Whether an ad you started has paid",
				tags: TAGS,
			}),
			requireUser,
			validate("param", z.object({ id: objectId })),
			async (c) =>
				c.json(await rewardedAdView(await playerOf(c), c.req.valid("param").id))
		)
		.get(
			"/callback",
			describe({
				description:
					"Called by ayeT-Studios only, after a player finished an ad. X-Ayetstudios-Security-Hash must be the HMAC-SHA256 of all query parameters, sorted by name, with the publisher API key. Pays 10 gems once per ad and at most 10 ads a UTC day. A message that can never pay (sent before, over the limit, or the player was on a server during the ad) is answered 200, so it is not sent again. A signed message without the three ids means that the callback address at the ad company is wrong: it is logged and answered 400, so it comes again for an hour.",
				errors: [
					{ code: "BAD_REQUEST", status: 400 },
					{ code: "UNAUTHORIZED", status: 401 },
				],
				query: rewardedAdMessageSchema,
				response: rewardedAdCallbackSchema,
				summary: "A finished ad, from the ad company's server",
				tags: TAGS,
			}),
			documentAuth({ role: "ad-network", schemes: ["adNetwork"] }),
			// Before the signature check, so guesses are limited too. All players'
			// messages come from a few addresses, so the limit is high.
			rateLimit({
				by: "ip",
				key: "rewarded-ads.callback",
				max: 1200,
				store: "memory",
				windowMs: 60_000,
			}),
			async (c) => {
				const { searchParams } = new URL(c.req.url);
				const signature = c.req.header(SIGNATURE_HEADER);
				const { apiKey } = settingsOr404();
				if (!messageSignatureValid(apiKey, searchParams, signature)) {
					throw unauthorized("Invalid signature");
				}
				const message = rewardedAdMessageSchema.safeParse(
					Object.fromEntries(searchParams)
				);
				if (!message.success) {
					// Names only: what they hold is the player's.
					logEvent("error", {
						action: "rewarded-ads.bad-callback-address",
						missing: message.error.issues.map(({ path }) => path.join(".")),
					});
					throw badRequest("The callback address does not name the ad");
				}
				const { external_identifier, transaction_id, view } = message.data;
				return c.json(
					await settleRewardedAd({
						transactionId: transaction_id,
						userId: external_identifier,
						viewId: view,
					})
				);
			}
		);
}

export const rewardedAdsRoutes = createRewardedAdsRoutes();
