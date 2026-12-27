import type { MissionStars } from "@hype/contracts/mission-stars";
import type {
	MissionTimesBoard,
	MissionTimesList,
} from "@hype/contracts/mission-times";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { mapPictureUrl } from "@/components/servers/modes";
import { MissionBoard } from "@/components/stats/mission-board";
import { missionTitle, missionWithMap } from "@/components/stats/mission-name";
import {
	missionChoices,
	missionTimesHref,
} from "@/components/stats/mission-times";
import { apiGetPublic, apiGetPublicOrNull } from "@/lib/api";
import { loadMapCovers } from "@/lib/map-covers";
import { optionalRead } from "@/lib/optional-read";
import { orNotFound } from "@/lib/page-read";
import type { PageSearchParams } from "@/lib/search-query";
import { pageMetadata } from "@/lib/seo";

const BOARD = "/api/stats/leaderboards/missions/board";

interface Props {
	params: Promise<{ mission: string }>;
	searchParams: Promise<PageSearchParams>;
}

/** The mission in the address with the chosen filters the read knows. */
async function queryOf(props: Props) {
	let mission: string;
	try {
		mission = decodeURIComponent((await props.params).mission);
	} catch {
		notFound();
	}
	return { ...missionChoices(await props.searchParams), mission };
}

/** The records of the mission in the address, at the chosen filters. */
async function loadBoard(props: Props): Promise<MissionTimesBoard> {
	const { season, ...query } = await queryOf(props);
	if (season) {
		const board = await apiGetPublicOrNull<MissionTimesBoard>(BOARD, {
			...query,
			season,
		});
		if (board) {
			return board;
		}
	}
	// Without a season there never was: the mission is still there.
	return await orNotFound(apiGetPublic<MissionTimesBoard>(BOARD, query));
}

/** The star times differ by difficulty; every team size is on the page. */
async function loadStars(props: Props): Promise<MissionStars | null> {
	const { extended, mission, x1000 } = await queryOf(props);
	return await apiGetPublicOrNull<MissionStars>(
		"/api/stats/leaderboards/missions/stars",
		{ extended, mission, x1000 }
	);
}

export async function generateMetadata(props: Props): Promise<Metadata> {
	const { mission } = await loadBoard(props);
	return pageMetadata({
		description: `The fastest teams on ${missionWithMap(mission)} on Titan, and the best time of each wave.`,
		// opengraph-image.tsx next to this page draws the mission's card.
		image: null,
		path: missionTimesHref(mission.id),
		title: missionTitle(mission, "records"),
	});
}

export default async function MissionRecordsPage(props: Props) {
	const [board, stars, list, covers] = await Promise.all([
		loadBoard(props),
		// The records stand without the star times and the other missions (#3478).
		optionalRead(loadStars(props)),
		optionalRead(
			apiGetPublic<MissionTimesList>("/api/stats/leaderboards/missions")
		),
		loadMapCovers(),
	]);
	return (
		<MissionBoard
			board={board}
			cover={covers ? mapPictureUrl(covers, board.mission.map) : undefined}
			stars={stars}
			timed={list?.items ?? []}
		/>
	);
}
