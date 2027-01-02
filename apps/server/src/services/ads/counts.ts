// How often a sponsor's line was shown and opened (titantf/titan#953): one
// counter a UTC day, line and place in ad_days, raised as it happens. Nothing
// about the player is stored.
//
// The game chat's line counts when the API hands it to a game server, which
// prints it at once. A website page's line counts when the page says so.
import {
	type AdCountedSource,
	type AdCountKind,
	SITE_SPONSOR_SOURCES,
	type SponsorCount,
} from "@hype/contracts/ad-earnings";
import { AdDayModel, SponsorLineModel } from "@hype/db";
import { log } from "evlog";

import { type SponsorViewer, seesSponsorLines } from "../chat/sponsor-lines";
import { dayOf } from "../commerce/fx-rates";
import { retryOnDuplicate } from "../workshop/social-tx";

/** An open page may still show a line that ended this long ago. */
const LATE_MS = 10 * 60_000;

interface AdCount {
	kind: AdCountKind;
	lineId: string;
	/** "web", "launcher" or a game server's id. */
	place: string;
	source: AdCountedSource;
}

/** Add one. Two first counts of a day may both insert: the loser adds again. */
export async function countAd(
	{ kind, ...key }: AdCount,
	now = new Date()
): Promise<void> {
	await retryOnDuplicate(() =>
		AdDayModel.updateOne(
			{ ...key, day: dayOf(now) },
			{ $inc: { [kind]: 1 } },
			{ upsert: true }
		)
	);
}

/** The game chat's line went to a server. A failed count never keeps it back. */
export async function countGameSponsorLine(
	lineId: string,
	serverId: string,
	now = new Date()
): Promise<void> {
	try {
		await countAd(
			{ kind: "shown", lineId, place: serverId, source: "line" },
			now
		);
	} catch (error) {
		log.error({
			action: "ads.count",
			error: error instanceof Error ? error.message : String(error),
			message: "A sponsor line shown in game was not counted",
		});
	}
}

/**
 * A page showed this line, or the viewer opened it. Only an approved line of
 * that place counts, and only for a viewer who gets one: false when it
 * did not count.
 */
export async function countSiteSponsorLine(
	viewer: SponsorViewer,
	{ id, kind, place, surface }: SponsorCount,
	now = new Date()
): Promise<boolean> {
	if (!seesSponsorLines(viewer, now)) {
		return false;
	}
	const line = await SponsorLineModel.exists({
		_id: id,
		endsAt: { $gt: new Date(now.getTime() - LATE_MS) },
		startsAt: { $lte: now },
		status: "approved",
		surfaces: surface,
	});
	if (!line) {
		return false;
	}
	await countAd(
		{ kind, lineId: id, place, source: SITE_SPONSOR_SOURCES[surface] },
		now
	);
	return true;
}
