// The recordings as staff see them (/admin/servers/demos, titantf/titan#259):
// the list, and a link to one file that works for a few minutes. Staff whose
// grant is for some servers see only those.
import type { CursorPage } from "@hype/contracts/pagination";
import {
	DEMO_DOWNLOAD_MINUTES,
	type ServerDemoRow,
} from "@hype/contracts/server-demos";
import { GameServerModel, type mongoose, ServerDemoModel } from "@hype/db";
import { cursorFilter, cursorPage } from "@hype/db/lib/pagination";

import { HttpError, notFound } from "../../../lib/errors";
import { logStaffAction, type StaffActor } from "../../admin/logs";
import {
	assertServersWithinScope,
	staffServerIds,
} from "../../admin/server-scope";
import { createdBounds } from "../../staff-content/shared";
import { serverLabel } from "../live";
import { demoKey, demoStore } from "./demos";

export interface DemoQuery {
	cursor?: string;
	/** First and last day it started, `YYYY-MM-DD` in `timezone`. */
	from?: string;
	limit: number;
	server?: string;
	timezone?: string;
	to?: string;
}

/** The servers of a page by id; one that was removed is not in it. */
async function serversById(ids: mongoose.Types.ObjectId[]) {
	const nodes = await GameServerModel.find({ _id: { $in: ids } })
		.select({ address: 1, alias: 1, legacyId: 1 })
		.lean();
	return new Map(
		nodes.map((n) => {
			const id = String(n._id);
			const name = n.alias || n.address;
			return [id, { id, label: serverLabel(n), name }] as const;
		})
	);
}

/** The recordings that are in the container, newest first. */
export async function listDemos(
	actor: StaffActor,
	{ cursor, from, limit, server, timezone, to }: DemoQuery
): Promise<CursorPage<ServerDemoRow>> {
	if (server) {
		await assertServersWithinScope(actor, [server]);
	}
	const within = server ? [server] : await staffServerIds(actor);
	const filter: Record<string, unknown> = {
		uploadedAt: { $ne: null },
		...(within ? { serverId: { $in: within } } : {}),
		...(from || to ? { startedAt: createdBounds(from, to, timezone) } : {}),
		...cursorFilter(cursor, "startedAt", -1),
	};
	const docs = await ServerDemoModel.find(filter)
		.sort({ startedAt: -1, _id: -1 })
		.limit(limit + 1)
		.lean();
	const page = cursorPage(docs, limit, (d) => ({ id: d._id, v: d.startedAt }));
	const servers = await serversById(page.items.map((d) => d.serverId));
	return {
		...page,
		items: page.items.map((d) => ({
			endedAt: d.endedAt.toISOString(),
			file: d.file,
			id: String(d._id),
			map: d.map,
			server: servers.get(String(d.serverId)) ?? null,
			sizeBytes: d.sizeBytes,
			startedAt: d.startedAt.toISOString(),
		})),
	};
}

/** A link to one recording; who asked for it goes in the staff log. */
export async function demoDownload(
	actor: StaffActor,
	id: string
): Promise<{ url: string }> {
	const demo = await ServerDemoModel.findOne({
		_id: id,
		uploadedAt: { $ne: null },
	}).lean();
	if (!demo) {
		throw notFound("This recording is no longer here.");
	}
	await assertServersWithinScope(actor, [String(demo.serverId)]);
	const store = demoStore();
	if (!store) {
		throw new HttpError(
			503,
			"DEMOS_NOT_SET_UP",
			"The storage of the recordings is not set up."
		);
	}
	const key = demoKey(demo);
	// The container deletes old files by itself too.
	if ((await store.size(key)) === null) {
		throw notFound("This recording is no longer here.");
	}
	const from = (await serversById([demo.serverId])).get(String(demo.serverId));
	const where = from ? `server #${from.label}` : "a removed server";
	await logStaffAction(
		actor,
		`downloaded the match recording ${demo.file} of ${where}`
	);
	return { url: store.downloadUrl(key, demo.file, DEMO_DOWNLOAD_MINUTES) };
}
