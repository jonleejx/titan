// A paid server sets itself up (titantf/titan#672): every step from an empty
// machine to the first report of its game, what stops a run, and when it gives
// up. Alchemy and GitHub are fakes in place of `fetch`.
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "bun:test";
import {
	GameServerModel,
	mongoose,
	ServerPurchaseModel,
	type ServerPurchaseRow,
	ServerTemplateModel,
} from "@hype/db";

import {
	clearTestDatabase,
	resetTestDatabase,
	SERVER_TEST_DB_URL,
} from "../../../../testing/db";
import { seedLive } from "../../live-state/testing";
import { templateOfServer } from "../../templates/lookup";
import { hashServerToken, rotateServerToken } from "../../tokens";
import {
	ADDRESS,
	addPurchase,
	offeredTemplate,
	readPurchase,
	SETTINGS,
} from "./fakes.testing";
import { runPurchaseSetups } from "./setup";
import {
	API_CONFIG_DIR,
	changeList,
	host,
	MACHINE_ID,
	sentTo,
	sentToken,
	startHost,
	stopHost,
	TOKEN_RE,
} from "./setup-fakes.testing";

const HOUR = 3_600_000;
const INSTALL = [
	"POST /source-mods/framework/install",
	"POST /files/upload",
	"POST /files/extract",
	"POST /files/extract",
	"POST /files/delete",
	"POST /files/upload",
	"POST /files/upload",
	"POST /power",
];

let logs: unknown[] = [];

beforeAll(async () => {
	await mongoose.connect(SERVER_TEST_DB_URL);
	await resetTestDatabase();
	await Promise.all(
		[GameServerModel, ServerPurchaseModel, ServerTemplateModel].map((m) =>
			m.syncIndexes()
		)
	);
}, 60_000);
beforeEach(async () => {
	await clearTestDatabase();
	startHost();
	logs = [];
});
afterAll(async () => {
	stopHost();
	await clearTestDatabase();
	await mongoose.disconnect();
});

/* --------------------------------- helpers -------------------------------- */

const run = () =>
	runPurchaseSetups({
		log: (message, data) => {
			logs.push({ data, message });
		},
		signal: new AbortController().signal,
	});

/** A paid purchase with its server in the registry, as ./reconcile.ts leaves it. */
async function paid(over: Partial<ServerPurchaseRow> = {}) {
	const { _id: serverId } = await GameServerModel.create({
		address: ADDRESS,
		alchemyId: MACHINE_ID,
		alchemyKey: "shop",
		enabled: true,
		trust: "community",
	});
	const templateId = new mongoose.Types.ObjectId(await offeredTemplate());
	const id = await addPurchase({
		alchemyId: MACHINE_ID,
		gameServerId: serverId,
		payment: "paid",
		setup: "machine",
		setupRequestedAt: new Date(),
		templateId,
		...over,
	});
	return { id, serverId, templateId };
}

const change = (id: string, set: Partial<ServerPurchaseRow>) =>
	ServerPurchaseModel.updateOne({ _id: id }, { $set: set });

const tokenHash = async (serverId: mongoose.Types.ObjectId) =>
	(await GameServerModel.findById(serverId).select("+apiKeyHash").lean())
		?.apiKeyHash;

/* ---------------------------------- tests --------------------------------- */

describe("a paid server", () => {
	test("goes from an empty machine to ready", async () => {
		const { id, serverId, templateId } = await paid();
		host.machine = { externalRef: id, id: MACHINE_ID, status: "provisioning" };
		expect(await run()).toEqual({ gaveUp: 0, later: 1, ready: 0 });
		expect((await readPurchase(id)).setupMessage).toContain("getting ready");

		host.machine = { externalRef: id, id: MACHINE_ID, status: "active" };
		host.players = null;
		await run();
		expect(await readPurchase(id)).toMatchObject({ setup: "machine" });
		expect((await readPurchase(id)).setupMessage).toContain("downloaded");
		expect(host.changes).toEqual([]);

		host.players = 0;
		// A report from before the install says nothing about it.
		await seedLive(serverId);
		await run();
		expect(await readPurchase(id)).toMatchObject({ setup: "starting" });
		expect(changeList()).toEqual(INSTALL);
		expect(JSON.parse(host.changes.at(-1)?.body ?? "")).toEqual({
			action: "restart",
		});
		expect(await run()).toEqual({ gaveUp: 0, later: 1, ready: 0 });

		await seedLive(serverId);
		expect(await run()).toEqual({ gaveUp: 0, later: 0, ready: 1 });
		expect(await readPurchase(id)).toMatchObject({
			setup: "ready",
			setupAttempts: 0,
			setupMessage: "",
		});
		const template = await templateOfServer(serverId);
		expect(String(template?._id)).toBe(String(templateId));

		// People play on it from here on: nobody touches it again.
		host.players = 5;
		host.asked = 0;
		expect(await run()).toEqual({ gaveUp: 0, later: 0, ready: 0 });
		expect(host.asked).toBe(0);
		expect(changeList()).toEqual(INSTALL);
	});

	test("gets its name, its own token and only the plugins it needs", async () => {
		const { id, serverId } = await paid({ name: "Bob's MvM" });
		await run();
		expect([...host.keys]).toEqual([`Bearer ${SETTINGS.ALCHEMY_SHOP_API_KEY}`]);
		expect(sentTo("tf/cfg")).toContain('hostname "Bob\'s MvM"');
		const { paths } = JSON.parse(host.changes[4]?.body ?? "{}");
		expect(paths).toHaveLength(4);
		expect(paths).toContain("tf/addons/sourcemod/plugins/titan-hire.smx");

		const token = sentToken();
		expect(token).not.toBe("");
		expect(await tokenHash(serverId)).toBe(hashServerToken(token));
		expect(JSON.stringify([logs, await readPurchase(id)])).not.toContain(token);
	});

	test("that sleeps is woken up", async () => {
		const { id } = await paid();
		host.machine = { id: MACHINE_ID, status: "hibernated" };
		await run();
		expect(changeList()).toEqual(["POST /wake"]);
		expect(await readPurchase(id)).toMatchObject({
			setup: "machine",
			setupAttempts: 0,
		});
	});

	test("waits for its row in the registry", async () => {
		const { id } = await paid({ gameServerId: null });
		await run();
		expect(host.changes).toEqual([]);
		expect(await readPurchase(id)).toMatchObject({ setup: "machine" });
	});

	test("is not changed while somebody plays on it", async () => {
		const { id } = await paid();
		host.players = 2;
		await run();
		expect(host.changes).toEqual([]);
		const row = await readPurchase(id);
		expect(row).toMatchObject({ setup: "installing", setupAttempts: 0 });
		expect(row.setupMessage).toContain("playing");
	});
});

describe("the template", () => {
	test("staff do not offer any more does not stop the setup", async () => {
		const { id, serverId } = await paid();
		await ServerTemplateModel.updateMany({}, { $set: { sponsorPick: false } });
		await run();
		expect(await readPurchase(id)).toMatchObject({ setup: "starting" });
		expect(await templateOfServer(serverId)).toBeNull();
	});

	test("the owner picked since then stays", async () => {
		const { serverId } = await paid();
		await ServerTemplateModel.create({ name: "Other", serverIds: [serverId] });
		await run();
		expect((await templateOfServer(serverId))?.name).toBe("Other");
	});
});

describe("nothing is asked", () => {
	test("without a purchase to set up", async () => {
		const { id } = await paid({ setup: "ready" });
		for (const set of [
			{ setup: "ready" },
			{ setup: "failed" },
			{ payment: "overdue", setup: "installing" },
			{ payment: "ended", setup: "starting" },
		] as const) {
			// biome-ignore lint/performance/noAwaitInLoops: one purchase, changed each time
			await change(id, set);
			expect(await run()).toEqual({ gaveUp: 0, later: 0, ready: 0 });
			expect(await readPurchase(id)).toMatchObject(set);
		}
		expect(host.asked).toBe(0);
	});

	test("without its own key, and no setup fails because of that", async () => {
		const { id } = await paid({
			setupRequestedAt: new Date(Date.now() - 2 * HOUR),
		});
		for (const key of [
			"",
			SETTINGS.ALCHEMY_API_KEY,
			SETTINGS.ALCHEMY_TEST_API_KEY,
		]) {
			process.env.ALCHEMY_SHOP_API_KEY = key;
			// biome-ignore lint/performance/noAwaitInLoops: the environment is shared
			await run();
		}
		expect(host.asked).toBe(0);
		expect(await readPurchase(id)).toMatchObject({ setup: "machine" });
	});
});

describe("a run stops writing", () => {
	test("when the setup was asked for again or is paid no longer", async () => {
		const { id, serverId } = await paid();
		const later = new Date(Date.now() + 1000);
		for (const set of [
			{ setup: "machine", setupRequestedAt: later },
			{ payment: "overdue" },
		] as const) {
			host.changes = [];
			host.during = ({ call }) =>
				call === "POST /files/extract" ? change(id, set) : undefined;
			// biome-ignore lint/performance/noAwaitInLoops: one purchase, changed each time
			expect(await run()).toEqual({ gaveUp: 0, later: 1, ready: 0 });
			expect(changeList()).toEqual(INSTALL.slice(0, 3));
			expect(await readPurchase(id)).toMatchObject({
				...set,
				setupAttempts: 0,
			});
		}
		expect(await tokenHash(serverId)).toBeUndefined();
	});

	test("when another run made a newer token, and the next does it again", async () => {
		const { id, serverId } = await paid();
		host.during = async ({ dir }) => {
			if (dir === API_CONFIG_DIR) {
				await rotateServerToken(serverId, 0);
			}
		};
		await run();
		expect(changeList()).not.toContain("POST /power");
		expect(await readPurchase(id)).toMatchObject({ setup: "installing" });

		host.during = () => undefined;
		host.changes = [];
		await run();
		expect(changeList()).toEqual(INSTALL);
		expect(await tokenHash(serverId)).toBe(hashServerToken(sentToken()));
	});

	test("and an older install is not ready while a newer one goes on", async () => {
		const { id, serverId } = await paid();
		let seen = "";
		host.during = async ({ call, dir }) => {
			if (dir === "tf/cfg") {
				// The other run is done, and its game reported already.
				await change(id, { setup: "starting" });
				await seedLive(serverId);
			}
			if (call === "POST /power") {
				seen = (await readPurchase(id)).setup;
			}
		};
		await run();
		expect(seen).toBe("installing");
		await run();
		expect(await readPurchase(id)).toMatchObject({ setup: "starting" });
	});

	test("at a machine of another purchase", async () => {
		const { id } = await paid();
		host.machine = {
			externalRef: "another",
			id: MACHINE_ID,
			status: "active",
		};
		await run();
		expect(host.changes).toEqual([]);
		expect(await readPurchase(id)).toMatchObject({ setupAttempts: 1 });
	});

	test("at a machine that is gone: the payment job decides", async () => {
		const { id } = await paid();
		host.machine = null;
		await run();
		expect(await readPurchase(id)).toMatchObject({
			setup: "machine",
			setupAttempts: 0,
			setupMessage: "",
		});
	});
});

describe("the setup gives up", () => {
	test("after five tries, in plain words and without the token", async () => {
		const { id } = await paid();
		host.refuses = ({ dir }) => dir === API_CONFIG_DIR;
		for (let attempt = 1; attempt < 5; attempt += 1) {
			// biome-ignore lint/performance/noAwaitInLoops: one try after the other
			expect(await run()).toEqual({ gaveUp: 0, later: 1, ready: 0 });
			expect(await readPurchase(id)).toMatchObject({
				setup: "installing",
				setupAttempts: attempt,
				setupMessage: "Something did not work. We try it again in a minute.",
			});
		}
		expect(await run()).toEqual({ gaveUp: 1, later: 0, ready: 0 });
		const row = await readPurchase(id);
		expect(row).toMatchObject({
			setup: "failed",
			setupAttempts: 5,
			setupMessage:
				"The Titan plugins could not be put on your server. Staff can see this.",
		});
		expect(changeList()).not.toContain("POST /power");
		// Staff find the reason in the log.
		expect(JSON.stringify(logs)).toContain("disk_full");
		expect(JSON.stringify([logs, row])).not.toMatch(TOKEN_RE);
	});

	test("after an hour", async () => {
		const { id } = await paid({
			setup: "starting",
			setupRequestedAt: new Date(Date.now() - HOUR - 1000),
		});
		expect(await run()).toEqual({ gaveUp: 1, later: 0, ready: 0 });
		expect(await readPurchase(id)).toMatchObject({
			setup: "failed",
			setupMessage:
				"The game did not report to Titan after it started again. Staff can see this.",
		});
		expect(host.asked).toBe(0);
	});
});
