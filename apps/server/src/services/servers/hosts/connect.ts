// Connect a game server's machine to Alchemy, and disconnect it
// (titantf/titan#666). Alchemy only gets a record of the machine: nothing is
// installed on it, started, stopped or deleted, by either of the two. The
// answer to a connect has the token of the agent that is put on the machine by
// hand; it is shown once and never stored or logged here.
//
//   ALCHEMY_ADOPT_API_KEY   its own key (production: ALCHEMY_ADOPT_API_KEY_FILE),
//                           which may only adopt and detach servers, and
//                           detaches only those it adopted. Never the key of
//                           the live, the test or the bought servers.
//   ALCHEMY_ADOPT_OWNER_ID  the Alchemy account the servers are listed under:
//                           the one ALCHEMY_API_KEY belongs to, or that key
//                           cannot manage them afterwards.
//
// Both, and ALCHEMY_API_KEY with ALCHEMY_WRITES=on (./targets), must be set.
import {
	type ConnectHostInput,
	connectProblem,
	gamePortOf,
	type HostConnected,
} from "@hype/contracts/staff-server-connect";
import { GameServerModel, type mongoose } from "@hype/db";
import { isObjectIdString } from "@hype/db/lib/text";

import {
	badRequest,
	DomainError,
	HttpError,
	isDomainError,
	notFound,
} from "../../../lib/errors";
import { logEvent } from "../../../lib/request-log";
import { STAFF_PLACE_FIELDS, staffPlace } from "../format";
import type { LogHost } from "../hosts";
import { runLogged } from "./change";
import { HOST_UNREACHABLE, hostCall, panelCall, panelCode } from "./client";
import {
	type Env,
	type HostTarget,
	panelOrigin,
	resolveTarget,
} from "./targets";

export const HOST_CONNECT_OFF = {
	code: "HOST_CONNECT_OFF",
	description: "Connecting servers is not set up on the Titan server",
	status: 409,
};
export const HOST_CONNECTED_ALREADY = {
	code: "HOST_CONNECTED_ALREADY",
	description: "This server's machine is connected already",
	status: 409,
};
export const HOST_ADDRESS_TAKEN = {
	code: "HOST_ADDRESS_TAKEN",
	description: "Alchemy already has a server with this address",
	status: 409,
};
export const HOST_NOT_FROM_HERE = {
	code: "HOST_NOT_FROM_HERE",
	description: "This server was not connected from Titan, or is not connected",
	status: 409,
};

type Panel = Pick<HostTarget, "baseUrl" | "token">;

interface Row {
	_id: mongoose.Types.ObjectId;
	address: string;
	alchemyId?: string | null;
	alchemyKey?: string | null;
	alias?: string | null;
	countryId?: string | null;
	flagId?: string | null;
	region?: string | null;
}

const env = (): Env => process.env;

/** The key that adopts and the account it adopts for; null when not set up. */
export function adoptAccount(
	from: Env
): { ownerUserId: string; panel: Panel } | null {
	const baseUrl = panelOrigin(from.ALCHEMY_API_URL);
	const token = from.ALCHEMY_ADOPT_API_KEY?.trim() ?? "";
	const ownerUserId = from.ALCHEMY_ADOPT_OWNER_ID?.trim() ?? "";
	const live = from.ALCHEMY_API_KEY?.trim();
	const others = [
		live,
		from.ALCHEMY_TEST_API_KEY?.trim(),
		from.ALCHEMY_SHOP_API_KEY?.trim(),
	];
	const writes = from.ALCHEMY_WRITES?.trim().toLowerCase() === "on";
	if (
		!(baseUrl && token && live && writes && isObjectIdString(ownerUserId)) ||
		others.includes(token)
	) {
		return null;
	}
	return { ownerUserId, panel: { baseUrl, token } };
}

/** What can be done about a server's connection now, for the staff page. */
export function connectionStep(
	server: Pick<Row, "_id" | "alchemyId" | "alchemyKey">,
	from: Env = env()
): "connect" | "disconnect" | null {
	if (!adoptAccount(from)) {
		return null;
	}
	const { kind } = resolveTarget(server, from);
	if (kind === null) {
		return "connect";
	}
	return kind === "alchemy" && server.alchemyKey !== "shop"
		? "disconnect"
		: null;
}

function needAccount() {
	const account = adoptAccount(env());
	if (!account) {
		throw new HttpError(
			409,
			HOST_CONNECT_OFF.code,
			"Connecting servers is not set up on the Titan server yet."
		);
	}
	return account;
}

async function readServer(id: string): Promise<{ name: string; server: Row }> {
	const server = await GameServerModel.findById(id)
		.select(`${STAFF_PLACE_FIELDS} alchemyId alchemyKey`)
		.lean<Row>();
	if (!server) {
		throw notFound("Server not found");
	}
	return { name: staffPlace(server).name, server };
}

const detach = (panel: Panel, alchemyId: string): Promise<unknown> =>
	panelCall(
		panel,
		"POST",
		`/admin/servers/${encodeURIComponent(alchemyId)}/detach`
	);

const connectedAlready = () =>
	new HttpError(
		409,
		HOST_CONNECTED_ALREADY.code,
		"This server's machine is connected already. Load the page again."
	);

async function adopt(
	{ ownerUserId, panel }: { ownerUserId: string; panel: Panel },
	server: Row,
	input: ConnectHostInput
): Promise<{ agentToken: string; serverId: string }> {
	const port = gamePortOf(server.address);
	const fileOwner = input.fileOwner.trim();
	let made: { agentToken?: unknown; serverId?: unknown };
	try {
		made = await panelCall(panel, "POST", "/admin/servers/adopt", {
			json: {
				...(fileOwner ? { fileOwner } : {}),
				gameId: "tf2",
				ipv4: input.ipv4.trim(),
				location: input.place,
				name: input.name.trim(),
				note: `Titan server ${String(server._id)}`,
				ownerUserId,
				ports: [
					{ port, protocol: "udp" },
					{ port, protocol: "tcp" },
				],
				region: input.place,
				unit: input.unit.trim(),
			},
		});
	} catch (error) {
		if (panelCode(error) === "address_in_use") {
			// Also after a connect whose answer got lost: its token is gone.
			// biome-ignore lint/style/useErrorCause: `cause` is the 5th constructor argument
			throw new DomainError(
				409,
				HOST_ADDRESS_TAKEN.code,
				"Alchemy already has a server with this address. If a connect failed before, detach that server at Alchemy and try again.",
				undefined,
				{ cause: error }
			);
		}
		throw error;
	}
	const { agentToken, serverId } = made;
	if (
		!(typeof agentToken === "string" && agentToken) ||
		typeof serverId !== "string" ||
		!isObjectIdString(serverId)
	) {
		throw new HttpError(
			502,
			HOST_UNREACHABLE.code,
			"Alchemy sent an answer without the server or its token"
		);
	}
	return { agentToken, serverId };
}

/** Put the id on our row; when it does not take it, Alchemy forgets it again. */
async function keep(
	panel: Panel,
	server: Row,
	alchemyId: string
): Promise<void> {
	let saved = false;
	try {
		const result = await GameServerModel.updateOne(
			{ _id: server._id, alchemyId: { $in: [null, ""] } },
			{ $set: { alchemyId, alchemyKey: "live" } }
		);
		saved = result.matchedCount === 1;
	} finally {
		if (!saved) {
			await detach(panel, alchemyId).catch((error: unknown) => {
				logEvent(
					"error",
					{ action: "server-hosts.connect-left-behind", alchemyId },
					error
				);
			});
		}
	}
	if (!saved) {
		throw connectedAlready();
	}
}

export async function connectHost(
	id: string,
	input: ConnectHostInput,
	log: LogHost
): Promise<HostConnected> {
	const problem = connectProblem(input);
	if (problem) {
		throw badRequest(problem);
	}
	const account = needAccount();
	const { name, server } = await readServer(id);
	if (connectionStep(server) !== "connect") {
		throw connectedAlready();
	}
	return runLogged(
		log,
		`connected ${name} to Alchemy (${input.unit.trim()})`,
		async () => {
			const { agentToken, serverId } = await adopt(account, server, input);
			await keep(account.panel, server, serverId);
			return {
				agentToken,
				alchemyId: serverId,
				controlPlaneUrl: account.panel.baseUrl,
			};
		}
	);
}

/** Whether Alchemy still has the server, asked with the key that manages it. */
async function isAtAlchemy(server: Row): Promise<boolean> {
	const { target } = resolveTarget(server, env());
	if (!target) {
		return true;
	}
	try {
		await hostCall(target, "GET", "");
		return true;
	} catch (error) {
		if (isDomainError(error) && error.status === 404) {
			return false;
		}
		throw error;
	}
}

export async function disconnectHost(id: string, log: LogHost): Promise<void> {
	const { panel } = needAccount();
	const { name, server } = await readServer(id);
	const alchemyId = server.alchemyId?.trim();
	if (!alchemyId || connectionStep(server) !== "disconnect") {
		throw new HttpError(
			409,
			HOST_NOT_FROM_HERE.code,
			"This server cannot be disconnected here."
		);
	}
	await runLogged(log, `disconnected ${name} from Alchemy`, async () => {
		try {
			await detach(panel, alchemyId);
		} catch (error) {
			// 404: not one this key adopted, or already gone at Alchemy. Only the
			// second may drop the link; the first is a server Alchemy itself hosts.
			if (!(isDomainError(error) && error.status === 404)) {
				throw error;
			}
			if (await isAtAlchemy(server)) {
				// biome-ignore lint/style/useErrorCause: `cause` is the 5th constructor argument
				throw new DomainError(
					409,
					HOST_NOT_FROM_HERE.code,
					"This server was not connected from here, so Alchemy keeps it. Detach it at Alchemy.",
					undefined,
					{ cause: error }
				);
			}
		}
		await GameServerModel.updateOne(
			{ _id: server._id, alchemyId },
			{ $unset: { alchemyId: 1 } }
		);
	});
}
