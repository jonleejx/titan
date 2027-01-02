// When Secret Santa runs, apart from ./secret-santa: the site's navigation asks
// it on every page, and only the event's own pages need the rest.
//
// Pure data and functions: web, native and the server import this file.

import { christmasSeason } from "./christmas-season";

/** Every stage time of one event, ISO strings in UTC. */
export interface SantaSchedule {
	/** Unopened parcels are delivered to their recipients. */
	deliverAt: string;
	/** Recipients can open their parcel. */
	opensAt: string;
	/** Joining closes; the last match runs. */
	signupClosesAt: string;
	/** Joining opens. */
	signupOpensAt: string;
}

/**
 * The schedule of a year, in UTC: joining opens on 1 Dec at 00:00 and closes
 * on 24 Dec at 23:00 (the last match), gifts open on 25 Dec at 00:00, and
 * unopened ones are delivered when Christmas ends (./christmas-season.ts).
 */
export function defaultSantaSchedule(year: number): SantaSchedule {
	const dec = (day: number, hour = 0) => Date.UTC(year, 11, day, hour);
	const iso = (ms: number) => new Date(ms).toISOString();
	return {
		deliverAt: iso(christmasSeason(year).until),
		opensAt: iso(dec(25)),
		signupClosesAt: iso(dec(24, 23)),
		signupOpensAt: iso(dec(1)),
	};
}
