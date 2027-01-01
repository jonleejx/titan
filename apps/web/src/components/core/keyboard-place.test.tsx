/// <reference types="bun" />

// What a screen reader and a keyboard meet: names that tell two buttons apart,
// buttons that keep the focus while they wait, and searches that say what they
// found (#6632).
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { ChoiceTile } from "@/components/flair/look-tiles";
import { PickContractList } from "@/components/guilds-hq/live/pick-contract-list";
import { StringListInput, TagsInput } from "@/components/workshop/client";

const nothing = () => undefined;
const OFF = /<button[^>]*\sdisabled=""/;

describe("names of buttons that stand beside their like", () => {
	test("a tag's button says which tag it takes off", () => {
		const html = renderToStaticMarkup(
			<TagsInput onChange={nothing} value={["red", "blue"]} />
		);
		expect(html).toContain('aria-label="Remove red"');
		expect(html).toContain('aria-label="Remove blue"');
	});

	test("so does the button of an answer in a list", () => {
		const html = renderToStaticMarkup(
			<StringListInput onChange={nothing} values={["Yes", "No"]} />
		);
		expect(html).toContain('aria-label="Remove option 1"');
		expect(html).toContain('aria-label="Remove option 2"');
	});
});

test("a look that is being saved is off, and still takes the focus", () => {
	const html = renderToStaticMarkup(
		<ChoiceTile disabled name="Ring" onClick={nothing}>
			ring
		</ChoiceTile>
	);
	expect(html).toContain('aria-disabled="true"');
	expect(html).not.toMatch(OFF);
});

test("the contract search has its live region before anything is typed", () => {
	const html = renderToStaticMarkup(
		<PickContractList
			busyId={null}
			items={[
				{
					category: "job",
					contractId: "one",
					description: "",
					name: "First",
					scoreGoal: 10,
					tasks: [],
				},
			]}
			onPick={nothing}
		/>
	);
	expect(html).toContain('<p class="sr-only" role="status"></p>');
});
