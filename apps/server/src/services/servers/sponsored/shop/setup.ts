// The `sponsored-purchase-setup` job (titantf/titan#672): makes a paid server
// a Titan server. Each step is kept in the purchase and may be done twice, so
// it outlives a deploy:
//   machine -> installing   Alchemy made the machine and TF2 answers
//   installing -> starting  the plugins, its own token and its template are on
//   starting -> ready       the game reported to Titan after the install
// `ready` is never touched again: people play there. The payment is not ours:
// ./reconcile.ts reads it, and a purchase that is not "paid" is left alone.
import type { PurchaseSetupState } from "@hype/contracts/sponsored-server-shop";
import {
	type mongoose,
	ServerPurchaseModel,
	type ServerPurchaseRow,
} from "@hype/db";

import type { JobContext } from "../../../../jobs/types";
import { errorMessage, isDomainError } from "../../../../lib/errors";
import { hostCall } from "../../hosts/client";
import { type HostTarget, shopPanel, shopTarget } from "../../hosts/targets";
import { playersOn } from "../../hosts/titan-pack";
import { loadLive } from "../../live-state/store";
import { templateOfServer } from "../../templates/lookup";
import {
	moveToSponsorTemplate,
	TEMPLATE_NOT_OFFERED,
} from "../../templates/sponsor";
import { readShopServer, type ShopServer } from "./alchemy";
import { installShopPack } from "./pack";
import { SERVER_NOT_FOUND } from "./payment";
import { ADDRESS_TAKEN } from "./registry";

/**
 * Purchases one run looks at, the longest waiting first. Most only wait, which
 * is one quick read each, so a slow one holds nobody up.
 */
const BATCH = 50;
/** As for the test servers (../../test-servers/setup.ts). */
const MAX_ATTEMPTS = 5;
const GIVE_UP_MS = 60 * 60_000;
const MESSAGE_MAX = 400;

const OPEN: PurchaseSetupState[] = ["machine", "installing", "starting"];

const TEXT = {
	again: "Something did not work. We try it again in a minute.",
	asleep: "The machine fell asleep. It is being woken up.",
	download: "TF2 is being downloaded. This takes 10 to 20 minutes.",
	machine: "The machine is getting ready. This takes a few minutes.",
	occupied:
		"Somebody is playing on it. The setup goes on when everybody has left.",
	plugins: "The Titan plugins are being put on your server.",
	starting: "The game starts again with the Titan plugins.",
} as const;

/** What did not work, for a setup that stopped at this step. */
const STOPPED: Partial<Record<PurchaseSetupState, string>> = {
	installing: "The Titan plugins could not be put on your server.",
	machine: "The machine or the download of TF2 did not get ready.",
	starting: "The game did not report to Titan after it started again.",
};
/** Messages of the other job that say more than ours. */
const SAYS_MORE = new Set([ADDRESS_TAKEN, SERVER_NOT_FOUND]);

type Notes = Pick<JobContext, "log" | "signal">;

/** What a step leaves in the row; `goOn` starts the next step at once. */
interface Next {
	goOn?: boolean;
	message: string;
	state: PurchaseSetupState;
}

interface Turn {
	ctx: Notes;
	row: ServerPurchaseRow;
	/** Its row in the registry. */
	serverId: mongoose.Types.ObjectId;
	target: HostTarget;
}

/* ----------------------------------- row ---------------------------------- */

/** Asked for again, paid no longer or done by another run: this one stops. */
class Superseded extends Error {}

/** The purchase, while this run may still work on it. */
const mine = (row: ServerPurchaseRow) => ({
	_id: row._id,
	payment: "paid" as const,
	// Of two runs that install at once, the last one wins. Never a ready one.
	setup: {
		$in: row.setup === "installing" ? OPEN.slice(1) : [row.setup],
	},
	setupRequestedAt: row.setupRequestedAt,
});

async function assertMine(row: ServerPurchaseRow): Promise<void> {
	if (!(await ServerPurchaseModel.exists(mine(row)))) {
		throw new Superseded();
	}
}

/** Not `checkedAt`: that is the ticket of ./reconcile.ts. */
async function save(
	row: ServerPurchaseRow,
	set: Partial<
		Pick<ServerPurchaseRow, "setup" | "setupAttempts" | "setupMessage">
	>
): Promise<ServerPurchaseRow> {
	const next = await ServerPurchaseModel.findOneAndUpdate(
		mine(row),
		{ $set: set },
		{ returnDocument: "after" }
	).lean<ServerPurchaseRow>();
	if (!next) {
		throw new Superseded();
	}
	return next;
}

const keep = (
	row: ServerPurchaseRow,
	{ message, state }: Next
): Promise<ServerPurchaseRow> =>
	save(row, {
		setup: state,
		// Staff look for it; ./registry.ts takes it away again.
		...(row.setupMessage === ADDRESS_TAKEN
			? {}
			: { setupMessage: message.slice(0, MESSAGE_MAX) }),
	});

const stop = (
	row: ServerPurchaseRow,
	setupAttempts = row.setupAttempts
): Promise<ServerPurchaseRow> =>
	save(row, {
		setup: "failed",
		setupAttempts,
		...(SAYS_MORE.has(row.setupMessage)
			? {}
			: {
					setupMessage: `${STOPPED[row.setup] ?? "The setup stopped."} Staff can see this.`,
				}),
	});

/* ---------------------------------- steps --------------------------------- */

/** The template the buyer picked, unless it is on one already. */
async function giveTemplate({ ctx, row, serverId }: Turn): Promise<void> {
	if (await templateOfServer(serverId)) {
		return;
	}
	const purchase = String(row._id);
	try {
		await moveToSponsorTemplate(
			String(serverId),
			String(row.templateId),
			({ to }) => {
				ctx.log("a bought server got its template", { purchase, template: to });
				return Promise.resolve();
			}
		);
	} catch (error) {
		if (!(isDomainError(error) && error.code === TEMPLATE_NOT_OFFERED.code)) {
			throw error;
		}
		// Staff took it off the list since. The owner picks another in the panel.
		ctx.log("the template of a bought server is not offered any more", {
			purchase,
		});
	}
}

const STEPS: Partial<
	Record<PurchaseSetupState, (turn: Turn) => Promise<Next>>
> = {
	async installing(turn) {
		const { ctx, row, serverId, target } = turn;
		// Says "installing" again each time: a run that saw the restart of an
		// older install must not call it ready while this one goes on.
		const beforeChange = async () => {
			await save(row, { setup: "installing" });
		};
		// A server that ran before may be set up again; the restart ends a game.
		if ((await playersOn(target, ctx.signal)) ?? 0) {
			return { message: TEXT.occupied, state: "installing" };
		}
		await beforeChange();
		await giveTemplate(turn);
		const done = await installShopPack({
			beforeChange,
			name: row.name,
			serverId,
			signal: ctx.signal,
			target,
		});
		return done
			? { message: TEXT.starting, state: "starting" }
			: { message: TEXT.again, state: "installing" };
	},
	async machine({ ctx, target }) {
		return (await playersOn(target, ctx.signal)) === null
			? { message: TEXT.download, state: "machine" }
			: { goOn: true, message: TEXT.plugins, state: "installing" };
	},
	async starting({ serverId }) {
		// The install forgot the last heartbeat, so any there is now came after it.
		const live = (await loadLive([serverId])).get(String(serverId));
		return live?.plugin.snapshotAt
			? { message: "", state: "ready" }
			: { message: TEXT.starting, state: "starting" };
	},
};

/** The server at Alchemy; null when it is gone, which ./reconcile.ts handles. */
async function readMachine(
	row: ServerPurchaseRow
): Promise<(ShopServer & { agentConnected?: boolean }) | null> {
	const server = row.alchemyId ? await readShopServer(row.alchemyId) : null;
	if (server?.externalRef && server.externalRef !== String(row._id)) {
		throw new Error("server purchase: Alchemy's server is of another purchase");
	}
	return server;
}

/** Why nothing can be done on it now, in words; null when it is on. */
async function notOn(
	row: ServerPurchaseRow,
	server: ShopServer & { agentConnected?: boolean },
	target: HostTarget,
	signal: AbortSignal
): Promise<string | null> {
	if (server.status === "hibernated") {
		await assertMine(row);
		// Nobody joined it yet, so nothing else wakes it up.
		await hostCall(target, "POST", "/wake", { signal });
		return TEXT.asleep;
	}
	return server.status === "active" && server.agentConnected !== false
		? null
		: TEXT.machine;
}

/** The steps that can be done now, one after the other. */
async function workOff(
	first: ServerPurchaseRow,
	ctx: Notes
): Promise<ServerPurchaseRow> {
	let row = first;
	// Every step at most once in a run.
	for (const _ of OPEN) {
		// biome-ignore lint/performance/noAwaitInLoops: the steps build on each other
		const server = await readMachine(row);
		const target = server ? shopTarget(process.env, server.id) : null;
		const step = STEPS[row.setup];
		if (!(server && target && step)) {
			return row;
		}
		const problem = await notOn(row, server, target, ctx.signal);
		const { gameServerId: serverId } = row;
		// Its row in the registry comes with its address (./registry.ts).
		if (problem || !serverId) {
			const message = problem ?? TEXT.machine;
			return keep(row, { message, state: row.setup });
		}
		const next = await step({ ctx, row, serverId, target });
		row = await keep(row, next);
		if (!next.goOn) {
			break;
		}
	}
	return row;
}

/* ----------------------------------- job ---------------------------------- */

type RowResult = "gaveUp" | "later" | "ready";

const resultOf = ({ setup }: ServerPurchaseRow): RowResult => {
	if (setup === "failed") {
		return "gaveUp";
	}
	return setup === "ready" ? "ready" : "later";
};

async function afterError(
	first: ServerPurchaseRow,
	error: unknown,
	ctx: Notes
): Promise<RowResult> {
	// The step in the row may be a later one than `first` has.
	const row = await ServerPurchaseModel.findOne({
		_id: first._id,
		payment: "paid",
		setup: { $in: OPEN },
		setupRequestedAt: first.setupRequestedAt,
	}).lean<ServerPurchaseRow>();
	if (!row) {
		return "later";
	}
	const attempts = row.setupAttempts + 1;
	// The reason is for staff; the buyer reads plain words.
	ctx.log("a step of a bought server's setup did not work", {
		attempts,
		error: errorMessage(error).slice(0, MESSAGE_MAX),
		purchase: String(row._id),
		step: row.setup,
	});
	if (attempts >= MAX_ATTEMPTS) {
		return resultOf(await stop(row, attempts));
	}
	return resultOf(
		await save(row, {
			setupAttempts: attempts,
			...(SAYS_MORE.has(row.setupMessage) ? {} : { setupMessage: TEXT.again }),
		})
	);
}

/** Superseded, or a stopped run: not the server's fault, the next goes on. */
const isNoFault = (error: unknown, signal: AbortSignal): boolean =>
	error instanceof Superseded || signal.aborted;

async function runRow(row: ServerPurchaseRow, ctx: Notes): Promise<RowResult> {
	try {
		const askedAt = row.setupRequestedAt?.getTime() ?? 0;
		return resultOf(
			Date.now() - askedAt > GIVE_UP_MS
				? await stop(row)
				: await workOff(row, ctx)
		);
	} catch (error) {
		if (isNoFault(error, ctx.signal)) {
			return "later";
		}
		try {
			return await afterError(row, error, ctx);
		} catch (second) {
			if (isNoFault(second, ctx.signal)) {
				return "later";
			}
			throw second;
		}
	}
}

/** One run of the job; asks only the database when there is nothing to do. */
export async function runPurchaseSetups(
	ctx: Notes
): Promise<Record<RowResult, number>> {
	const count: Record<RowResult, number> = { gaveUp: 0, later: 0, ready: 0 };
	const rows = await ServerPurchaseModel.find({
		payment: "paid",
		setup: { $in: OPEN },
	})
		.sort({ setupRequestedAt: 1 })
		.limit(BATCH)
		.lean<ServerPurchaseRow[]>();
	// Without the key of the bought servers nothing can be done, and no setup
	// may fail because of that.
	if (rows.length === 0 || !shopPanel(process.env)) {
		return count;
	}
	for (const row of rows) {
		if (ctx.signal.aborted) {
			break;
		}
		// biome-ignore lint/performance/noAwaitInLoops: one install at a time is enough for this server
		const result = await runRow(row, ctx);
		count[result] += 1;
		if (result === "gaveUp") {
			ctx.log("the setup of a bought server stopped", {
				purchase: String(row._id),
			});
		}
	}
	return count;
}
