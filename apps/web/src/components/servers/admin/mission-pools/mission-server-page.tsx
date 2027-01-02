"use client";

import type {
	MissionTargetRow,
	ServerMissionList,
	ServerMissionLoad,
} from "@hype/contracts/staff-mission-pools";
import { Button } from "@hype/ui/components/button";
import { useQuery } from "@tanstack/react-query";
import { ServerIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { StaffTime } from "@/components/admin/kit/staff-time";
import { StatusPill } from "@/components/admin/kit/status-pill";
import {
	EmptyState,
	Panel,
	PanelTitle,
	StaffPage,
} from "@/components/admin/kit/surface";
import { ApiError } from "@/lib/api-client";
import { countLabel } from "@/lib/format";

import { serverHref } from "../server-links";
import { LoadError, SkeletonRows } from "../staff-list-parts";
import { BackToMissionPools } from "./back-to-mission-pools";
import {
	missionPoolHref,
	missionTargetsQuery,
	serverMissionsQuery,
} from "./mission-queries";
import { layerPlace, missingText, serverLayers } from "./mission-server";
import { MissionWarnings } from "./mission-warnings";
import { ServerMissionsPanel } from "./server-missions-panel";

function Fact({ children, label }: { children: ReactNode; label: string }) {
	return (
		<div className="min-w-0">
			<dt className="text-muted-foreground">{label}</dt>
			<dd className="wrap-anywhere">{children}</dd>
		</div>
	);
}

const Note = ({ children }: { children: ReactNode }) => (
	<span className="block text-warning text-xs">{children}</span>
);

function Report({ load }: { load: ServerMissionLoad }) {
	const missing = missingText(load);
	return (
		<>
			<dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
				<Fact label="Last reported">
					<StaffTime date={load.at} />
				</Fact>
				<Fact label="Rafmod">
					<StatusPill tone={load.rafmod ? "good" : "bad"}>
						{load.rafmod ? "Loaded" : "Not loaded"}
					</StatusPill>
					{load.rafmod ? null : (
						<Note>Missions that need it do not play until it loads.</Note>
					)}
				</Fact>
				<Fact label="Mission list">
					{load.current ? "The newest one" : "An older one"}
					{load.current ? null : <Note>It changes with the next map.</Note>}
				</Fact>
				<Fact label="Map at that time">{load.map}</Fact>
				<Fact label="Missions it could play">
					{countLabel(load.playable, "mission")}, {load.offered} on that map
				</Fact>
				<Fact label="Installed but off">
					{countLabel(load.installedOff, "mission")}
				</Fact>
			</dl>
			{missing ? (
				<div className="rounded-lg bg-warning/10 px-3 py-2">
					<p className="font-medium">
						{countLabel(load.missingCount, "mission file")} missing
					</p>
					<p className="wrap-anywhere max-h-[26dvh] overflow-y-auto text-muted-foreground">
						{missing}
					</p>
				</div>
			) : (
				<p className="text-muted-foreground">No mission files are missing.</p>
			)}
		</>
	);
}

function PoolsPanel({ layers }: { layers: readonly MissionTargetRow[] }) {
	return (
		<Panel aria-label="Pools" className="space-y-3 text-sm">
			<PanelTitle
				hint="Where two of them name the same mission, the lower one wins."
				title="Pools that reach it"
			/>
			{layers.length > 0 ? (
				<ul className="space-y-2">
					{layers.map((row) =>
						row.poolId ? (
							<li className="wrap-anywhere" key={layerPlace(row)}>
								<Link
									className="font-medium underline-offset-4 hover:underline focus-visible:underline"
									href={missionPoolHref(row.poolId)}
								>
									{row.poolName}
								</Link>
								<span className="text-muted-foreground">
									, {layerPlace(row)}
								</span>
							</li>
						) : null
					)}
				</ul>
			) : (
				<p className="text-muted-foreground">
					None, so it plays every mission installed there.
				</p>
			)}
		</Panel>
	);
}

function WarningsPanel({
	load,
	warnings,
}: Pick<ServerMissionList, "load" | "warnings">) {
	return (
		<Panel aria-label="Warnings" className="space-y-3 text-sm">
			<PanelTitle
				title={
					warnings.length > 0
						? countLabel(warnings.length, "warning")
						: "No warnings"
				}
			/>
			{warnings.length > 0 ? <MissionWarnings warnings={warnings} /> : null}
			{load ? null : (
				<p className="text-muted-foreground">
					Missing files and rafmod are only known after its first report.
				</p>
			)}
			{load && warnings.length === 0 ? (
				<p className="text-muted-foreground">
					Nothing stands in the way of the missions that are on.
				</p>
			) : null}
		</Panel>
	);
}

function ServerMissions({
	layers,
	list,
}: {
	layers: readonly MissionTargetRow[];
	list: ServerMissionList;
}) {
	return (
		<>
			<Panel aria-label="Last report" className="space-y-4 text-sm">
				<PanelTitle
					hint="A server reports each time a Mann vs. Machine map starts."
					title="Last report"
				/>
				{list.load ? (
					<Report load={list.load} />
				) : (
					<p className="text-muted-foreground">
						This server has not reported yet.
					</p>
				)}
			</Panel>
			<div className="grid items-start gap-5 lg:grid-cols-2">
				<WarningsPanel load={list.load} warnings={list.warnings} />
				<PoolsPanel layers={layers} />
			</div>
			<ServerMissionsPanel layers={layers} list={list} />
		</>
	);
}

/** What one game server plays, and what it last said about it. */
export function MissionServerPage({ id }: { id: string }) {
	const list = useQuery(serverMissionsQuery(id));
	const targets = useQuery(missionTargetsQuery);
	const failed = [list, targets].find((q) => q.error && !q.data);
	const error = failed?.error;
	const gone = error instanceof ApiError && error.status === 404;
	const server = targets.data?.items.find(
		({ target }) => target.scope === "server" && target.serverId === id
	);
	let body = <SkeletonRows className="h-24 rounded-xl" count={4} />;
	if (list.data && targets.data) {
		body = (
			<ServerMissions
				layers={serverLayers(targets.data.items, id)}
				list={list.data}
			/>
		);
	} else if (gone) {
		body = (
			<EmptyState
				hint="It may have been deleted."
				icon={ServerIcon}
				title="This server is not on the list"
			/>
		);
	} else if (failed) {
		body = (
			<LoadError
				error={error}
				onRetry={() => failed.refetch()}
				title="Could not load the missions of this server"
			/>
		);
	}
	return (
		<StaffPage
			actions={
				<>
					<BackToMissionPools />
					{server ? (
						<Button
							nativeButton={false}
							render={<Link href={serverHref(id)} />}
							variant="outline"
						>
							<ServerIcon data-icon="inline-start" />
							Server page
						</Button>
					) : null}
				</>
			}
			description="The Mann vs. Machine missions of this server."
			title={server?.name ?? "Game server"}
		>
			{body}
		</StaffPage>
	);
}
