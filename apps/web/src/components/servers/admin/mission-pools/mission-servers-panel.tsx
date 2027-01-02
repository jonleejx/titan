"use client";

import { byText } from "@hype/contracts/list-options";
import type { MissionTargetRow } from "@hype/contracts/staff-mission-pools";
import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";

import {
	ListTools,
	NoListMatch,
	useListTools,
} from "@/components/admin/kit/list-tools";
import type {
	ListFilter,
	ListSort,
} from "@/components/admin/kit/list-tools-rows";
import { Panel, PanelTitle } from "@/components/admin/kit/surface";

import { missionServerHref } from "./mission-queries";
import {
	layersText,
	type MissionServer,
	missionServers,
} from "./mission-server";

const FILTERS: readonly ListFilter<MissionServer>[] = [
	{
		label: "Own pool",
		match: ({ layers }) => layers.some((row) => row.target.scope === "server"),
		value: "own",
	},
	{
		label: "Template pool",
		match: ({ layers }) =>
			layers.some((row) => row.target.scope === "template"),
		value: "template",
	},
	{
		label: "No pool",
		match: ({ layers }) => layers.length === 0,
		value: "none",
	},
];

const SORTS: readonly ListSort<MissionServer>[] = [
	{ label: "Registry order", value: "registry" },
	{ compare: byText((row) => row.name), label: "Name", value: "name" },
];

const serverText = ({ layers, name }: MissionServer) =>
	`${name} ${layersText(layers)}`;

/** Every game server with its pools; each opens what the server plays. */
export function MissionServersPanel({
	targets,
}: {
	targets: readonly MissionTargetRow[];
}) {
	const servers = missionServers(targets);
	const { shown, tools } = useListTools({
		filters: FILTERS,
		prefix: "server-",
		rows: servers,
		sorts: SORTS,
		textOf: serverText,
	});
	return (
		<Panel aria-label="Servers">
			<PanelTitle
				hint="Open a server to see every mission it plays, its warnings and its last report."
				title="Servers"
			/>
			{servers.length > 0 ? (
				<>
					<div className="mt-3">
						<ListTools
							label="Search servers"
							placeholder="Server, template or pool"
							tools={tools}
						/>
					</div>
					{shown.length === 0 ? (
						<NoListMatch noun="servers" tools={tools} />
					) : null}
					<ul className="-mx-2 mt-2">
						{shown.map(({ id, layers, name }) => (
							<li key={id}>
								<Link
									className="flex items-center gap-3 rounded-lg px-2 py-2.5 outline-none hover:bg-tint focus-visible:ring-2 focus-visible:ring-ring"
									href={missionServerHref(id)}
								>
									<span className="min-w-0 flex-1">
										<span className="wrap-anywhere block font-medium text-sm">
											{name}
										</span>
										<span className="wrap-anywhere block text-muted-foreground text-xs">
											{layersText(layers)}
										</span>
									</span>
									<ChevronRightIcon
										aria-hidden
										className="size-4 shrink-0 text-muted-foreground"
									/>
								</Link>
							</li>
						))}
					</ul>
				</>
			) : (
				<p className="mt-3 text-muted-foreground text-sm">
					No game servers are registered.
				</p>
			)}
		</Panel>
	);
}
