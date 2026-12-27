/// <reference types="bun" />

// The server draws the birthday card with the player's real dates (#3115): it
// writes them in the account's time zone, not in its own, or the browser
// would draw other words.
import { describe, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";

import type { SettingsResponse } from "@/components/core/types";

import { BirthdayCard } from "./birthday-card";
import { SAMPLE_SETTINGS } from "./general-sample";

/** Already 6 January in Auckland. */
const LOCKED_UNTIL = "2027-01-05T12:00:00.000Z";
/** Still 5 January in Honolulu. */
const LATE = "2027-01-06T08:00:00.000Z";

const html = (timezone: string, lockedUntil: string) => {
	const data: SettingsResponse = {
		...SAMPLE_SETTINGS,
		birthday: { ...SAMPLE_SETTINGS.birthday, lockedUntil },
		general: { ...SAMPLE_SETTINGS.general, timezone },
	};
	return renderToStaticMarkup(
		<QueryClientProvider client={new QueryClient()}>
			<BirthdayCard data={data} />
		</QueryClientProvider>
	);
};

describe("the birthday card's dates", () => {
	test("follow the account's time zone", () => {
		expect(html("Pacific/Auckland", LOCKED_UNTIL)).toContain("6 January 2027");
		expect(html("Pacific/Honolulu", LATE)).toContain("5 January 2027");
	});

	test("are in UTC without one", () => {
		expect(html("", LOCKED_UNTIL)).toContain("5 January 2027");
	});
});
