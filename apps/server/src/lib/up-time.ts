// What this start of the API means for work that waits on the clock: while the
// API was away nobody could send it anything.

/** The start of this server process. */
export const BOOTED_AT = new Date(Date.now() - process.uptime() * 1000);

/**
 * After an outage the game servers send what they kept, a minute apart at
 * most. No result is made final before the API was up this long: the points
 * that are still to come can change it.
 */
export const SETTLE_AFTER_UP_MS = 5 * 60_000;
