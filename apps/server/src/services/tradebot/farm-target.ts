// May the trade bot's Steam account stand on the Idle server as the farm target
// now (titantf/titan#1950, game/server/IDLE-SERVER.md)? Trading comes first: yes
// only while the bot is known to work and nothing waits for it. Whatever is not
// certain is a no. The caller turns an error into a no as well.
import {
	ExchangeOrderModel,
	KEY_PAYMENT_OPEN_STATUSES,
	KeyPaymentOrderModel,
	TradeBotDonationModel,
	TradeBotHeartbeatModel,
} from "@hype/db";

import { cached } from "../stats/cache";
import { LEASE_TTL_MS, type TradebotConfig } from "./config";
import { OPEN_STATES } from "./offer-limit";
import { WITHDRAWAL } from "./payout-order";

/** The game server and the account's own PC each ask every 5 seconds. */
const ANSWER_TTL_MS = 2000;

/**
 * The bot itself says that it works, and said so while its lease still runs
 * (it reports every 30 seconds). Stricter than `botWorks`, which also fits a
 * bot that has been silent for minutes.
 */
async function botReady(now: Date): Promise<boolean> {
	const beat = await TradeBotHeartbeatModel.findById(
		"bot",
		"at healthy paused"
	).lean<{ at: Date; healthy?: boolean; paused?: boolean }>();
	return (
		beat?.healthy === true &&
		beat.paused === false &&
		now.getTime() - beat.at.getTime() < LEASE_TTL_MS
	);
}

/**
 * Work the bot has or may get any moment. Each read finds one row through an
 * index. Not here: a paid order's `extra` offer, which stays on the order for
 * good, and the later re-check of a paid trade, which sends and accepts nothing.
 */
async function hasWork(): Promise<boolean> {
	const found = await Promise.all([
		// An open order, or the bot's own offer still out for a closed one.
		KeyPaymentOrderModel.exists({
			$or: [
				{ status: { $in: [...KEY_PAYMENT_OPEN_STATUSES] } },
				{ "botOffer.state": { $in: [...OPEN_STATES] } },
			],
		}),
		// A withdrawal nobody has finished, or metal a player said they will send.
		ExchangeOrderModel.exists({
			$or: [{ ...WITHDRAWAL }, { status: "awaiting_trade" }],
		}),
		TradeBotDonationModel.exists({ state: "accepting" }),
	]);
	return found.some((row) => row !== null);
}

/** The answer from the database, not cached. */
export async function readFarmTarget(
	config: TradebotConfig,
	now = new Date()
): Promise<boolean> {
	return config.enabled && (await botReady(now)) && !(await hasWork());
}

/** The answer, read at most once every two seconds for all callers together. */
export const farmTargetWanted = (config: TradebotConfig): Promise<boolean> =>
	cached("tradebot:farm-target", ANSWER_TTL_MS, () => readFarmTarget(config));
