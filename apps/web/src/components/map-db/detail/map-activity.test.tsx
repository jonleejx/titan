import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { MapActivity } from "./map-activity";

const day = (peakPlayers: number, secondsPlayed: number) => ({
	day: "2026-12-26",
	peakPlayers,
	secondsPlayed,
	uniquePlayers: 0,
});

const page = (peakPlayers: number, secondsPlayed: number) =>
	renderToStaticMarkup(
		<MapActivity
			byHour={new Array(24).fill(0)}
			daily={[day(peakPlayers, secondsPlayed)]}
		/>
	);

describe("when people play a map", () => {
	test("days without anybody say so instead of an empty chart", () => {
		const html = page(0, 0);
		expect(html).toContain("No play recorded by day yet.");
		expect(html).not.toContain("Play per day");
	});

	test("a day with players shows the chart", () => {
		const html = page(4, 3600);
		expect(html).toContain("Play per day");
		expect(html).not.toContain("No play recorded by day yet.");
	});

	test("a day with a peak only shows the chart too", () => {
		expect(page(2, 0)).toContain("Play per day");
	});
});
