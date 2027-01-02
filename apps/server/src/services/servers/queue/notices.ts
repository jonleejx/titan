// Tells players of the server queue (#510) that a server has a place for them.
// The open page shows it by itself: this is for who plays on another server of
// ours, and for everybody else who waits without looking at the page.
import { PartyModel } from "@hype/db";

import { logEvent } from "../../../lib/request-log";
import { tellReady } from "../party/ready-notice";
import type { PartyRow } from "../party/rules";
import { loadPlaying } from "../party/store";
import { tellPlace } from "../place-notice";
import type { QueueRow, QueueServer } from "./rules";

type Servers = ReadonlyMap<string, QueueServer>;
type Rows = readonly (QueueRow & {
	title: string;
	userId: PartyRow["leaderId"];
})[];

interface Made {
	matchId: string;
	serverId: string;
	steamIds: readonly string[];
}

/** The leaders' accounts of the parties these players go with, by party. */
async function leadersOf(
	rows: Rows
): Promise<ReadonlyMap<string, PartyRow["leaderId"]>> {
	const ids = new Set(rows.flatMap((row) => row.partyId ?? []));
	if (ids.size === 0) {
		return new Map();
	}
	const parties = await PartyModel.find({ _id: { $in: [...ids] } })
		.select("leaderId")
		.lean<Pick<PartyRow, "_id" | "leaderId">[]>();
	return new Map(parties.map(({ _id, leaderId }) => [String(_id), leaderId]));
}

/**
 * The website, the bell and push, for everybody who waited. Not for who plays
 * on a server of ours, and not for `pressedBy`: they get the answer to their
 * own press.
 */
async function tellWaiting(
	servers: Servers,
	rows: Rows,
	made: readonly Made[],
	pressedBy: string | null,
	until: Date,
	now: Date
): Promise<void> {
	const goesTo = new Map(
		made.flatMap((match) =>
			match.steamIds.map((steamId) => [steamId, match] as const)
		)
	);
	const going = rows.filter(
		({ steamId }) => goesTo.has(steamId) && steamId !== pressedBy
	);
	if (going.length === 0) {
		return;
	}
	const [leaders, playing] = await Promise.all([
		leadersOf(going),
		loadPlaying(now),
	]);
	await Promise.all(
		going.map(async ({ partyId, partyLeader, steamId, title, userId }) => {
			const match = goesTo.get(steamId);
			const server = servers.get(match?.serverId ?? "");
			if (match && server && !playing.has(steamId)) {
				await tellPlace(
					{
						matchId: match.matchId,
						partyLeaderId:
							partyLeader === steamId ? undefined : leaders.get(partyId ?? ""),
						recipientId: userId,
						server,
						title,
						until,
					},
					now
				);
			}
		})
	);
}

/** Everybody of `made` hears of their place, wherever they are. */
export async function tellMatched(
	servers: Servers,
	rows: Rows,
	made: readonly Made[],
	pressedBy: string | null,
	until: Date,
	now: Date
): Promise<void> {
	const titles = new Map(rows.map(({ steamId, title }) => [steamId, title]));
	await Promise.all(
		made.map(async ({ serverId, steamIds }) => {
			const server = servers.get(serverId);
			if (server) {
				const going = steamIds.map((steamId) => ({
					steamId,
					title: titles.get(steamId) ?? "",
				}));
				await tellReady(server, going, until, now);
			}
		})
	);
	// Not told is no reason to stop: the place is theirs anyway.
	await tellWaiting(servers, rows, made, pressedBy, until, now).catch(
		(error: unknown) =>
			logEvent("warn", { action: "servers.queue.notice_failed" }, error)
	);
}
