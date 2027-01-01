// Farm time of the Idle server (`!farmshop`, #1754) as a trade bot order,
// without zod, for client bundles. Farm time is counted in seconds.
import type { BotItem } from "./bot-exchange-limits";

/** What farm time can be bought for (`FARM_POOLS` of the game contract). */
export const BOT_FARM_PERKS = [
	"all",
	"fire_rate",
	"ammo",
	"god",
	"crit",
	"speed",
	"teleport",
] as const;
export type BotFarmPerk = (typeof BOT_FARM_PERKS)[number];

/** The names of `!farmshop` in game. */
export const BOT_FARM_PERK_NAMES: Record<BotFarmPerk, string> = {
	all: "All perks",
	ammo: "Infinite ammo",
	crit: "Always crit",
	fire_rate: "Rate of fire",
	god: "God mode",
	speed: "Speed",
	teleport: "Teleport",
};

/** Time of one perk: 10 hours for a key, 1 minute for a scrap (9 in a refined). */
const SECONDS_PER_ITEM: Record<BotItem, number> = {
	keys: 36_000,
	refined: 540,
};

/** What `amount` items buy. All perks together cost twice as much as one. */
export const botFarmSeconds = (
	perk: BotFarmPerk,
	give: BotItem,
	amount: number
): number => (amount * SECONDS_PER_ITEM[give]) / (perk === "all" ? 2 : 1);

const UNITS = [
	["hour", 3600],
	["minute", 60],
	["second", 1],
] as const;

/** "10 hours", "4 minutes 30 seconds". */
export function botFarmTimeText(seconds: number): string {
	let left = Math.max(0, Math.floor(seconds));
	const parts: string[] = [];
	for (const [unit, size] of UNITS) {
		const n = Math.floor(left / size);
		left %= size;
		if (n > 0) {
			parts.push(`${n.toLocaleString("en-US")} ${unit}${n === 1 ? "" : "s"}`);
		}
	}
	return parts.join(" ") || "0 seconds";
}

/** "10 hours of farm time (God mode)". */
export const botFarmText = (
	seconds: number,
	perk?: BotFarmPerk | null
): string =>
	`${botFarmTimeText(seconds)} of farm time${perk ? ` (${BOT_FARM_PERK_NAMES[perk]})` : ""}`;
