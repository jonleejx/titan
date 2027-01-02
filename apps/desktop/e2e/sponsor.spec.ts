// A sponsor's line (titantf/titan#953) against the browser mock
// (site/mock-sponsor.ts): one on Home and one in the sidebar, closed for good
// by its button, and nothing at all without a booking, signed out or for a
// viewer who sees no ads.
import { expect, type Page, test } from "@playwright/test";

import { open, seriousViolations, watch } from "./helpers";

const HOME = "[data-testid=sponsor-page]";
const SIDEBAR = "#app-sidebar [data-testid=sponsor-sidebar]";

const expectNone = async (page: Page) => {
	await expect(page.getByRole("region", { name: "Live now" })).toBeVisible();
	// The card is a chunk of its own: a line would come after the page.
	await page.waitForLoadState("networkidle");
	await expect(page.locator(HOME)).toHaveCount(0);
	await expect(page.locator(SIDEBAR)).toHaveCount(0);
};

test("Home and the sidebar show a booked line, each marked as a sponsor", async ({
	page,
}) => {
	const problems = watch(page);
	await open(page, "home", ["no-auto-update", "signed-in", "sponsor"]);
	for (const slot of [HOME, SIDEBAR]) {
		await expect(page.locator(slot)).toContainText("Sponsor");
		await expect(page.locator(slot).getByRole("link")).toHaveAttribute(
			"rel",
			"sponsored noopener noreferrer"
		);
		expect(await seriousViolations(page, slot)).toEqual([]);
	}
	expect(problems).toEqual([]);
});

test("a closed line stays closed after the launcher opens again", async ({
	page,
}) => {
	await open(page, "home", ["no-auto-update", "signed-in", "sponsor"]);
	await page
		.locator(HOME)
		.getByRole("button", { name: "Hide the sponsor line of Example" })
		.click();
	await expect(page.locator(HOME)).toHaveCount(0);
	await page.reload();
	await expect(page.locator(SIDEBAR)).toBeVisible();
	await expect(page.locator(HOME)).toHaveCount(0);
});

test("without a booking, without ads or signed out there is nothing", async ({
	page,
}) => {
	await open(page, "home", ["no-auto-update", "signed-in"]);
	await expectNone(page);
	await open(page, "home", [
		"no-auto-update",
		"signed-in",
		"sponsor",
		"no-ads",
	]);
	await expectNone(page);
	await open(page, "home", ["no-auto-update", "sponsor"]);
	await expectNone(page);
});
