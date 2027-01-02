"use client";

import { hasRole } from "@hype/auth/role-rank";
import { GALLERY_MAP_PANEL } from "@hype/contracts/gallery-submissions";
import { Button } from "@hype/ui/components/button";
import { useQuery } from "@tanstack/react-query";
import { ImageUpIcon } from "lucide-react";
import { type ReactNode, Suspense } from "react";

import {
	mySubmissionsQuery,
	type ScreenshotMap,
	submissionsStatusQuery,
} from "@/components/gallery/submit/submissions";
import {
	type OpenPanels,
	SubmitPanels,
} from "@/components/gallery/submit/submit-panels";
import {
	firstLoadError,
	QueryError,
	SkeletonList,
} from "@/components/site/query-state";
import { useMe } from "@/hooks/use-me";
import { roleOf } from "@/lib/staff-role";

import { MapScreenshotGrid } from "./map-screenshot-grid";
import { mapPicturesQuery, waitingFor } from "./map-screenshots-data";
import { Panel } from "./panel";

/** No picture yet: an invitation to send the first one. */
function Invitation({
	onAdd,
	signedIn,
	title,
}: {
	onAdd: () => void;
	signedIn: boolean;
	title: string;
}) {
	return (
		<div className="flex flex-col items-center gap-3 rounded-lg bg-muted/60 px-4 py-8 text-center">
			<p className="text-muted-foreground text-sm">
				{signedIn
					? `Nobody has sent in a screenshot of ${title} yet. Yours can be the first.`
					: `Nobody has sent in a screenshot of ${title} yet. Sign in to send the first one.`}
			</p>
			<Button onClick={onAdd} size="sm" type="button">
				<ImageUpIcon aria-hidden />
				{signedIn ? "Add the first one" : "Sign in and add one"}
			</Button>
		</div>
	);
}

function Screenshots({
	canSubmit,
	map,
	openMine,
	openSubmit,
}: OpenPanels & { map: ScreenshotMap }) {
	const { data: me } = useMe();
	const status = useQuery(submissionsStatusQuery);
	const pictures = useQuery(mapPicturesQuery(map.name));
	const mine = useQuery({ ...mySubmissionsQuery, enabled: !!me });
	const images = pictures.data?.images ?? [];
	const waiting = me ? waitingFor(map.name, mine.data?.items ?? []) : [];
	const empty = images.length === 0 && waiting.length === 0;
	const loading = pictures.isPending || status.isPending;
	const error = firstLoadError(pictures);
	// Nothing to see and nothing to send (closed, no storage): no panel. A
	// failed load is not "nothing to see".
	if (empty && !(canSubmit || loading || error)) {
		return null;
	}
	const failed = error ? (
		<QueryError
			className="bg-muted/60"
			error={error}
			onRetry={() => {
				pictures.refetch();
				// Without it the panel would go: nobody could send one.
				if (!status.data) {
					status.refetch();
				}
			}}
			title="Couldn't load the screenshots"
		/>
	) : null;
	let body: ReactNode;
	if (!empty) {
		// The player's own waiting ones are there without the others.
		body = (
			<div className="space-y-4">
				{failed}
				<MapScreenshotGrid
					images={images}
					map={map.name}
					onWaiting={openMine}
					staff={!!me && hasRole(roleOf(me), "mod")}
					total={pictures.data?.total ?? 0}
					waiting={waiting}
				/>
			</div>
		);
	} else if (loading) {
		body = <SkeletonList className="h-36" count={1} />;
	} else if (failed) {
		body = failed;
	} else {
		body = <Invitation onAdd={openSubmit} signedIn={!!me} title={map.title} />;
	}
	return (
		<Panel
			aside={
				canSubmit && !empty ? (
					<Button
						onClick={openSubmit}
						size="sm"
						type="button"
						variant="secondary"
					>
						<ImageUpIcon aria-hidden />
						Add a screenshot
					</Button>
				) : null
			}
			id={GALLERY_MAP_PANEL}
			title="Screenshots"
		>
			{body}
		</Panel>
	);
}

function WithPanels({ map }: { map: ScreenshotMap }) {
	const { data: status } = useQuery(submissionsStatusQuery);
	return (
		<SubmitPanels limits={status?.open ? status.limits : null} map={map}>
			{(panels) => <Screenshots {...panels} map={map} />}
		</SubmitPanels>
	);
}

/**
 * The players' screenshots of the map (#426): the ones staff accepted, the
 * player's own that wait for an answer, and the form to send one (the same
 * as on the We Are Titan wall, with the map filled in).
 */
export function MapScreenshots({ map }: { map: ScreenshotMap }) {
	return (
		<Suspense fallback={null}>
			<WithPanels map={map} />
		</Suspense>
	);
}
