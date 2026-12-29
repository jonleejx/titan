"use client";

import { Skeleton } from "@hype/ui/components/skeleton";
import { useQuery } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { Fragment, useRef } from "react";

import { useReached } from "@/components/worn-look/use-reached";
import { api } from "@/lib/api-client";
import { optionalPart } from "@/lib/optional-part";

import { readSide } from "./profile-side";
import type { LateSection, SidePlayer } from "./profile-side-cards";

/** The cards' place until the answers and their code are here. */
function SectionsPlace() {
	return (
		<div aria-busy="true" className="space-y-3">
			<span className="sr-only">Loading more of this profile</span>
			<Skeleton className="h-32 rounded-xl" />
			<Skeleton className="h-32 rounded-xl" />
			<Skeleton className="h-32 rounded-xl" />
		</div>
	);
}

/** Without the code of the other cards: what came with the page. */
function ReadySections({ sections }: { sections: LateSection[] }) {
	return sections.map(({ card, id }) => <Fragment key={id}>{card}</Fragment>);
}

const LateSectionList = dynamic(
	() =>
		optionalPart(
			import("./late-section-list").then((m) => m.LateSectionList),
			ReadySections
		),
	{ loading: SectionsPlace }
);

/**
 * The lower part of a profile's left column on a signed-out first visit
 * (#4196): read once it is near the screen, then shown all at once.
 */
export function LateSections({
	player,
	sections,
}: {
	player: SidePlayer;
	sections: LateSection[];
}) {
	const { steamId } = player;
	const box = useRef<HTMLDivElement>(null);
	const near = useReached(box);
	const { data } = useQuery({
		enabled: near,
		queryFn: () => readSide(steamId, api.get),
		queryKey: ["social", "profile-side", steamId],
		staleTime: Number.POSITIVE_INFINITY,
	});
	return (
		<div className="space-y-3" ref={box}>
			{data ? (
				<LateSectionList player={player} sections={sections} side={data} />
			) : (
				<SectionsPlace />
			)}
		</div>
	);
}
