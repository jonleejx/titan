// server-admin: tell staff about bans issued in their name (§9.3 item 7), so a
// forged actor (stolen server token) is noticed: a website notification inside
// the event transaction, and an optional Discord webhook after commit.
//
// Env (optional, read at call time; never committed):
//   GAME_ADMIN_DISCORD_WEBHOOK — Discord webhook URL of the staff/admin channel.
import { setTimeout as sleep } from "node:timers/promises";

import { type mongoose, NotificationModel } from "@hype/db";
import { ENV } from "../../../env.server";
import { trackPost } from "../../../lib/discord-work";
import { sendJsonWebhook, type WebhookAnswer } from "../../../lib/webhook";

const WEBHOOK_RE =
	/^https:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/;

export function adminWebhookUrl(): string | null {
	const value = ENV.GAME_ADMIN_DISCORD_WEBHOOK?.trim();
	return value && WEBHOOK_RE.test(value) ? value : null;
}

export interface ActorNotice {
	actorId: mongoose.Types.ObjectId;
	message: string;
	payload: Record<string, unknown>;
	session: mongoose.ClientSession;
	title: string;
	type: string;
}

/** Website notification to the actor (joins the event transaction). */
export async function notifyActor(input: ActorNotice): Promise<void> {
	await NotificationModel.create(
		[
			{
				category: "team",
				message: input.message,
				payload: input.payload,
				recipientId: input.actorId,
				title: input.title,
				type: input.type,
			},
		],
		{ session: input.session }
	);
}

/** Waits before the next tries while Discord takes no posts. */
const AGAIN_AFTER_MS = [2000, 8000] as const;
/** The longest wait Discord may ask for; a post is dropped past it. */
const LONGEST_WAIT_MS = 60_000;

/**
 * Discord said that it did not take the post: too many at once, or an outage.
 * Without an answer, or with a 504, it may be in the channel already, so that
 * one is never sent again: staff read an alert once.
 */
const notTaken = ({ status }: WebhookAnswer): boolean =>
	status === 429 || (status !== null && status >= 500 && status !== 504);

/** The next tries of a post Discord did not take. True once it did. */
export async function sendAgain(
	first: WebhookAnswer,
	send: () => Promise<WebhookAnswer>,
	wait: (ms: number) => Promise<unknown> = sleep
): Promise<boolean> {
	let answer = first;
	for (const pause of AGAIN_AFTER_MS) {
		const ms = Math.max(pause, answer.retryAfterMs ?? 0);
		if (!notTaken(answer) || ms > LONGEST_WAIT_MS) {
			break;
		}
		// biome-ignore lint/performance/noAwaitInLoops: one try after the other
		await wait(ms);
		answer = await send();
	}
	return answer.ok;
}

/**
 * Post a plain staff-channel message. Best effort: never throws. Answers after
 * the first try, so a game event does not wait for Discord; the next tries go
 * on in the background.
 */
export async function postAdminDiscord(
	title: string,
	description: string,
	fetchImpl: typeof fetch = fetch
): Promise<boolean> {
	const url = adminWebhookUrl();
	if (!url) {
		return false;
	}
	const send = () =>
		sendJsonWebhook(
			"game.admin.discord",
			url,
			{
				allowed_mentions: { parse: [] },
				embeds: [{ color: 0xe5_48_4d, description, title }],
			},
			{ fetchImpl }
		);
	const first = await send();
	if (notTaken(first)) {
		trackPost(sendAgain(first, send)).catch(() => undefined);
	}
	return first.ok;
}
