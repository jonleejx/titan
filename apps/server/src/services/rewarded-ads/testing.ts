// Shared by the test files of rewarded ads: settings, players, ads and the
// query of an ad company message, signed the way ayeT-Studios signs it.
import {
	BanModel,
	GamePresenceModel,
	mongoose,
	ProfileModel,
	RewardedAdDayModel,
} from "@hype/db";

import { ledgerOf, makeUser, type Oid } from "../commerce/test-helpers";
import type { RewardedAdsSettings } from "./settings";
import { type AdMessage, settleRewardedAd } from "./settle";
import { signMessage } from "./signature";
import { type AdPlayer, startRewardedAd } from "./views";

export const TEST_SETTINGS: RewardedAdsSettings = {
	adslotName: "test-slot",
	apiKey: "rewarded-ads-test-key-0123456789abcdef",
	consentUrl: "https://consent.example.com/cmp.js",
	placementId: 4242,
};

/**
 * Noon, so no test crosses the UTC day, and years away: the database deletes
 * rows by their own end (TTL) as soon as it has passed.
 */
export const NOON = new Date(Date.UTC(2037, 0, 2, 12));
export const after = (ms: number) => new Date(NOON.getTime() + ms);

export async function makeViewer(
	extra: Partial<AdPlayer> = {}
): Promise<AdPlayer & { oid: Oid }> {
	const oid = await makeUser();
	const profile = await ProfileModel.findOne({ userId: oid }).orFail().lean();
	return {
		minor: false,
		oid,
		steamId: profile.steamId,
		userId: String(oid),
		...extra,
	};
}

let transactions = 0;

/** A transaction id no other test used. */
export const newTransaction = () => {
	transactions += 1;
	return `tx-${transactions}-${crypto.randomUUID()}`;
};

/** Starts an ad and makes the message that confirms it. */
export async function startedAd(
	player: AdPlayer,
	now = NOON
): Promise<AdMessage> {
	const { id } = await startRewardedAd(player, TEST_SETTINGS, now);
	return {
		transactionId: newTransaction(),
		userId: player.userId,
		viewId: id,
	};
}

/**
 * Settles one message as the ad company does: again after a failure, here the
 * write conflicts of messages sent at the same time.
 */
export async function deliver(
	message: AdMessage,
	now = NOON,
	tries = 20
): Promise<string> {
	try {
		return (await settleRewardedAd(message, now)).result;
	} catch (error) {
		const conflict =
			error instanceof mongoose.mongo.MongoError &&
			error.hasErrorLabel("TransientTransactionError");
		if (!conflict || tries <= 1) {
			throw error;
		}
		return await deliver(message, now, tries - 1);
	}
}

/** What the player has from ads: gems, paid today, and wallet history rows. */
export async function adPay(oid: Oid) {
	const [profile, day, entries] = await Promise.all([
		ProfileModel.findOne({ userId: oid }).orFail().lean(),
		RewardedAdDayModel.findOne({ userId: oid }).lean(),
		ledgerOf(oid, "ads.rewarded"),
	]);
	return {
		entries: entries.length,
		gems: profile.gems,
		paid: day?.paid ?? 0,
	};
}

/** A session of the player on a game server. */
export const playOnServer = (
	steamId: string,
	startedAt: Date,
	endedAt: Date | null = null
) =>
	GamePresenceModel.create({
		endedAt,
		installId: "test-install",
		lastSeenAt: endedAt ?? startedAt,
		serverId: new mongoose.Types.ObjectId(),
		sessionId: crypto.randomUUID(),
		startedAt,
		steamId,
	});

export const banPlayer = (steamId: string) =>
	BanModel.create({
		lengthSeconds: 0,
		permanent: true,
		reason: "test",
		servers: ["*"],
		steamId,
	});

/** The query of a message and the header that signs it. */
export function signedQuery(
	message: AdMessage,
	apiKey = TEST_SETTINGS.apiKey
): { query: URLSearchParams; signature: string } {
	const query = new URLSearchParams({
		external_identifier: message.userId,
		transaction_id: message.transactionId,
		view: message.viewId,
	});
	return { query, signature: signMessage(apiKey, query) };
}
