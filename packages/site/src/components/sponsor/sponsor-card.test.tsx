/// <reference types="bun" />
import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { SponsorCard } from "./sponsor-card";

const nothing = () => undefined;
const LINE = {
	href: "https://example.com/a",
	id: "1".repeat(24),
	sponsor: "Example",
	text: "Example text.",
};

const draw = (line: typeof LINE | null) =>
	(["chat", "page", "sidebar"] as const).map((look) =>
		renderToStaticMarkup(
			<SponsorCard
				line={line}
				look={look}
				onClose={nothing}
				onCount={nothing}
			/>
		)
	);

test("an empty slot is not there at all", () => {
	expect(draw(null)).toEqual(["", "", ""]);
});

test("a line is labelled, can be closed and its link is marked as paid", () => {
	for (const html of draw(LINE)) {
		expect(html).toContain(">Sponsor</span>");
		expect(html).toContain('href="https://example.com/a"');
		expect(html).toContain('rel="sponsored noopener noreferrer"');
		expect(html).toContain('aria-label="Hide the sponsor line of Example"');
	}
});
