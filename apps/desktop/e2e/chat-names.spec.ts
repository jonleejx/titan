// A player's name in Chat looks as on titan.tf: a colour you can read in both
// themes and the title they wear in its own gradient, with the same colour in
// a mention. Browser mock, as in desktop.spec.ts: kiwi.mock's own colour is
// pure yellow. LIVE_SHOTS saves screenshots for the issue.
import { expect, test } from "@playwright/test";

import { open, watch } from "./helpers";

const shots = process.env.LIVE_SHOTS;
/** What `readableColor("ffff00")` of packages/site gives in each theme. */
const YELLOW = { dark: "rgb(255, 255, 0)", light: "rgb(102, 102, 0)" };
/** The first two stops of the mock title's gradient. */
const TITLE = /90deg, rgb\(255, 122, 122\)[^,]*, rgb\(255, 195, 107\)/u;

for (const theme of ["dark", "light"] as const) {
	test(`${theme}: a chat name has its colour and title as on the site`, async ({
		page,
	}) => {
		const problems = watch(page);
		await page.addInitScript(
			(value) => localStorage.setItem("theme", value),
			theme
		);
		await open(page, "chat", ["signed-in", "no-auto-update"]);
		await page.getByRole("button", { name: "Start chatting" }).click();
		const log = page.getByRole("log", { name: "Global messages" });

		const author = log.getByRole("link", { name: /^kiwi\.mock.*Baker$/u });
		const name = author.last().getByText("kiwi.mock", { exact: true });
		await expect(name).toHaveCSS("color", YELLOW[theme]);
		const title = author.last().getByText("Baker", { exact: true });
		await expect(title).toHaveCSS("background-image", TITLE);
		await expect(title).toHaveCSS("background-size", "200% 100%");

		const mention = log.locator("p").getByRole("link", { name: "kiwi.mock" });
		await expect(mention.getByText("kiwi.mock", { exact: true })).toHaveCSS(
			"color",
			YELLOW[theme]
		);
		if (shots) {
			await expect(page.locator("#splash")).toHaveCount(0);
			await mention.scrollIntoViewIfNeeded();
			await page.screenshot({ path: `${shots}/chat-names-${theme}.png` });
		}
		expect(problems).toEqual([]);
	});
}
