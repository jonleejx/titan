// Work package: events — extra scheduled jobs owned by this package (append here).
import {
	endChristmas2026Once,
	syncChristmas,
} from "../services/events/christmas-end";
import {
	addChristmasEvent,
	dressChristmasEvent,
} from "../services/events/christmas-event";
import { fixLegacyEventsOnce } from "../services/events/legacy-fix";
import { liveRaidPool } from "../services/events/raid-pool";
import { reportStartingSoon, startDailyRaid } from "../services/events/reports";
import {
	addNewYearEventOnce,
	addPetWeekEventOnce,
	drawNewYearOnce,
	dropClosedSmissmasRewardsOnce,
	linkSmissmasCampaignOnce,
	openSmissmasCampaignOnce,
	seedSeasonalEventsOnce,
} from "../services/events/seasonal-seed";
import { familyPhotoJob } from "./family-photo";
import { huntJob } from "./hunt";
import { adventJobs } from "./pkg-advent";
import { secretSantaJobs } from "./secret-santa";
import { stormsJob } from "./storms";
import { tournamentsJob } from "./tournaments";
import { tugOfWarJob } from "./tug-of-war";
import { defineJob, type Job } from "./types";

/** Legacy dailyraid.php: pick a new 2x gems/XP gamemode every day. */
const dailyRaid = defineJob({
	name: "daily-raid",
	onTheMinute: true,
	async run(ctx) {
		// Idempotent: one raid per UTC day (unique DailyRaid.day). Also runs
		// on start, which catches up a missed day and re-picks a retired mode.
		const now = new Date();
		const pool = await liveRaidPool(now);
		const { created, raid } = await startDailyRaid(now, undefined, pool);
		ctx.log(created ? "daily raid started" : "daily raid already set", {
			gamemode: raid?.gamemode,
			pool,
		});
		return { created, gamemode: raid?.gamemode ?? null };
	},
	runOnStart: true,
	schedule: "1 0 * * *", // daily 00:01 UTC
	timeoutMs: 5 * 60_000,
});

/**
 * "Starting soon" again, half an hour and five minutes before an event. Run by
 * the delayed job queue at those moments (./stream/arm-rules.ts); the schedule
 * is the backstop. Idempotent: each event and start time is claimed once.
 */
export const eventReportHalfHour = defineJob({
	name: "event-report-30min",
	async run(ctx) {
		const result = await reportStartingSoon("half-hour", new Date());
		if (result.events.length > 0) {
			ctx.log("announced events starting in 30 minutes", { ...result });
		}
		return result;
	},
	schedule: "*/5 * * * *",
	timeoutMs: 60_000,
});

export const eventReportFiveMinutes = defineJob({
	name: "event-report-5min",
	async run(ctx) {
		const result = await reportStartingSoon("five-minutes", new Date());
		if (result.events.length > 0) {
			ctx.log("announced events starting in 5 minutes", { ...result });
		}
		return result;
	},
	schedule: "*/5 * * * *",
	timeoutMs: 60_000,
});

/**
 * The seasonal events the site itself proves (#144), added once; a no-op from
 * then on. After that staff keep the list in the admin panel.
 */
const seedSeasonalEvents = defineJob({
	name: "seed-seasonal-events",
	async run(ctx) {
		const result = await seedSeasonalEventsOnce();
		if (result) {
			ctx.log("added the first seasonal events", { ...result });
		}
		const steps = [
			await linkSmissmasCampaignOnce(),
			await addNewYearEventOnce(),
			await drawNewYearOnce(),
			await addPetWeekEventOnce(),
			await dropClosedSmissmasRewardsOnce(),
			await openSmissmasCampaignOnce(),
			await endChristmas2026Once(ctx.startedAt),
		];
		const changed = steps.reduce((sum, step) => sum + (step?.changed ?? 0), 0);
		return { changed: (result?.changed ?? 0) + changed };
	},
	runOnStart: true,
	schedule: "11 * * * *",
	timeoutMs: 60_000,
});

/**
 * Christmas ends by itself on 2 January 16:00 UTC and starts again on
 * 1 December (#6997): the campaign and the contracts that have no end of their
 * own follow the season. Two small reads when there is nothing to do.
 */
const christmasSeasonJob = defineJob({
	name: "christmas-season",
	onTheMinute: true,
	async run(ctx) {
		const result = await syncChristmas(ctx.startedAt);
		if (result.reopened || result.offers > 0 || result.runs > 0) {
			ctx.log("christmas followed its dates", { ...result });
		}
		return result;
	},
	runOnStart: true,
	schedule: "*/5 * * * *",
	timeoutMs: 60_000,
});

/** Christmas Day on the calendar, so it is announced like every event (#402). */
const christmasEvent = defineJob({
	name: "add-christmas-event",
	async run(ctx) {
		const added = await addChristmasEvent();
		if (added) {
			ctx.log("added Christmas Day to the events calendar");
		}
		const dressed = await dressChristmasEvent();
		return { added, dressed };
	},
	runOnStart: true,
	schedule: "13 * * * *",
	timeoutMs: 60_000,
});

/**
 * Events of the old site: right ends for the yearly copies and texts without
 * slash escapes (#1995). A one-time step at the first deploy, then one read.
 */
const fixLegacyEvents = defineJob({
	name: "fix-legacy-events",
	async run(ctx) {
		const result = await fixLegacyEventsOnce(new Date());
		if (result) {
			ctx.log("old events corrected", { ...result });
		}
		return result;
	},
	runOnStart: true,
	schedule: "17 * * * *",
	timeoutMs: 60_000,
});

// The seasonal event jobs (advent calendar: ./pkg-advent.ts, Secret Santa:
// ./secret-santa.ts), the Overcharge Storms (./storms.ts), The Hunt
// (./hunt.ts), Black vs White (./tug-of-war.ts) and the tournaments
// (./tournaments.ts) are registered here because jobs/index.ts is on the
// long-file baseline and must not grow.
export const eventsJobs: Job[] = [
	dailyRaid,
	eventReportHalfHour,
	eventReportFiveMinutes,
	seedSeasonalEvents,
	christmasSeasonJob,
	christmasEvent,
	fixLegacyEvents,
	familyPhotoJob,
	stormsJob,
	huntJob,
	tournamentsJob,
	tugOfWarJob,
	...adventJobs,
	...secretSantaJobs,
];
