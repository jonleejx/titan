// Recordings of matches, the game server's side (titantf/titan#259,
// routes/game/domains/demos.ts). A server names a file, gets a link that
// stores it in the private container, and says when it is there. Nothing
// happens while the flag `serverDemos` is off or DEMOS_BLOB_URL is not set.
import { DEMO_MAX_BYTES } from "@hype/contracts/server-demos";
import { type ServerDemo, ServerDemoModel } from "@hype/db";
import type {
	DemoCreateBody,
	DemoCreateResponse,
	DemoDoneResponse,
	DemosConfigResponse,
} from "@hype/game-contract";

import { ENV } from "../../../env.server";
import {
	azureBlobStore,
	BLOB_UPLOAD_HEADERS,
	type BlobStore,
} from "../../../lib/azure-blob";
import { HttpError, notFound } from "../../../lib/errors";
import { isFlagEnabled } from "../../core/flags";
import type { GameServerCtx } from "../../game/core/types";

/** How long a server may take to start sending a file. */
const UPLOAD_MINUTES = 60;

type Caller = Pick<GameServerCtx, "_id" | "trust">;

let store: BlobStore | null | undefined;

/** The container of the recordings, or null when it is not set up. */
export function demoStore(): BlobStore | null {
	if (store === undefined) {
		store = azureBlobStore((ENV as { DEMOS_BLOB_URL?: string }).DEMOS_BLOB_URL);
	}
	return store;
}

/** Swap the container (tests). Returns the previous one. */
export function setDemoStore(
	next: BlobStore | null | undefined
): BlobStore | null | undefined {
	const previous = store;
	store = next;
	return previous;
}

/** The name of a recording in the container. */
export const demoKey = (demo: Pick<ServerDemo, "file" | "serverId">): string =>
	`${demo.serverId}/${demo.file}`;

/** The container when this server may send recordings now. */
async function openStore(server: Caller): Promise<BlobStore | null> {
	const open = server.trust === "official" ? demoStore() : null;
	return open && (await isFlagEnabled("serverDemos")) ? open : null;
}

export async function demosConfig(
	server: Caller
): Promise<DemosConfigResponse> {
	return (await openStore(server))
		? { enabled: true, maxBytes: DEMO_MAX_BYTES }
		: { enabled: false };
}

/** The same file again is the same row, with a fresh link. */
export async function createDemo(
	server: Caller,
	body: DemoCreateBody
): Promise<DemoCreateResponse> {
	const open = await openStore(server);
	if (!open) {
		return { enabled: false };
	}
	if (body.sizeBytes > DEMO_MAX_BYTES) {
		throw new HttpError(
			413,
			"DEMO_TOO_LARGE",
			`A recording can have ${DEMO_MAX_BYTES} bytes at most`
		);
	}
	const demo = await ServerDemoModel.findOneAndUpdate(
		{ file: body.file, serverId: server._id },
		{
			$setOnInsert: {
				endedAt: new Date(body.endedAt * 1000),
				map: body.map.toLowerCase(),
				sizeBytes: body.sizeBytes,
				startedAt: new Date(body.startedAt * 1000),
			},
		},
		{ returnDocument: "after", upsert: true }
	).lean();
	const id = String(demo._id);
	return demo.uploadedAt
		? { enabled: true, id, uploaded: true }
		: {
				enabled: true,
				headers: BLOB_UPLOAD_HEADERS,
				id,
				uploadUrl: open.uploadUrl(demoKey(demo), UPLOAD_MINUTES),
			};
}

/** Staff see the recording from now on, if it really is in the container. */
export async function finishDemo(
	server: Caller,
	id: string
): Promise<DemoDoneResponse> {
	const open = await openStore(server);
	if (!open) {
		return { enabled: false };
	}
	const demo = await ServerDemoModel.findOne({
		_id: id,
		serverId: server._id,
	}).lean();
	if (!demo) {
		throw notFound("No such recording");
	}
	if (!demo.uploadedAt) {
		const size = await open.size(demoKey(demo));
		if (size === null) {
			throw new HttpError(409, "DEMO_NOT_UPLOADED", "The file is not there");
		}
		await ServerDemoModel.updateOne(
			{ _id: demo._id },
			{ sizeBytes: size || demo.sizeBytes, uploadedAt: new Date() }
		);
	}
	return { ok: true };
}
