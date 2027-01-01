// When Hunt Cards drop at the death of their holder (#6859): staff turn it on,
// and while a hunt runs players get a notice 24 hours before it counts.
import { HUNT_DROP_NOTICE_HOURS } from "@hype/contracts/hunt-run";

const HOUR_MS = 60 * 60_000;

interface DropSettings {
	dropSeconds: number;
	drops: boolean;
	dropsFrom: Date | null;
}

export interface DropRule {
	/** Cards drop from then on. */
	from: Date;
	/** How long a card lies on the ground. */
	seconds: number;
}

/** The rule as staff set it, also while it is still to come; null when off. */
export const dropRuleOf = (settings: DropSettings): DropRule | null =>
	settings.drops && settings.dropsFrom
		? { from: settings.dropsFrom, seconds: settings.dropSeconds }
		: null;

/** The rule that counts at `now`; null when no card drops. */
export function dropsNow(settings: DropSettings, now: Date): DropRule | null {
	const rule = dropRuleOf(settings);
	return rule && rule.from <= now ? rule : null;
}

/** When cards drop after staff saved the switch as `on`. */
export function dropsStart(
	before: DropSettings,
	on: boolean,
	running: boolean,
	now: Date
): Date | null {
	if (!on) {
		return null;
	}
	if (before.drops && before.dropsFrom) {
		return before.dropsFrom;
	}
	return new Date(
		now.getTime() + (running ? HUNT_DROP_NOTICE_HOURS * HOUR_MS : 0)
	);
}

const TIME = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	hour: "2-digit",
	minute: "2-digit",
	month: "long",
	timeZone: "UTC",
});

/** "2 January at 14:00", in UTC. */
export const utcText = (at: Date): string => TIME.format(at);
