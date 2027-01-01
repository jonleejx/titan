// The notice that Hunt Cards will drop (#6859): every holder hears of it once,
// on the site and on Discord, and the servers say it in chat once an hour
// until it counts. Staff turning it on sets the time (./drop-rules.ts).
import { secondsText } from "@hype/contracts/hunt-limits";
import { HuntModel } from "@hype/db";
import { withTransaction } from "@hype/db/lib/tx";
import { HUNT_NEWS_SECONDS, type HuntNews } from "@hype/game-contract";

import { findCopies } from "./copy";
import { type DropRule, dropRuleOf, utcText } from "./drop-rules";
import { cardsOf, type Id, runningHunt } from "./hunts";
import { unix } from "./news";
import { type HuntSettingsDoc, huntSettings } from "./settings";
import { dropNote, tellHolder } from "./tell";

const HOUR_MS = 60 * 60_000;

/** The last whole hour before `from`, or `from` itself once it is past. */
function lastSaidAt(from: Date, now: Date): Date {
	const hours = Math.ceil((from.getTime() - now.getTime()) / HOUR_MS);
	return new Date(from.getTime() - Math.max(0, hours) * HOUR_MS);
}

const lineOf = ({ from, seconds }: DropRule, now: Date): string =>
	from > now
		? `From ${utcText(from)} UTC, Hunt Cards drop when their holder dies, and anyone can take them. titan.tf/hunt`
		: `Hunt Cards now drop when their holder dies! Anyone can take them for ${secondsText(seconds)}. titan.tf/hunt`;

/** The chat line of the last five minutes, as `huntNews` has them. */
export function dropNews(settings: HuntSettingsDoc, now: Date): HuntNews[] {
	const rule = dropRuleOf(settings);
	if (!rule) {
		return [];
	}
	const at = lastSaidAt(rule.from, now);
	return now.getTime() - at.getTime() < HUNT_NEWS_SECONDS * 1000
		? [{ at: unix(at), id: `hunt:drops:${unix(at)}`, text: lineOf(rule, now) }]
		: [];
}

/** Tells the holders who did not hear of it yet; how many that were. */
export async function tellDropsSoon(now: Date = new Date()): Promise<number> {
	const rule = dropRuleOf(await huntSettings());
	const hunt = rule && rule.from > now ? await runningHunt() : null;
	if (!(rule && hunt)) {
		return 0;
	}
	const told = new Set((hunt.dropsTold ?? []).map(String));
	const holders = new Map<string, Id>();
	const copies = await findCopies(await cardsOf(hunt._id));
	for (const copy of copies) {
		if (copy && !told.has(String(copy.userId))) {
			holders.set(String(copy.userId), copy.userId);
		}
	}
	let count = 0;
	for (const userId of holders.values()) {
		// biome-ignore lint/performance/noAwaitInLoops: nine holders at most, one transaction each
		const isNew = await withTransaction(async (session) => {
			const res = await HuntModel.updateOne(
				{ _id: hunt._id, dropsTold: { $ne: userId }, state: "running" },
				{ $addToSet: { dropsTold: userId } },
				{ session }
			);
			if (res.modifiedCount > 0) {
				await tellHolder(userId, dropNote(rule), session);
			}
			return res.modifiedCount > 0;
		});
		count += isNew ? 1 : 0;
	}
	return count;
}
