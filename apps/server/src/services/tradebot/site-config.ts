// What the site shows about the trade bot (GET /api/tradebot/config): prices,
// rates, whether the bot is there, whether staff paused new orders,
// and whether farm time is for sale.
import { isFlagEnabled } from "../core/flags";
import { botStatus } from "./bot-status";
import { publicConfig, type TradebotConfig } from "./config";
import { botRates } from "./products";

export async function siteConfig(config: TradebotConfig) {
	const [bot, takesOrders, takesFarm, exchange] = await Promise.all([
		config.enabled
			? botStatus(config)
			: { offersOff: "off" as const, online: false },
		isFlagEnabled("botOrders"),
		isFlagEnabled("botFarmOrders"),
		botRates(),
	]);
	return {
		...publicConfig(config, bot.online, bot.offersOff),
		exchange,
		/** Farm time of the Idle server is for sale too. */
		farmOrders: config.enabled && takesFarm,
		/** Staff paused new orders. Apart from `botOnline`: open orders go on. */
		ordersPaused: config.enabled && !takesOrders,
	};
}
