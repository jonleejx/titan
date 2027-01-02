"use client";

import {
	type MissionPool,
	type MissionPoolPlacesBody,
	type MissionTargetRow,
	missionTargetKey,
} from "@hype/contracts/staff-mission-pools";
import { Checkbox } from "@hype/ui/components/checkbox";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";

import { Panel, PanelTitle } from "@/components/admin/kit/surface";
import { targetGroups } from "@/components/admin/mission-submissions/submission-text";
import { ConfirmButton } from "@/components/core/confirm-button";
import { ApiError, api, errorMessage } from "@/lib/api-client";
import { countLabel } from "@/lib/format";
import { toast } from "@/lib/toast";

import { LeaveGuard } from "../leave-guard";
import { LoadError, SkeletonRows } from "../staff-list-parts";
import {
	changeLines,
	isTicked,
	liveTicks,
	type PlaceTicks,
	placeNote,
	placesChange,
	reachText,
} from "./mission-places";
import {
	MISSION_POOLS_API,
	missionPoolQuery,
	missionTargetsQuery,
	refreshMissionPools,
	useKeepMissionPool,
} from "./mission-queries";

function PlaceRow({
	canEdit,
	note,
	onCheck,
	row,
	ticked,
}: {
	canEdit: boolean;
	note: string;
	onCheck: (on: boolean) => void;
	row: MissionTargetRow;
	ticked: boolean;
}) {
	const id = useId();
	const line =
		row.target.scope === "template"
			? `${countLabel(row.serverIds.length, "server")}. ${note}`
			: note;
	return (
		<li className="flex items-start gap-3 py-2">
			<Checkbox
				checked={ticked}
				className="mt-0.5"
				disabled={!canEdit}
				id={id}
				onCheckedChange={onCheck}
			/>
			<label className="min-w-0 flex-1 text-sm" htmlFor={id}>
				<span className="wrap-anywhere block">{row.name}</span>
				<span className="wrap-anywhere block text-muted-foreground text-xs">
					{line}
				</span>
			</label>
		</li>
	);
}

function PlacesForm({
	canEdit,
	pool,
	rows,
}: {
	canEdit: boolean;
	pool: MissionPool;
	rows: readonly MissionTargetRow[];
}) {
	const keep = useKeepMissionPool();
	const queryClient = useQueryClient();
	const [ticks, setTicks] = useState<PlaceTicks>({});
	const live = liveTicks(pool, rows, ticks);
	if (live !== ticks) {
		setTicks(live);
	}
	const change = placesChange(pool, rows, live);
	const save = useMutation({
		mutationFn: (body: MissionPoolPlacesBody) =>
			api.put<MissionPool>(`${MISSION_POOLS_API}/${pool.id}/targets`, body),
		onError: (error) => {
			// Load what the other staff member saved, so the next try starts from it.
			if (error instanceof ApiError && error.code === "MISSION_POOL_CHANGED") {
				queryClient.invalidateQueries({
					queryKey: missionPoolQuery(pool.id).queryKey,
				});
				refreshMissionPools(queryClient);
			}
			toast.error(errorMessage(error, "Could not save where it plays"));
		},
		onSuccess: async (saved) => {
			await keep(saved);
			setTicks({});
			toast.success("Places saved");
		},
	});
	const noServers = rows.every(({ target }) => target.scope !== "server");
	return (
		<>
			<div className="-mx-2 max-h-[50dvh] space-y-3 overflow-y-auto overscroll-contain px-2 md:max-h-[36rem]">
				{targetGroups(rows).map((group) => (
					<section aria-label={group.label} key={group.label}>
						<h3 className="text-muted-foreground text-xs">{group.label}</h3>
						<ul>
							{group.rows.map((row) => {
								const key = missionTargetKey(row.target);
								const ticked = isTicked(pool, row, live);
								return (
									<PlaceRow
										canEdit={canEdit && !save.isPending}
										key={key}
										note={placeNote(pool, row, ticked)}
										onCheck={(on) => setTicks((old) => ({ ...old, [key]: on }))}
										row={row}
										ticked={ticked}
									/>
								);
							})}
						</ul>
					</section>
				))}
				{noServers ? (
					<p className="text-muted-foreground text-sm">
						No game servers are registered.
					</p>
				) : null}
			</div>
			{canEdit ? (
				<ConfirmButton
					body={
						change ? (
							<ul className="max-h-[26dvh] space-y-1 overflow-y-auto text-sm">
								{changeLines(change).map((line) => (
									<li className="wrap-anywhere" key={line}>
										{line}
									</li>
								))}
							</ul>
						) : null
					}
					busy={save.isPending}
					confirmLabel="Save places"
					description={reachText(change?.servers ?? 0)}
					disabled={change === null}
					onConfirm={() => {
						if (change) {
							save.mutate(change.body);
						}
					}}
					size="default"
					title={`Change where ${pool.name} plays?`}
					variant="secondary"
				>
					Save places
				</ConfirmButton>
			) : null}
			<LeaveGuard
				description="Your choice of places is not saved and is lost."
				dirty={canEdit && change !== null}
			/>
		</>
	);
}

/** Where a pool plays. Saved on its own, apart from the missions. */
export function MissionPlacesPanel({
	canEdit,
	pool,
}: {
	canEdit: boolean;
	pool: MissionPool;
}) {
	const targets = useQuery(missionTargetsQuery);
	if (!targets.data) {
		return targets.error ? (
			<LoadError
				error={targets.error}
				onRetry={() => targets.refetch()}
				title="Could not load where it plays"
			/>
		) : (
			<SkeletonRows className="h-24 rounded-xl" count={2} />
		);
	}
	return (
		<Panel aria-label="Where it plays" className="space-y-3">
			<PanelTitle
				hint="Each place has one pool. On a server its own pool wins over the one of its template, and that one over the pool for all servers."
				title="Where it plays"
			/>
			<PlacesForm canEdit={canEdit} pool={pool} rows={targets.data.items} />
		</Panel>
	);
}
