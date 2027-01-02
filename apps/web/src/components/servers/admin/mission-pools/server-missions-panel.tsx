"use client";

import type {
	MissionTargetRow,
	ServerMissionList,
} from "@hype/contracts/staff-mission-pools";
import { useMemo } from "react";

import {
	ListTools,
	NoListMatch,
	useListTools,
} from "@/components/admin/kit/list-tools";
import { StatusPill } from "@/components/admin/kit/status-pill";
import { Panel, PanelTitle } from "@/components/admin/kit/surface";
import { countLabel } from "@/lib/format";

import { groupByMap } from "./mission-draft";
import { MissionMapFold, MissionMapList } from "./mission-map-list";
import {
	FINAL_FILTERS,
	FINAL_STATES,
	type FinalRow,
	finalGroups,
	finalRows,
	finalText,
	mapLine,
	mapsText,
} from "./mission-server";
import { MissionText } from "./mission-text";
import { weightLabel } from "./mission-words";

function FinalMissionRow({ row }: { row: FinalRow }) {
	const { entry, origin, state } = row;
	const { label, tone } = FINAL_STATES[state];
	return (
		<li className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-3 py-1.5 hover:bg-tint">
			<div className="min-w-0 flex-1 basis-48 py-1 text-sm">
				<MissionText
					file={entry.name}
					mission={{ ...entry, maker: null }}
					more={origin}
				/>
			</div>
			<span className="text-muted-foreground text-sm tabular-nums">
				<span className="sr-only">How often: </span>
				{weightLabel(entry.weight)}
			</span>
			<StatusPill tone={tone}>{label}</StatusPill>
		</li>
	);
}

/** The final list of one server, by map: what plays, and which pool says so. */
export function ServerMissionsPanel({
	layers,
	list,
}: {
	layers: readonly MissionTargetRow[];
	list: ServerMissionList;
}) {
	const rows = useMemo(() => finalRows(list, layers), [layers, list]);
	const totals = useMemo(
		() =>
			new Map(
				groupByMap(rows).map((group) => [group.map.toLowerCase(), group.rows])
			),
		[rows]
	);
	const { shown, tools } = useListTools({
		filters: FINAL_FILTERS,
		rows,
		sorts: [],
		textOf: finalText,
	});
	const plays = rows.filter((row) => row.state === "plays").length;
	return (
		<Panel aria-label="Missions" className="space-y-3">
			<PanelTitle
				hint={`${mapsText(list.maps)} The number is how often the random pick takes a mission.`}
				title={`${plays.toLocaleString("en-US")} of ${countLabel(rows.length, "mission")} play`}
			/>
			<ListTools
				label="Search missions"
				placeholder="Map, mission, pool or difficulty"
				tools={tools}
			/>
			<MissionMapList
				groups={finalGroups(shown)}
				renderMap={(group, fold) => {
					const key = group.map.toLowerCase();
					return (
						<MissionMapFold
							{...fold}
							{...mapLine(
								totals.get(key) ?? group.rows,
								group.rows.length,
								list.nothingOn.includes(key)
							)}
							map={group.map}
						>
							<ul
								aria-label={`Missions of ${group.map}`}
								className="pb-2 md:pl-6"
							>
								{group.rows.map((row) => (
									<FinalMissionRow key={row.entry.name} row={row} />
								))}
							</ul>
						</MissionMapFold>
					);
				}}
			/>
			{rows.length > 0 && shown.length === 0 ? (
				<NoListMatch noun="missions" tools={tools} />
			) : null}
			{rows.length === 0 ? (
				<p className="py-8 text-center text-muted-foreground text-sm">
					There are no missions yet.
				</p>
			) : null}
		</Panel>
	);
}
