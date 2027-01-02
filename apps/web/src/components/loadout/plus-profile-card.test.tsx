/// <reference types="bun" />

// What a member whose Titan+ ended can still take off (#6478, #6867).
import { describe, expect, test } from "bun:test";
import {
	PLAYER_SETTING_DEFAULTS,
	type PlayerSettingsResponse,
} from "@hype/contracts/player-settings";

import { SAMPLE_SETTINGS } from "@/app/(site)/settings/general/general-sample";
import {
	allSwitches,
	renderWithSwitches,
} from "@/lib/testing/render-with-switches";

import { PlusProfileCard } from "./plus-profile-card";

const SETTINGS: PlayerSettingsResponse = {
	lockedOptions: {},
	lockedSettings: ["customTitle", "nameColor"],
	saved: [],
	updatedAt: {},
	values: PLAYER_SETTING_DEFAULTS,
};

const card = (plus: Partial<typeof SAMPLE_SETTINGS.plus>) =>
	renderWithSwitches(
		<PlusProfileCard
			data={{
				...SAMPLE_SETTINGS,
				plus: { ...SAMPLE_SETTINGS.plus, ...plus },
			}}
			settings={SETTINGS}
		/>,
		allSwitches(true)
	);

describe("the Titan+ profile card without Titan+", () => {
	test("has a Remove button for a custom title that is still there", () => {
		const html = card({ customTitle: "Old Boss" });
		expect(html).toContain('aria-label="Remove: Custom title"');
		expect(html).not.toContain('aria-label="Remove: Profile URL"');
	});

	test("has none when nothing is left", () => {
		expect(card({})).not.toContain('aria-label="Remove');
	});
});
