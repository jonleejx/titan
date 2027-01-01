// What The Hunt (#387) does by itself (#2027): when the next one starts, how
// long one takes, the queue of prizes, and when the card of somebody who
// stopped playing goes back into play. Staff change it on /admin/hunts.
import { z } from "zod";

export const objectIdText = z
	.string()
	.regex(/^[0-9a-f]{24}$/iu, "Not an item id.");

export const HUNT_RUN_LIMITS = {
	/** How long a card lies on the ground (#6859). */
	dropSeconds: { max: 600, min: 30 },
	lengthDays: { max: 90, min: 7 },
	newHolderHours: { max: 14 * 24, min: 1 },
	/** Prizes in the queue. */
	queue: 20,
	restDays: { max: 60, min: 0 },
	/** Play time per day is kept for 40 days. */
	returnDays: { max: 30, min: 2 },
	warnDays: { max: 29, min: 1 },
} as const;

/** Every switch is off until staff turn it on. */
export const HUNT_RUN_DEFAULTS = {
	auto: false,
	dropSeconds: 120,
	drops: false,
	lengthDays: 28,
	newHolderHours: 48,
	restDays: 7,
	returnDays: 7,
	returns: false,
	warnDays: 4,
} as const;

/** While a hunt runs, players hear this long before that cards will drop. */
export const HUNT_DROP_NOTICE_HOURS = 24;

/** Staff hear of it when this many prizes are left. */
export const HUNT_QUEUE_LOW = 2;

const whole = ({ max, min }: { max: number; min: number }) =>
	z.number().int().min(min).max(max);

export const huntSettingsSchema = z.object({
	/** Hunts start by themselves, with the first prize of the queue. */
	auto: z.boolean(),
	/** Seconds a dropped card lies on the ground. */
	dropSeconds: whole(HUNT_RUN_LIMITS.dropSeconds),
	/** Cards drop when their holder dies (#6859). */
	drops: z.boolean(),
	/** A hunt ends after this many days, also without nine cards. */
	lengthDays: whole(HUNT_RUN_LIMITS.lengthDays),
	/** A new holder has at least this long to play. */
	newHolderHours: whole(HUNT_RUN_LIMITS.newHolderHours),
	/** Item ids, the next prize first. */
	queue: z.array(objectIdText).max(HUNT_RUN_LIMITS.queue),
	/** Days between the end of a hunt and the start of the next. */
	restDays: whole(HUNT_RUN_LIMITS.restDays),
	/** Days without play until a card goes back into play. */
	returnDays: whole(HUNT_RUN_LIMITS.returnDays),
	/** Cards go back into play when their holder stopped playing. */
	returns: z.boolean(),
	/** Days without play until the holder gets a notice. */
	warnDays: whole(HUNT_RUN_LIMITS.warnDays),
});
export type HuntSettings = z.infer<typeof huntSettingsSchema>;

const noticeFirst = ({ returnDays, warnDays }: HuntSettings): boolean =>
	warnDays < returnDays;
const NOTICE_FIRST = {
	message: "The notice must come before the card goes back.",
	path: ["warnDays"],
};

export const huntSettingsInputSchema = huntSettingsSchema.refine(
	noticeFirst,
	NOTICE_FIRST
);

/** PUT /api/admin/hunts/settings (admin). */
export const huntSettingsSaveSchema = huntSettingsSchema
	.extend({
		/**
		 * The settings the form started from. With them only what differs from
		 * them is saved, and a setting somebody else changed meanwhile refuses
		 * the save: 409 CHANGED_MEANWHILE.
		 */
		seen: huntSettingsSchema.optional(),
	})
	.refine(noticeFirst, NOTICE_FIRST);
export type HuntSettingsSave = z.infer<typeof huntSettingsSaveSchema>;
