"use client";

import { Checkbox } from "@hype/ui/components/checkbox";
import { useRef } from "react";

import { useRowDrag } from "@/hooks/use-row-drag";
import { countLabel } from "@/lib/format";

import type { MapGroup } from "./mission-draft";
import { type MapFoldState, MissionMapFold } from "./mission-map-list";
import { MissionRowItem, type RowActions } from "./mission-row";

/** The missions of an open map, in their order. */
function MapMissions({
	actions,
	canEdit,
	group,
	onMove,
	picked,
	whole,
}: {
	actions: RowActions;
	canEdit: boolean;
	group: MapGroup;
	onMove: (key: string, to: number) => void;
	picked: ReadonlySet<string>;
	whole: boolean;
}) {
	const list = useRef<HTMLUListElement>(null);
	const ids = group.rows.map((row) => row.key);
	const { drag, start } = useRowDrag(list, ids, onMove);
	return (
		<ul
			aria-label={`Missions of ${group.map}`}
			className="relative pb-2 md:pl-6"
			ref={list}
		>
			{group.rows.map((row, index) => (
				<MissionRowItem
					actions={actions}
					canDrag={canEdit && whole && ids.length > 1}
					canEdit={canEdit}
					drag={drag?.id === row.key ? drag : null}
					key={row.key}
					onGrab={start(row.key)}
					onStep={(by) => {
						const to = index + by;
						if (to >= 0 && to < ids.length) {
							onMove(row.key, to);
						}
					}}
					picked={picked.has(row.key)}
					row={row}
				/>
			))}
			{drag && drag.line !== null ? (
				<li
					aria-hidden="true"
					className="pointer-events-none absolute inset-x-2 z-20 h-0.5 -translate-y-1/2 rounded-full bg-brand"
					style={{ top: drag.line }}
				/>
			) : null}
		</ul>
	);
}

/** One map of a pool: pick all its missions, or open it to see them. */
export function MissionMapGroup({
	actions,
	canEdit,
	fold,
	group,
	on,
	onMove,
	picked,
	total,
}: {
	actions: RowActions;
	canEdit: boolean;
	fold: MapFoldState;
	/** The missions that pass the search and the filter. */
	group: MapGroup;
	/** Missions of the map that are on, shown or not. */
	on: number;
	onMove: (key: string, to: number) => void;
	picked: ReadonlySet<string>;
	/** All missions of the map in this pool. */
	total: number;
}) {
	const { map, rows } = group;
	const whole = rows.length === total;
	return (
		<MissionMapFold
			{...fold}
			lead={
				canEdit ? (
					<Checkbox
						aria-label={`Pick every mission of ${map}`}
						checked={rows.every((row) => picked.has(row.key))}
						onCheckedChange={(next) =>
							actions.onPick(
								rows.map((row) => row.key),
								next
							)
						}
					/>
				) : null
			}
			line={`${on} of ${countLabel(total, "mission")} on${
				whole ? "" : `, ${rows.length} shown`
			}`}
			map={map}
			warn={on === 0}
		>
			<MapMissions
				actions={actions}
				canEdit={canEdit}
				group={group}
				onMove={onMove}
				picked={picked}
				whole={whole}
			/>
		</MissionMapFold>
	);
}
