// Taking back what a feed posted about something that was removed since
// (#6871): a deleted thread or reply must not stay readable on Discord. The
// removal marks the row in its own transaction; the minute job deletes the
// message and keeps trying while Discord is busy or refuses.
import {
	type DiscordFeed,
	DiscordFeedPostModel,
	type mongoose,
} from "@hype/db";

import { logEvent } from "../../lib/request-log";
import { botHeaders, DISCORD_API, type FetchLike } from "./bot";
import { fallbackOf, type PostDeps, targetOf } from "./post";
import type { FeedTarget } from "./webhooks";

const MINUTE_MS = 60_000;
const TIMEOUT_MS = 10_000;
/** Longer than one delete takes: a run cut off by a restart is done again. */
const TAKEN_MS = 5 * MINUTE_MS;
const MAX_WAIT_MS = 6 * 60 * MINUTE_MS;
/** Messages one run deletes. */
const BATCH = 25;

/**
 * Marks the posts under `keys` to be taken back. One that still waits for
 * Discord is never sent; one that is on its way to Discord right now is marked
 * to be deleted as soon as Discord has answered (`writeSent` in post.ts).
 */
export async function withdrawPosts(
	feed: DiscordFeed,
	keys: readonly string[],
	session: mongoose.ClientSession
): Promise<void> {
	const updatedAt = new Date();
	const posts = { feed, key: { $in: [...keys] } };
	await DiscordFeedPostModel.updateMany(
		{ ...posts, state: { $in: ["queued", "sending"] } },
		{
			$set: { state: "withdrawn", updatedAt },
			$unset: { body: 1, nextAttemptAt: 1 },
		},
		{ session }
	);
	await DiscordFeedPostModel.updateMany(
		{ ...posts, messageId: { $exists: true }, state: "sent" },
		{
			$set: {
				attempts: 0,
				nextAttemptAt: updatedAt,
				state: "withdrawing",
				updatedAt,
			},
		},
		{ session }
	);
}

/** The request that deletes `messageId`, as whoever posts at `target`. */
function deleteRequest(
	target: FeedTarget,
	messageId: string
): { init: RequestInit; url: string } {
	const init = { method: "DELETE", signal: AbortSignal.timeout(TIMEOUT_MS) };
	return target.kind === "bot"
		? {
				init: { ...init, headers: botHeaders(target.token) },
				url: `${DISCORD_API}/channels/${target.channelId}/messages/${messageId}`,
			}
		: { init, url: `${target.url}/messages/${messageId}` };
}

interface Deleted {
	/** The message is not there any more. */
	gone: boolean;
	status: number | null;
	/** Set when Discord asked to slow down. */
	waitMs?: number;
}

/**
 * Deletes the message where the feed posts. The row does not say whether the
 * bot or the webhook sent it, so a 404 at the first asks the second.
 */
async function deleteMessage(
	places: readonly FeedTarget[],
	messageId: string,
	fetchImpl: FetchLike
): Promise<Deleted> {
	let refused: number | null = null;
	for (const place of places) {
		const { init, url } = deleteRequest(place, messageId);
		// biome-ignore lint/performance/noAwaitInLoops: the second only when the first does not have it
		const res = await fetchImpl(url, init).catch(() => null);
		if (res?.ok) {
			return { gone: true, status: res.status };
		}
		if (res?.status === 429) {
			const seconds = Number(res.headers.get("retry-after"));
			const waitMs = seconds > 0 ? Math.ceil(seconds * 1000) : MINUTE_MS;
			return { gone: false, status: 429, waitMs };
		}
		if (res?.status !== 404) {
			refused = res?.status ?? 0;
		}
	}
	return { gone: places.length > 0 && refused === null, status: refused };
}

interface MarkedRow {
	_id: mongoose.Types.ObjectId;
	attempts: number;
	feed: DiscordFeed;
	messageId: string;
}

/** Where the message can be: the feed's target, and the bot's fallback. */
function placesOf(feed: DiscordFeed, deps: PostDeps): FeedTarget[] {
	const target = targetOf(feed, deps);
	if (!target) {
		return [];
	}
	const url = target.kind === "bot" ? fallbackOf(feed, deps) : null;
	return url ? [target, { kind: "webhook", url }] : [target];
}

/** Writes down what became of a marked row; one that failed waits. */
async function settle(
	row: MarkedRow,
	{ gone, status, waitMs }: Deleted,
	now: Date
): Promise<void> {
	if (gone) {
		await DiscordFeedPostModel.updateOne(
			{ _id: row._id },
			{
				$set: { state: "withdrawn", updatedAt: now },
				$unset: { nextAttemptAt: 1 },
			}
		);
		return;
	}
	const backoffMs = Math.min(2 ** row.attempts * MINUTE_MS, MAX_WAIT_MS);
	const nextAttemptAt = new Date(now.getTime() + (waitMs ?? backoffMs));
	await DiscordFeedPostModel.updateOne(
		{ _id: row._id },
		{ $set: { nextAttemptAt } }
	);
	logEvent("warn", {
		action: "discord-feed.not-taken-back",
		feed: { name: row.feed, status },
	});
}

/** The job: deletes the messages that are marked. Returns how many are gone. */
export async function takeBackPosts(
	deps: PostDeps & { signal?: AbortSignal } = {}
): Promise<number> {
	const { fetchImpl = fetch, now = new Date() } = deps;
	const takenUntil = new Date(now.getTime() + TAKEN_MS);
	let taken = 0;
	for (let i = 0; i < BATCH && !deps.signal?.aborted; i += 1) {
		// biome-ignore lint/performance/noAwaitInLoops: one after another, at Discord's pace
		const row = await DiscordFeedPostModel.findOneAndUpdate(
			{ nextAttemptAt: { $lte: now }, state: "withdrawing" },
			{ $inc: { attempts: 1 }, $set: { nextAttemptAt: takenUntil } },
			{ returnDocument: "after", sort: { nextAttemptAt: 1 } }
		).lean<MarkedRow>();
		if (!row) {
			break;
		}
		const places = placesOf(row.feed, deps);
		const result = await deleteMessage(places, row.messageId, fetchImpl);
		await settle(row, result, now);
		taken += result.gone ? 1 : 0;
		if (result.waitMs) {
			break;
		}
	}
	return taken;
}
