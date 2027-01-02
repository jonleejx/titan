// What staff type on the server pages while a save is on its way (#6964). Each
// test holds one request back, types or opens something meanwhile, lets it go,
// and looks at what is still there. Nothing reaches a game server: the servers
// are demo ones registered here.
import { PLAIN_THEME_LOOK } from "@hype/contracts/staff-server-theme-looks";
import { expect, type Page, test } from "@playwright/test";

import { BASE_URL } from "../env";
import { runId, type Session } from "../flows/helpers";
import { SLOW, write } from "../social-proof/kit";
import { dialogWith, enter, shoot } from "./kit";

const STAFF = "/api/servers/admin";
const PAGES = "/admin/servers";
/** Typed while the request is on its way. */
const MEANWHILE = "Typed while it was on its way.";

/** Holds the requests with this method and address until `release`. */
async function hold(page: Page, method: string, address: string) {
	const gate = Promise.withResolvers<void>();
	await page.route(`**${address}`, async (route) => {
		if (route.request().method() === method) {
			await gate.promise;
		}
		await route.fallback();
	});
	const sent = page.waitForRequest(
		(request) => request.method() === method && request.url().endsWith(address),
		SLOW
	);
	return { release: () => gate.resolve(), sent };
}

/** An empty demo server that is online. */
async function gameServer({ api, context }: Session): Promise<string> {
	const { server, token } = await write<{
		server: { id: string };
		token: string;
	}>(api, "POST", `${STAFF}/registry`, {
		address: `203.0.113.64:${20_000 + (Date.now() % 40_000)}`,
		region: "SEA",
		tags: [],
	});
	const res = await context.request.post("/api/game/v1/heartbeat", {
		data: {
			hostname: "Walk of the staff pages",
			map: "cp_badlands",
			playerList: [],
			players: 0,
			slots: 10,
		},
		headers: { authorization: `Bearer ${token}`, origin: BASE_URL },
	});
	expect(res.status(), await res.text()).toBe(200);
	return server.id;
}

interface Saved {
	id?: string;
	key?: string;
	revision: number;
}

const EDITORS = [
	{ create: "configs/packs", folder: "configs", noun: "game mode" },
	{ create: "templates", folder: "templates", noun: "template" },
	{ create: "map-pools", folder: "map-pools", noun: "pool" },
	{ create: "mission-pools", folder: "mission-pools", noun: "pool" },
] as const;

for (const { create, folder, noun } of EDITORS) {
	test(`${folder}: an edit during Go back stays (#6964)`, async ({
		browser,
	}) => {
		test.setTimeout(180_000);
		const { api, page } = await enter(browser, "admin");
		const first = await write<Saved>(api, "POST", `${STAFF}/${create}`, {
			description: "The first note.",
			name: `Walk ${runId()}`,
		});
		const path = `${folder}/${first.key ?? first.id}`;
		await write(api, "PATCH", `${STAFF}/${path}`, {
			description: "The second note.",
			revision: first.revision,
		});
		await page.goto(`${PAGES}/${path}`);
		const note = page.getByLabel("Note for staff", { exact: true });
		await expect(note).toHaveValue("The second note.", SLOW);

		const restore = await hold(page, "POST", `${STAFF}/${path}/restore`);
		await page
			.getByRole("button", { name: `Go back to version ${first.revision}` })
			.click(SLOW);
		await dialogWith(page, "Go back to version")
			.getByRole("button", { exact: true, name: "Go back" })
			.click();
		await restore.sent;
		await note.fill(MEANWHILE);
		restore.release();
		await expect(
			page.getByText(`Back to version ${first.revision}`).first()
		).toBeVisible(SLOW);
		// The page loads the new version after the message: look when it is in.
		await page.waitForTimeout(1500);
		await expect(note).toHaveValue(MEANWHILE);
		const outdated = page.getByText(
			`A newer version of this ${noun} was saved. Discard your changes to load it, then make them again.`
		);
		await expect(outdated).toBeVisible();
		await shoot(page, `6964-${folder}`, outdated);

		await page.getByRole("button", { name: "Discard" }).click();
		await expect(outdated).toBeHidden();
		await expect(note).not.toHaveValue(MEANWHILE);
	});
}

const BOXES = [
	{
		api: `${STAFF}/rcon`,
		box: "#rcon-command",
		button: "Run",
		name: "RCON",
		path: (id: string) => `${PAGES}/rcon?host=${id}`,
	},
	{
		api: `${STAFF}/console/command`,
		box: "#console-command",
		button: "Send",
		name: "console",
		path: (id: string) => `${PAGES}/${id}/console`,
	},
] as const;

for (const { api, box, button, name, path } of BOXES) {
	test(`${name}: a command typed while one is sent stays (#6964)`, async ({
		browser,
	}) => {
		test.setTimeout(180_000);
		const staff = await enter(browser, "admin");
		const { page } = staff;
		await page.goto(path(await gameServer(staff)));
		const line = page.locator(box);
		const send = page.getByRole("button", { exact: true, name: button });
		await line.fill("status", SLOW);
		await expect(send).toBeEnabled(SLOW);

		const command = await hold(page, "POST", api);
		await send.click();
		await command.sent;
		await expect(send).toBeDisabled();
		await line.fill("say The next one");
		command.release();
		await expect(send).toHaveAttribute("aria-busy", "false", SLOW);
		await expect(line).toHaveValue("say The next one");
		await shoot(page, `6964-${name.toLowerCase()}`, line);

		// Without typing in between the box is empty for the next one.
		await send.click();
		await expect(line).toHaveValue("", SLOW);
	});
}

test("map requests: a note in the next dialog stays (#6964)", async ({
	browser,
}) => {
	test.setTimeout(180_000);
	const { api, page } = await enter(browser, "admin");
	const { body } = await api.get<{ items: { id: string; mapName: string }[] }>(
		`${STAFF}/map-requests?status=open`
	);
	const [one, other] = body.items;
	if (!(one && other)) {
		throw new Error("the demo data has no two open map requests");
	}
	await page.goto(`${PAGES}/maps`);
	// The answer is made up: the demo request stays open for other tests.
	const address = `${STAFF}/map-requests/${one.id}`;
	await page.route(`**${address}`, (route) => route.fulfill({ json: one }));
	const decision = await hold(page, "PATCH", address);
	await page
		.getByRole("button", { name: `Accept the request for ${one.mapName}` })
		.click(SLOW);
	const first = dialogWith(page, `Accept the request for ${one.mapName}`);
	await first.getByRole("button", { name: "Accept request" }).click();
	await decision.sent;
	await first.getByRole("button", { name: "Cancel" }).click();
	await expect(first).toBeHidden(SLOW);

	await page
		.getByRole("button", { name: `Reject the request for ${other.mapName}` })
		.click();
	const next = dialogWith(page, `Reject the request for ${other.mapName}`);
	const note = next.getByLabel("Note to the player");
	await note.fill(MEANWHILE);
	const reject = next.getByRole("button", { name: "Reject request" });
	await expect(reject).toHaveAttribute("aria-busy", "true");
	decision.release();
	await expect(reject).toHaveAttribute("aria-busy", "false", SLOW);
	// A window that closes is gone within a second.
	await page.waitForTimeout(1500);
	await expect(note).toHaveValue(MEANWHILE);
	await shoot(page, "6964-map-requests");
});

test("add a map: nothing can be filled in while it is sent (#6964)", async ({
	browser,
}) => {
	test.setTimeout(180_000);
	const { page } = await enter(browser, "admin");
	const map = `cp_walk_${runId()}`;
	const workshopId = "3000000001";
	const places = { poolIds: [], serverIds: [], templateIds: [] };
	// Made up: no map is added, and Steam is not asked.
	await page.route(`**${STAFF}/map-adds/workshop?*`, (route) =>
		route.fulfill({
			json: { id: workshopId, map, pictureUrl: "", size: 1024, title: map },
		})
	);
	await page.route(`**${STAFF}/map-adds`, (route) =>
		route.request().method() === "POST"
			? route.fulfill({
					json: {
						...places,
						addedBy: "Walk",
						canRetry: false,
						createdAt: null,
						files: [],
						id: "0".repeat(24),
						map,
						open: false,
						servers: [],
						source: "workshop",
						steps: [],
						title: map,
						upload: null,
						workshopId,
					},
				})
			: route.fallback()
	);
	await page.goto(`${PAGES}/map-adds`);
	const form = page.getByRole("region", { exact: true, name: "Add a map" });
	await form.getByRole("tab", { name: "Steam Workshop" }).click(SLOW);
	const link = form.getByLabel("Workshop link or number");
	await link.fill(workshopId);
	await form.getByRole("button", { name: "Look up" }).click();
	const name = form.getByLabel("Map name");
	await expect(name).toHaveValue(map, SLOW);
	const add = await hold(page, "POST", `${STAFF}/map-adds`);
	await form.getByRole("button", { name: "Add this map" }).click();
	await add.sent;
	await expect(name).toBeDisabled();
	await expect(link).toBeDisabled();
	await shoot(page, "6964-add-a-map", name);
	add.release();
	await expect(name).toBeHidden(SLOW);
	await expect(link).toHaveValue("");
	await expect(link).toBeEnabled();
});

test("themes: the mix stays when its preset is deleted (#6964)", async ({
	browser,
}) => {
	test.setTimeout(180_000);
	const { api, page } = await enter(browser, "admin");
	const run = runId();
	const preset = await write<{ name: string }>(
		api,
		"POST",
		`${STAFF}/themes/presets`,
		{ look: PLAIN_THEME_LOOK, title: `Walk ${run}` }
	);
	await page.goto(`${PAGES}/themes/presets/${preset.name}`);
	const name = page.getByRole("textbox", { exact: true, name: "Name" });
	await expect(name).toHaveValue(`Walk ${run}`, SLOW);
	await name.fill(`Kept ${run}`);

	await write(api, "DELETE", `${STAFF}/themes/presets/${preset.name}`);
	await page.getByRole("button", { name: "Save on every server" }).click();
	const gone = page.getByText(
		"Somebody deleted this preset. Save your mix to keep it as a new one."
	);
	await expect(gone).toBeVisible(SLOW);
	await expect(name).toHaveValue(`Kept ${run}`);
	await shoot(page, "6964-themes", gone);

	await page.getByRole("button", { name: "Save preset" }).click();
	await page.waitForURL(`**${PAGES}/themes`, SLOW);
	const listed = page.getByText(`Kept ${run}`, { exact: true });
	await expect(listed.first()).toBeVisible(SLOW);
});

test("one server: what it runs follows its new template (#6964)", async ({
	browser,
}) => {
	test.setTimeout(180_000);
	const staff = await enter(browser, "admin");
	const { api, page } = staff;
	const template = `Walk ${runId()}`;
	await write(api, "POST", `${STAFF}/templates`, { name: template });
	await page.goto(`${PAGES}/${await gameServer(staff)}`);
	const runs = page.getByRole("region", { name: "What it runs on a map" });
	await runs.locator("#result-map").fill("cp_badlands", SLOW);
	await runs.getByRole("button", { name: "Show" }).click();
	await expect(runs.getByText("No game mode of this server")).toBeVisible(SLOW);
	await expect(runs.getByText("On the template")).toHaveCount(0);

	await page.getByRole("button", { name: "Pick a template" }).click();
	const dialog = page.getByRole("dialog", { name: "Pick a template" });
	await dialog.getByText(template, { exact: true }).click();
	await dialog.getByRole("button", { name: "Save template" }).click(SLOW);
	await page
		.getByRole("alertdialog")
		.getByRole("button", { name: "Save template" })
		.click();
	await expect(dialog).toBeHidden(SLOW);
	await expect(runs.getByRole("link", { name: template })).toBeVisible(SLOW);
	await shoot(page, "6964-one-server", runs);
});
