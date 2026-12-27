/// <reference types="bun" />

// The key art of a playlist in the server's HTML (#3118).
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { Art } from "./playlist-art";

const COVER = "/servers/covers/machineattacks.webp";

describe("a playlist's art in the HTML", () => {
	test("the first tile's loads before the rest", () => {
		const first = renderToStaticMarkup(<Art first src={COVER} />);
		expect(first).toContain('loading="eager"');
		expect(first.toLowerCase()).toContain('fetchpriority="high"');
	});

	test("every other one waits until it is near the screen", () => {
		const other = renderToStaticMarkup(<Art src={COVER} />);
		expect(other).toContain('loading="lazy"');
		expect(other.toLowerCase()).not.toContain("fetchpriority");
	});
});
