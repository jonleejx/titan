// The Steam bot's two calls for group invites (#164), through the real app.
import { afterAll, expect, setDefaultTimeout, test } from "bun:test";
import { randomBytes } from "node:crypto";

import { bootBotApi, sha256 } from "../services/discord-bot/test-helpers";
import { canonicalRequest, signCanonical } from "../services/tradebot/signing";
import { SERVER_TEST_DB_URL } from "../testing/db";

setDefaultTimeout(60_000);

const TOKEN = "steam-group-token-for-tests-0123456789abcdef";
const HMAC = "steam-group-hmac-for-tests-0123456789abcdef";
process.env.DATABASE_URL = SERVER_TEST_DB_URL;
process.env.JOBS_ENABLED = "false";
process.env.TRADEBOT_ENABLED = "true";
process.env.TRADEBOT_BOT_STEAMID = "76561198000000001";
process.env.TRADEBOT_TRADE_URL =
	"https://steamcommunity.com/tradeoffer/new/?partner=1&token=test";
process.env.TRADEBOT_API_TOKEN_SHA256 = sha256(TOKEN);
process.env.TRADEBOT_HMAC_SECRET = HMAC;

const { steamIds, userIds } = await bootBotApi();
const { mongoose, SteamGroupInviteModel } = await import("@hype/db");
const { createApp } = await import("../app");
const { setSteamGroupReader } = await import(
	"../services/commerce/steam-group"
);
const { setFlag } = await import("../services/core/flags");

const app = createApp();
afterAll(() => setSteamGroupReader(null));

async function bot(path: string, body: unknown = {}, token = TOKEN) {
	const raw = JSON.stringify(body);
	const full = `/api/tradebot/group-invites${path}`;
	const timestamp = String(Date.now());
	const nonce = randomBytes(16).toString("hex");
	const res = await app.request(full, {
		body: raw,
		headers: {
			authorization: `Bearer ${token}`,
			"content-type": "application/json",
			"x-bot-nonce": nonce,
			"x-bot-signature": signCanonical(
				HMAC,
				canonicalRequest({
					body: raw,
					method: "POST",
					nonce,
					path: full,
					timestamp,
				})
			),
			"x-bot-timestamp": timestamp,
		},
		method: "POST",
	});
	return { body: (await res.json()) as unknown, status: res.status };
}

test("the bot fetches an invite and reports it; nobody else can", async () => {
	setSteamGroupReader(() =>
		Promise.resolve({ response: { groups: [], success: true } })
	);
	const groupId = "103582791440291260";
	const hour = 3_600_000;
	const row = await SteamGroupInviteModel.create({
		dueAt: new Date(Date.now() - hour),
		joinedAt: new Date(Date.now() - 25 * hour),
		steamId: steamIds.Alpha,
		userId: userIds.Alpha,
	});
	const id = String(row._id);
	expect((await bot("/claim", {}, "x".repeat(40))).status).toBe(401);
	expect((await bot("/claim")).body).toEqual({ groupId, invites: [] });

	await setFlag("steamGroupInvites", true, new mongoose.Types.ObjectId());
	expect((await bot("/claim")).body).toEqual({
		groupId,
		invites: [{ id, steamId: steamIds.Alpha }],
	});
	expect((await bot(`/${id}`, { sent: "yes" })).status).toBe(400);
	expect((await bot(`/${id}`, { sent: false })).body).toEqual({
		recorded: true,
	});
	expect((await bot(`/${id}`, { sent: true })).body).toEqual({
		recorded: false,
	});
	expect((await bot("/claim")).body).toEqual({ groupId, invites: [] });
});
