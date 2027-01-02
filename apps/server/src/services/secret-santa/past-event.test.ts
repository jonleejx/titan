/// <reference types="bun" />
// The Secret Santa page between two Christmases (#6997): the last event stays,
// with its results, until the next one is made.
import { beforeEach, expect, test } from "bun:test";

import { createEvent, currentEvent, shownEvent } from "./schedule";
import {
	dec,
	makeEvent,
	matchedEvent,
	setupSantaDb,
	wipe,
} from "./test-helpers";
import { buildState } from "./views";

setupSantaDb();
beforeEach(wipe);

const JUNE = new Date("2027-06-01T00:00:00.000Z");

test("no event was ever made: nothing to show", async () => {
	expect((await buildState(null, JUNE)).event).toBeNull();
});

test("months later the page still shows how the last event ended", async () => {
	await matchedEvent(3);
	expect(await currentEvent(JUNE)).toBeNull();
	expect((await buildState(null, JUNE)).event).toMatchObject({
		joinedCount: 3,
		stage: "done",
		year: 2026,
	});
});

test("the next event takes over as soon as it is there", async () => {
	await makeEvent();
	await createEvent(2027);
	expect((await shownEvent(JUNE))?.year).toBe(2027);
	expect((await shownEvent(dec(10)))?.year).toBe(2026);
});
