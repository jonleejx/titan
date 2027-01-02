// What a screen says when the server's answer is not the usual one: a rejected
// event, an item that is gone, a loadout that did not load, a ban, a session
// that ended elsewhere, a long notice, a name with colour tags. Each one changes a real answer or refuses it.
import { expect, type Page, type Route, test } from "@playwright/test";

import { openEvent, seen, visit } from "../support/screen";
import { API } from "../support/session";

const EVENT = /\/api\/events\/[a-f0-9]{24}$/;
// Its id, so that the report "seen" (/items/seen) keeps its own answer.
const ITEM = /\/api\/inventory\/items\/[a-f0-9]{24}$/;
const LOADOUT = `${API}/api/inventory/loadout`;
const REJECTED = "This event has been deleted or rejected";

type Json = Record<string, unknown>;

/** Answers a read with the server's own answer, changed by `change`. */
const answerWith =
	<T extends Json>(change: (data: T) => void) =>
	async (route: Route) => {
		const response = await route.fetch();
		const data = (await response.json()) as T;
		change(data);
		await route.fulfill({ json: data, response });
	};

const refuse = (status: number, code: string, message: string) => ({
	json: { error: { code, message } },
	status,
});

/** Opens the page of an item of u06 and returns its address. */
async function openItem(page: Page) {
	await visit(page, "/inventory");
	await seen(page, /Fire Trail/).click();
	await expect(page).toHaveURL(/\/inventory\/[^/]+$/);
	await expect(seen(page, /^Actions$/i)).toBeVisible();
	return page.url();
}

export function refusals() {
	test("a rejected event says so, with the reason and no answers (#2778)", async ({
		page,
	}) => {
		await page.route(
			EVENT,
			answerWith<{ event: Json }>(({ event }) => {
				event.deleted = true;
				event.remarks = "Clashes with the winter cup";
			})
		);
		await openEvent(page);
		await expect(seen(page, REJECTED)).toBeVisible();
		await expect(
			seen(page, "Reason: Clashes with the winter cup")
		).toBeVisible();
		await expect(page.getByRole("tab", { name: /^Maybe/ })).toHaveCount(0);
		await expect(page.getByText(/^Join server/)).toHaveCount(0);
	});

	test("an event that waits for review takes no answers (#2778)", async ({
		page,
	}) => {
		await page.route(
			EVENT,
			answerWith<{ event: Json }>(({ event }) => {
				event.pending = true;
			})
		);
		await openEvent(page);
		await expect(seen(page, "Pending review")).toBeVisible();
		await expect(page.getByRole("tab", { name: /^Maybe/ })).toHaveCount(0);
	});

	test("Progress leads to the contracts and the event packs (#2783)", async ({
		page,
	}) => {
		await page.route(/\/contracts\/mine$/, (route) =>
			route.fulfill({ json: { items: [] } })
		);
		await visit(page, "/progress");
		await expect(
			seen(page, "Take one on the website, or in game with !contracts.")
		).toBeVisible();
		await expect(seen(page, "Take and claim contracts")).toBeVisible();
		await expect(seen(page, "Campaigns and event packs")).toBeVisible();
	});

	test("an item that is gone loses its page and its buttons (#2787)", async ({
		page,
	}) => {
		const url = await openItem(page);
		await page.waitForTimeout(1500); // persister throttle: 1 s
		await page.route(ITEM, (route) =>
			route.fulfill(refuse(404, "NOT_FOUND", "Item not found."))
		);
		// The kept copy is trusted for 30 s: a minute later the app reads it again.
		await page.clock.setFixedTime(Date.now() + 60_000);
		await page.goto(url);
		await expect(seen(page, "No longer here")).toBeVisible();
		await expect(page.getByRole("switch", { name: "Favourite" })).toHaveCount(
			0
		);
	});

	test("using up an item leaves its page (#2787)", async ({ page }) => {
		await page.route(
			ITEM,
			answerWith<{ actions: Json }>(({ actions }) => {
				actions.primary = "use";
			})
		);
		await page.route(/\/api\/inventory\/items\/[^/]+\/use$/, (route) =>
			route.fulfill({ json: { consumed: true, message: "Used." } })
		);
		const url = await openItem(page);
		await seen(page, /^Use item$/).click();
		await expect(page).not.toHaveURL(url);
		await expect(page).toHaveURL(/\/inventory$/);
	});

	test("Equip sends nothing while the loadout did not load (#2788)", async ({
		page,
	}) => {
		const said: string[] = [];
		page.on("dialog", (dialog) => {
			said.push(dialog.message());
			dialog.accept().catch(() => undefined);
		});
		const writes: string[] = [];
		page.on("request", (r) => {
			if (r.method() === "PUT") {
				writes.push(r.url());
			}
		});
		await page.route(
			ITEM,
			answerWith<{ actions: Json }>(({ actions }) => {
				actions.equipSlots = [{ label: "Trail", slot: 1 }];
			})
		);
		await page.route(LOADOUT, (route) =>
			route.fulfill(refuse(400, "BAD_REQUEST", "x"))
		);
		await openItem(page);
		await page.getByRole("button", { name: "Equip as Trail" }).click();
		await expect
			.poll(() => said.join("\n"))
			.toContain("Your loadout did not load");
		expect(writes, "nothing is equipped").toEqual([]);
	});

	test("a ban shows its reason and the way to appeal on the Me tab (#2795)", async ({
		page,
	}) => {
		await page.route(
			`${API}/api/core/me`,
			answerWith((me) => {
				me.ban = {
					createdAt: "2026-12-20T10:00:00.000Z",
					expiresAt: null,
					id: "4242",
					permanent: true,
					reason: "Chat spam",
				};
			})
		);
		await visit(page, "/me");
		await expect(seen(page, "Your account is banned")).toBeVisible();
		await expect(seen(page, "Chat spam")).toBeVisible();
		await expect(seen(page, "Permanent ban · ID 4242")).toBeVisible();
		await expect(seen(page, "See the ban and appeal")).toBeVisible();
	});

	test("a session that ended elsewhere brings the sign-in button (#2796)", async ({
		context,
		page,
	}) => {
		await visit(page, "/me");
		await expect(seen(page, /^Sign out$/)).toBeVisible();
		await context.clearCookies();
		// The next read is refused, and that alone must be enough.
		await seen(page, /^Inventory$/).click();
		await expect(page).toHaveURL(/\/inventory$/);
		await page.goBack();
		await expect(seen(page, /Sign in with Steam/)).toBeVisible();
		await expect(page.getByText(/^Sign out$/)).toHaveCount(0);
	});

	test("a player's name is shown without its colour tags (#6970)", async ({
		page,
	}) => {
		await page.route(
			/\/api\/stats\/leaderboards\/overall(?:\?.*)?$/,
			answerWith<{ items: { player: Json }[] }>(({ items }) => {
				if (items[0]) {
					items[0].player.name = "<#ef8141>Ember Fox";
				}
			})
		);
		await visit(page, "/leaderboards");
		await expect(seen(page, /^Ember Fox$/)).toBeVisible();
	});

	test("the daily reaction opens the forum of the app (#6971)", async ({
		page,
	}) => {
		// u06 did every task in the seed.
		await page.route(
			/\/api\/progression\/dailies$/,
			answerWith<{ tasks: Json[] }>((state) => {
				state.tasks = state.tasks
					.filter((task) => task.key === "forumReact")
					.map((task) => ({ ...task, available: true, resetsAt: null }));
			})
		);
		await visit(page, "/progress");
		await page.getByRole("button", { name: /^Go to React to / }).click();
		await expect(page).toHaveURL(/\/forum$/);
	});

	test("a long notice shows all of its text (#2801)", async ({ page }) => {
		const end = "Redeem it at titan.tf/redeem before 31 January.";
		await page.route(/\/api\/[^?]*notifications(?:\?.*)?$/, (route) =>
			route.request().method() === "GET"
				? answerWith<{ items?: Json[] }>(({ items }) => {
						if (items?.[0]) {
							items[0].message = `${"Your gift card is ready. ".repeat(12)}${end}`;
						}
					})(route)
				: route.continue()
		);
		await visit(page, "/notifications");
		const text = seen(page, new RegExp(end.slice(0, 20)));
		await expect(text).toBeVisible();
		const cut = await text.evaluate(
			(el) => el.scrollHeight > el.clientHeight + 1
		);
		expect(cut, "the text is cut off").toBe(false);
	});
}
