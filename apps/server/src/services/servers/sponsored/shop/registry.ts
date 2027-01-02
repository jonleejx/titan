// A bought server on Titan (titantf/titan#672): its registry row and its
// sponsor row follow the purchase. Everything here can run again at any time:
// it looks at what is there and does only what is missing.
//
// Both rows stay when a server is over. They are switched off, and the token
// of the server stops working.
import {
	GameServerModel,
	type mongoose,
	ServerPurchaseModel,
	type ServerPurchaseRow,
	SponsoredServerModel,
	UserModel,
} from "@hype/db";
import { isDuplicateKeyError } from "@hype/db/lib/errors";
import { log } from "evlog";

import { syncRoleTitlesSoon } from "../../../titles/role-sync-soon";
import { forgetServerTokens } from "../../tokens";
import { retireAfterChange } from "../plugin-retire";
import type { ShopServer } from "./alchemy";
import { graceEnd, isLive, setupStart } from "./payment";

type ObjectId = mongoose.Types.ObjectId;

/** Another server has its address in the registry; staff have to look. */
export const ADDRESS_TAKEN =
	"The address of this server is still in use by another server on Titan. Staff can see this.";

const ADDRESS_RE = /^[\w.-]+:\d{1,5}$/;
/** `.invalid` never resolves, so nothing asks a stranger's server. */
const parkedAddress = (serverId: ObjectId) =>
	`moved-${String(serverId)}.invalid:27015`;

interface RegistryRow {
	_id: ObjectId;
	address: string;
}

/* --------------------------------- address -------------------------------- */

/**
 * Take the address off an older bought server that no longer has it: Alchemy
 * gives the same address to another machine later. Any other registry server
 * keeps its address, whatever Alchemy says.
 */
async function freeAddress(
	address: string,
	alchemyId: string
): Promise<boolean> {
	const holder = await GameServerModel.findOne({
		address,
		alchemyId: { $ne: alchemyId },
		alchemyKey: "shop",
	})
		.select("address")
		.lean<RegistryRow>();
	if (!holder) {
		return false;
	}
	await GameServerModel.updateOne(
		{ _id: holder._id, address },
		{ $set: { address: parkedAddress(holder._id) } }
	);
	forgetServerTokens(holder._id);
	return true;
}

/** Runs `write` again after the address was freed; null while it is taken. */
async function withAddress<T>(
	server: ShopServer,
	address: string,
	write: () => Promise<T>
): Promise<T | null> {
	try {
		return await write();
	} catch (error) {
		if (!isDuplicateKeyError(error)) {
			throw error;
		}
	}
	// A sleeping server may still name an address that is not its own any more.
	const freed =
		server.status === "active" && (await freeAddress(address, server.id));
	if (!freed) {
		return null;
	}
	try {
		return await write();
	} catch (error) {
		if (!isDuplicateKeyError(error)) {
			throw error;
		}
		return null;
	}
}

/* ------------------------------ registry row ------------------------------ */

const registryRow = (alchemyId: string) =>
	GameServerModel.findOne({ alchemyId }).select("address").lean<RegistryRow>();

async function addServer(
	server: ShopServer,
	address: string
): Promise<RegistryRow | null> {
	const made = await withAddress(server, address, async () => {
		const { _id } = await GameServerModel.create({
			address,
			alchemyId: server.id,
			alchemyKey: "shop",
			enabled: true,
			trust: "community",
		});
		return { _id, address };
	});
	// Not made: another run may have added this same server just now.
	return made ?? (await registryRow(server.id));
}

/** False while another server has the new address. */
async function moveServer(
	row: RegistryRow,
	server: ShopServer,
	address: string
): Promise<boolean> {
	const moved = await withAddress(server, address, () =>
		GameServerModel.updateOne({ _id: row._id }, { $set: { address } })
	);
	forgetServerTokens(row._id);
	return moved !== null;
}

/** The registry row at the address the server has now, if it has one. */
async function placeServer(
	server: ShopServer
): Promise<{ id: ObjectId | null; taken: boolean }> {
	const given = server.connectAddress?.trim() ?? "";
	const address = ADDRESS_RE.test(given) ? given : null;
	const row = await registryRow(server.id);
	if (!address) {
		// No address while it is made, asleep or stopped: the last one stays.
		return { id: row?._id ?? null, taken: false };
	}
	if (!row) {
		const added = await addServer(server, address);
		return { id: added?._id ?? null, taken: !added };
	}
	const placed =
		row.address === address || (await moveServer(row, server, address));
	return { id: row._id, taken: !placed };
}

/** Write on the purchase which registry server it is, and a taken address. */
async function notePlace(
	row: ServerPurchaseRow,
	id: ObjectId | null,
	taken: boolean
): Promise<void> {
	if (taken) {
		log.warn({
			action: "servers.shop.address",
			message: "another registry server has the address of a bought server",
			purchase: String(row._id),
		});
		await ServerPurchaseModel.updateOne(
			{ _id: row._id, setup: { $ne: "failed" } },
			{ $set: { setupMessage: ADDRESS_TAKEN } }
		);
	} else if (row.setupMessage === ADDRESS_TAKEN) {
		await ServerPurchaseModel.updateOne(
			{ _id: row._id, setupMessage: ADDRESS_TAKEN },
			{ $set: { setupMessage: "" } }
		);
	}
	if (!id || String(row.gameServerId) === String(id)) {
		return;
	}
	// A new registry row has no token yet, so a server that had one before
	// (staff deleted it) is set up again.
	await ServerPurchaseModel.updateOne(
		{ _id: row._id, gameServerId: row.gameServerId },
		{
			$set: {
				gameServerId: id,
				...(row.gameServerId ? setupStart(new Date()) : {}),
			},
		}
	);
}

/* ------------------------------- sponsor row ------------------------------ */

/**
 * Staff may give a server to somebody else once its purchase is over
 * (../admin). From then on it is not ours to switch on or off.
 */
const isGivenAway = (gameServerId: ObjectId) =>
	SponsoredServerModel.exists({
		active: true,
		gameServerId,
		source: { $ne: "bought" },
	});

async function sponsorOn(
	row: ServerPurchaseRow,
	gameServerId: ObjectId,
	now: Date
): Promise<void> {
	if (await isGivenAway(gameServerId)) {
		// The payment came after that. Staff have to sort it out with both.
		log.warn({
			action: "servers.shop.givenAway",
			message: "a bought server was paid for after staff gave it away",
			purchase: String(row._id),
		});
		return;
	}
	const isOn = await SponsoredServerModel.exists({
		active: true,
		gameServerId,
		source: "bought",
		userId: row.userId,
	});
	if (!isOn) {
		// Co-admins that another owner picked do not run this owner's server.
		await SponsoredServerModel.updateOne(
			{ gameServerId, userId: { $ne: row.userId } },
			{ $set: { coAdminSteamIds: [], note: "", startedAt: now } }
		);
		// Only when it starts: staff may hide a running server from the browser.
		await GameServerModel.updateOne(
			{ _id: gameServerId },
			{ $set: { enabled: true } }
		);
		forgetServerTokens(gameServerId);
	}
	const write = () =>
		SponsoredServerModel.updateOne(
			{ gameServerId },
			{
				$set: {
					active: true,
					endedAt: null,
					orderId: null,
					paidUntil: graceEnd(row),
					plan: "Monthly",
					removedById: null,
					source: "bought",
					steamId: row.steamId,
					userId: row.userId,
				},
				$setOnInsert: { startedAt: now },
			},
			{ runValidators: true, upsert: true }
		);
	try {
		await write();
	} catch (error) {
		// Two runs inserted it at once: the second writes onto that row.
		if (!isDuplicateKeyError(error)) {
			throw error;
		}
		await write();
	}
	if (!isOn) {
		syncRoleTitlesSoon(row.userId);
	}
}

async function serverOff(
	row: ServerPurchaseRow,
	gameServerId: ObjectId,
	now: Date
): Promise<void> {
	if (await isGivenAway(gameServerId)) {
		return;
	}
	// An overdue server keeps its token: it is refused while the row is off,
	// and works again when the player pays late.
	await GameServerModel.updateOne(
		{ _id: gameServerId },
		{
			$set: { enabled: false },
			...(row.payment === "ended"
				? {
						$unset: {
							apiKeyHash: 1,
							previousApiKeyHash: 1,
							previousKeyExpiresAt: 1,
						},
					}
				: {}),
		}
	);
	forgetServerTokens(gameServerId);
	const off = await SponsoredServerModel.updateOne(
		{ active: true, gameServerId, source: "bought" },
		{ $set: { active: false, endedAt: now } }
	);
	if (off.modifiedCount > 0) {
		await retireAfterChange(String(gameServerId));
		syncRoleTitlesSoon(row.userId);
	}
}

/**
 * Bring the registry and the sponsor row in line with a purchase as it was
 * just stored. `server` is null when Alchemy did not find it.
 */
export async function keepServer(
	row: ServerPurchaseRow,
	server: ShopServer | null,
	now: Date
): Promise<void> {
	// A player who stopped the renewal may delete the account before the paid
	// time is over; the purchase stays, as every payment does.
	const isOn =
		isLive(row, now) && (await UserModel.exists({ _id: row.userId })) !== null;
	if (!isOn) {
		if (row.gameServerId) {
			await serverOff(row, row.gameServerId, now);
		}
		return;
	}
	if (!server) {
		return;
	}
	const { id, taken } = await placeServer(server);
	if (id) {
		await sponsorOn(row, id, now);
	}
	// Last: the setup waits for the id, so everything it needs is there.
	await notePlace(row, id, taken);
}
