// Test servers staff make themselves on Alchemy (titantf/titan#667): list,
// create, set up again, reset, sleep and wake, auto-stop and delete. The setup
// itself takes minutes and is the `test-server-setup` job's
// (./test-servers/setup). Status, console, files and plugin upload are the
// server machines pages (./hosts), which know these servers too. Each change
// first asks Alchemy whether the server is a closed test server, and is in the
// staff log. Without a test key nothing can be made and nothing is called.
import type { HostChange } from "@hype/contracts/staff-server-hosts";
import {
	type TestServer,
	type TestServerCreated,
	type TestServerList,
	type TestServerPower,
	type TestServerRegion,
	type TestSetupState,
	testServerName,
	testServerRegionLabel,
} from "@hype/contracts/staff-test-servers";
import { TestServerModel, type TestServerRow } from "@hype/db";

import { HttpError } from "../../lib/errors";
import type { LogHost } from "./hosts";
import { runChange, runLogged } from "./hosts/change";
import { hostCall, panelCall, panelCode } from "./hosts/client";
import { startSettings } from "./test-servers/pack";
import {
	needPanel,
	needTestServer,
	type PanelServer,
	panelServers,
	testAccount,
} from "./test-servers/panel";

export const TEST_SERVERS_FULL = {
	code: "TEST_SERVERS_FULL",
	description: "There are as many test servers as the key allows",
	status: 409,
};
export const TEST_SERVER_ASLEEP = {
	code: "TEST_SERVER_ASLEEP",
	description: "The test server must be on for this",
	status: 409,
};

/** Alchemy's machine for one: enough for TF2 with bots. */
const SIZE = "Standard_B2als_v2";
const CREATE_TIMEOUT_MS = 60_000;
const POWER_TIMEOUT_MS = 150_000;
const FULL_CODES = new Set(["admin_servers_max", "api_key_servers_max"]);

function toTestServer(
	server: PanelServer,
	row: TestServerRow | undefined
): TestServer {
	const { autoHibernate } = server;
	return {
		autoStopMinutes: autoHibernate?.enabled
			? (autoHibernate.idleMinutes ?? null)
			: null,
		createdAt: server.createdAt ?? null,
		id: server.id,
		name: server.name ?? "",
		region: testServerRegionLabel(server.complimentary?.region ?? ""),
		setup: row
			? { message: row.message, state: row.state, version: row.version }
			: null,
		status: server.status ?? "",
	};
}

export async function listTestServers(): Promise<TestServerList> {
	const { problem } = testAccount();
	if (problem) {
		return { items: [], problem };
	}
	const servers = await panelServers();
	const rows = await TestServerModel.find({
		serverId: { $in: servers.map((server) => server.id) },
	}).lean<TestServerRow[]>();
	const byId = new Map(rows.map((row) => [row.serverId, row]));
	return {
		items: servers.map((server) => toTestServer(server, byId.get(server.id))),
		problem: null,
	};
}

/** Hands the server to the setup job, which starts at `state`. */
const askSetup = (
	server: { id: string; name: string },
	state: TestSetupState
) =>
	TestServerModel.updateOne(
		{ serverId: server.id },
		{
			$set: {
				attempts: 0,
				checkedAt: null,
				message: "",
				name: server.name,
				open: true,
				requestedAt: new Date(),
				state,
			},
		},
		{ runValidators: true, upsert: true }
	);

export async function createTestServer(
	input: { name: string; region: TestServerRegion },
	log: LogHost
): Promise<TestServerCreated> {
	const panel = needPanel();
	const name = testServerName(input.name);
	const where = testServerRegionLabel(input.region);
	const id = await runLogged(
		log,
		`made test server ${name} in ${where}`,
		async () => {
			const { server } = await panelCall<{ server: PanelServer }>(
				panel,
				"POST",
				"/admin/servers",
				{
					json: {
						gameId: "tf2",
						inbound: "closed",
						name,
						provider: "azure",
						region: input.region,
						size: SIZE,
						variables: startSettings(),
					},
					timeoutMs: CREATE_TIMEOUT_MS,
				}
			).catch((error: unknown) => {
				throw FULL_CODES.has(panelCode(error))
					? new HttpError(
							409,
							TEST_SERVERS_FULL.code,
							"There are as many test servers as allowed. Delete a test server first."
						)
					: error;
			});
			await askSetup({ id: server.id, name }, "waiting");
			return server.id;
		}
	);
	return { id, ok: true };
}

const nameOf = (server: PanelServer) => server.name ?? server.id;

/** Puts SourceMod and the newest Titan plugins on it; its other files stay. */
export async function setUpTestServer(id: string, log: LogHost): Promise<void> {
	const { server } = await needTestServer(id);
	const name = nameOf(server);
	await runLogged(log, `set up test server ${name} again`, () =>
		askSetup({ id: server.id, name }, "waiting")
	);
}

/** Wipes every file on it; the job then sets it up as new. */
export async function resetTestServer(id: string, log: LogHost): Promise<void> {
	const { server } = await needTestServer(id);
	if (server.status !== "active" || server.agentConnected === false) {
		throw new HttpError(
			409,
			TEST_SERVER_ASLEEP.code,
			"It is not on. Wake it first, then reset it."
		);
	}
	const name = nameOf(server);
	await runLogged(log, `reset test server ${name} (all its files)`, () =>
		askSetup({ id: server.id, name }, "wiping")
	);
}

export async function setTestServerAutoStop(
	id: string,
	minutes: number | null,
	log: LogHost
): Promise<void> {
	const { server, target } = await needTestServer(id);
	await runLogged(
		log,
		minutes === null
			? `switched auto-stop of test server ${nameOf(server)} off`
			: `test server ${nameOf(server)} now stops after ${minutes} minutes without players`,
		() =>
			hostCall(target, "PATCH", "", {
				json: {
					autoHibernate:
						minutes === null
							? { enabled: false }
							: { enabled: true, idleMinutes: minutes },
				},
			})
	);
}

export async function powerTestServer(
	id: string,
	action: TestServerPower,
	log: LogHost
): Promise<HostChange> {
	const { server, target } = await needTestServer(id);
	const name = nameOf(server);
	return action === "sleep"
		? runChange(log, `put test server ${name} to sleep`, () =>
				hostCall(target, "POST", "/hibernate", { timeoutMs: POWER_TIMEOUT_MS })
			)
		: runChange(log, `woke test server ${name}`, () =>
				hostCall(target, "POST", "/wake", { timeoutMs: POWER_TIMEOUT_MS })
			);
}

/** Deletes the machine and its disk. */
export async function deleteTestServer(
	id: string,
	log: LogHost
): Promise<HostChange> {
	const { server, target } = await needTestServer(id);
	return await runChange(
		log,
		`deleted test server ${nameOf(server)}`,
		async () => {
			await hostCall(target, "DELETE", "", { timeoutMs: POWER_TIMEOUT_MS });
			await TestServerModel.deleteOne({ serverId: server.id });
		}
	);
}
