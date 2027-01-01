"use client";

import {
	flaggedMaps,
	type MapPool,
	type MapPoolCatalog,
	type MapPoolList,
	type PoolServer,
	playedMaps,
} from "@hype/contracts/staff-map-pools";
import { Checkbox } from "@hype/ui/components/checkbox";
import { Spinner } from "@hype/ui/components/spinner";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useId, useState } from "react";

import { StatusPill } from "@/components/admin/kit/status-pill";
import { Panel, PanelTitle } from "@/components/admin/kit/surface";
import { ConfirmButton } from "@/components/core/confirm-button";
import { RelativeTime } from "@/components/site/relative-time";
import { ApiError, api, errorMessage } from "@/lib/api-client";
import { toast } from "@/lib/toast";
import { LeaveGuard } from "../leave-guard";
import { templateHref } from "../server-links";
import { ServerPlaceName } from "../server-place-name";
import { type ServerTicks, withTick } from "../server-ticks";
import { FlaggedMapList } from "./pool-map-flags";
import { POOLS_API, poolListQuery, useKeepPool } from "./pool-queries";
import {
	assignText,
	hasUnplayedPool,
	playedPoolId,
	poolFromTemplate,
	serverState,
} from "./pool-server-state";

/** The template sets its pool: a note and a link instead of a choice here. */
function TemplateNote({ server }: { server: PoolServer }) {
	if (!server.template) {
		return null;
	}
	return (
		<p className="text-muted-foreground text-xs">
			<Link
				className="text-foreground underline-offset-4 hover:underline"
				href={templateHref(server.template.id)}
			>
				From template {server.template.name}
			</Link>
			: change its pool there.
		</p>
	);
}

function ServerRow({
	server,
	pool,
	otherPool,
	checked,
	canEdit,
	onCheck,
}: {
	server: PoolServer;
	pool: MapPool;
	/** The name of the other pool it plays now. */
	otherPool: string | undefined;
	checked: boolean;
	canEdit: boolean;
	onCheck: (on: boolean) => void;
}) {
	const id = useId();
	const state = serverState(server, pool);
	const fromTemplate = poolFromTemplate(server);
	const unplayed = hasUnplayedPool(server, pool.id);
	const locked = fromTemplate && !unplayed;
	return (
		<li className="flex items-start gap-3 py-2.5">
			<Checkbox
				checked={locked ? playedPoolId(server) === pool.id : checked}
				className="mt-0.5"
				disabled={!canEdit || locked}
				id={id}
				onCheckedChange={onCheck}
			/>
			<div className="min-w-0 flex-1 space-y-1">
				<label className="block text-sm" htmlFor={id}>
					<ServerPlaceName
						note={server.enabled ? null : "switched off"}
						place={server}
					/>
				</label>
				{fromTemplate ? <TemplateNote server={server} /> : null}
				{unplayed ? (
					<p className="text-muted-foreground text-xs">
						{checked
							? "This pool is still set on the server itself, but not played. Untick it to take it off."
							: "This pool comes off the server when you save."}
					</p>
				) : null}
				{playedPoolId(server) === pool.id ? (
					<p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground text-xs">
						<StatusPill tone={state.tone}>{state.label}</StatusPill>
						{server.readAt ? (
							<span>
								Read <RelativeTime date={server.readAt} />
							</span>
						) : null}
					</p>
				) : null}
				{fromTemplate || playedPoolId(server) === pool.id ? null : (
					<p className="text-muted-foreground text-xs">
						{otherPool ? `Plays ${otherPool}` : "Plays its own rotation file"}
					</p>
				)}
			</div>
		</li>
	);
}

/** Which servers play this pool. Saved on its own, apart from the maps. */
export function PoolServersPanel({
	canEdit,
	catalog,
	list,
	pool,
}: {
	canEdit: boolean;
	catalog: MapPoolCatalog;
	list: MapPoolList;
	pool: MapPool;
}) {
	const keep = useKeepPool();
	const queryClient = useQueryClient();
	/** What was ticked or cleared here and is not saved yet. */
	const [ticked, setTicked] = useState<ServerTicks>({});
	const names = new Map(list.items.map((item) => [item.id, item.name]));
	const { servers } = list;
	const mine = (server: PoolServer) => server.poolId === pool.id;
	/**
	 * A server whose template sets the pool keeps what staff gave it. Only a
	 * pool it does not play can be taken off it here.
	 */
	const canChange = (server: PoolServer) =>
		!poolFromTemplate(server) || hasUnplayedPool(server, pool.id);
	const isOn = (server: PoolServer) =>
		(canChange(server) ? ticked[server.id] : undefined) ?? mine(server);
	const turnedOn = servers.filter((s) => isOn(s) && !mine(s));
	const turnedOff = servers.filter((s) => !isOn(s) && mine(s));
	const unplayed = turnedOff.filter((s) => hasUnplayedPool(s, pool.id)).length;
	const changed = turnedOn.length + turnedOff.length > 0;
	/** Told before a server gets the pool, when these maps go live there. */
	const flagged =
		turnedOn.length > 0 ? flaggedMaps(catalog, playedMaps(pool)) : [];
	const assign = useMutation({
		mutationFn: () =>
			api.put<MapPool>(`${POOLS_API}/${pool.id}/servers`, {
				serverIds: servers.filter(isOn).map((server) => server.id),
				was: servers.filter(mine).map((server) => server.id),
			}),
		onError: (error) => {
			// Load what the other staff member saved, so the next try starts from it.
			if (error instanceof ApiError && error.code === "POOL_CHANGED") {
				queryClient.invalidateQueries({ queryKey: poolListQuery.queryKey });
			}
			toast.error(errorMessage(error, "Could not save the servers"));
		},
		onSuccess: async (saved) => {
			await keep(saved);
			setTicked({});
			toast.success("Servers saved");
		},
	});
	return (
		<Panel aria-label="Servers">
			<PanelTitle
				hint="A server without a pool keeps its own rotation file. A server on a template with a pool plays that pool."
				title="Servers"
			/>
			{servers.length > 0 ? (
				<ul className="mt-2">
					{servers.map((server) => (
						<ServerRow
							canEdit={canEdit && !assign.isPending}
							checked={isOn(server)}
							key={server.id}
							onCheck={(on) =>
								setTicked((old) => withTick(old, server.id, on, mine(server)))
							}
							otherPool={server.poolId ? names.get(server.poolId) : undefined}
							pool={pool}
							server={server}
						/>
					))}
				</ul>
			) : (
				<p className="mt-3 text-muted-foreground text-sm">
					No game servers are registered.
				</p>
			)}
			{canEdit && servers.length > 0 ? (
				<ConfirmButton
					body={
						flagged.length > 0 ? <FlaggedMapList flagged={flagged} /> : null
					}
					busy={assign.isPending}
					className="mt-3"
					confirmLabel="Save servers"
					description={assignText(
						turnedOn.length,
						turnedOff.length - unplayed,
						unplayed
					)}
					disabled={!changed}
					onConfirm={() => assign.mutate()}
					size="default"
					title={`Change the servers of ${pool.name}?`}
					variant="secondary"
				>
					{assign.isPending ? <Spinner /> : null}
					Save servers
				</ConfirmButton>
			) : null}
			<LeaveGuard
				description="Your choice of servers is not saved and is lost."
				dirty={canEdit && changed}
			/>
		</Panel>
	);
}
