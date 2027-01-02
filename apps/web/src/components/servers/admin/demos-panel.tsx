"use client";

import type { ServerDemoRow } from "@hype/contracts/server-demos";
import { Button } from "@hype/ui/components/button";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@hype/ui/components/empty";
import {
	TableBody,
	TableHead,
	TableHeader,
	TableRow,
} from "@hype/ui/components/table";
import {
	keepPreviousData,
	useInfiniteQuery,
	useMutation,
} from "@tanstack/react-query";
import { DownloadIcon } from "lucide-react";

import { durationText } from "@/components/admin/events/format";
import { FilterBar } from "@/components/admin/kit/controls";
import { DayRange, dayOf } from "@/components/admin/kit/day-range";
import { LoadError } from "@/components/admin/kit/load-error";
import { StackCell, StackTable } from "@/components/admin/kit/stack-table";
import { StaffTime } from "@/components/admin/kit/staff-time";
import { useUrlFilters } from "@/components/admin/kit/use-url-filters";
import { useServerChoices } from "@/components/admin/people/use-server-choices";
import { TableSkeleton } from "@/components/admin/shared";
import { SimpleSelect } from "@/components/admin/simple-select";
import { InfiniteEnd } from "@/components/site/infinite-list";
import { useViewerZone } from "@/hooks/use-viewer-zone";
import { api, errorMessage } from "@/lib/api-client";
import { formatBytes } from "@/lib/format";
import { toast } from "@/lib/toast";
import type { CursorPage } from "@/lib/types";

const DEMOS = "/api/servers/admin/demos";

/** Address-bar filters (`?server&from&to`); defaults stay out of it. */
const DEFAULTS = { from: "", server: "all", to: "" };

/** The link works for a few minutes, so each click asks for a new one. */
function DownloadButton({ demo }: { demo: ServerDemoRow }) {
	const download = useMutation({
		mutationFn: () => api.get<{ url: string }>(`${DEMOS}/${demo.id}/download`),
		onError: (error) =>
			toast.error(errorMessage(error, "Could not download the recording")),
		onSuccess: ({ url }) => window.location.assign(url),
	});
	return (
		<Button
			aria-label={`Download ${demo.file}`}
			disabled={download.isPending}
			onClick={() => download.mutate()}
			size="sm"
			variant="secondary"
		>
			<DownloadIcon aria-hidden data-icon="inline-start" />
			Download
		</Button>
	);
}

function DemoRow({ demo }: { demo: ServerDemoRow }) {
	const { server } = demo;
	return (
		<TableRow>
			<StackCell className="max-w-64 truncate" lead>
				{server ? `#${server.label} ${server.name}` : "Removed server"}
			</StackCell>
			<StackCell className="max-w-56 truncate" label="Map">
				{demo.map}
			</StackCell>
			<StackCell label="Started">
				<StaffTime date={demo.startedAt} />
			</StackCell>
			<StackCell className="tabular-nums" label="Length">
				{durationText(Date.parse(demo.endedAt) - Date.parse(demo.startedAt))}
			</StackCell>
			<StackCell className="tabular-nums" label="Size">
				{formatBytes(demo.sizeBytes)}
			</StackCell>
			<StackCell>
				<DownloadButton demo={demo} />
			</StackCell>
		</TableRow>
	);
}

/** Recordings of matches, newest first (titantf/titan#259). */
export function DemosPanel() {
	const [filters, setFilters] = useUrlFilters(DEFAULTS);
	const { server } = filters;
	const from = dayOf(filters.from);
	const to = dayOf(filters.to);
	const timezone = useViewerZone();
	const choices = useServerChoices();

	const demos = useInfiniteQuery({
		getNextPageParam: (last: CursorPage<ServerDemoRow>) =>
			last.nextCursor ?? undefined,
		initialPageParam: undefined as string | undefined,
		// The rows stay while the filters change, until the new ones arrive.
		placeholderData: keepPreviousData,
		queryFn: ({ pageParam }) =>
			api.get<CursorPage<ServerDemoRow>>(DEMOS, {
				cursor: pageParam,
				from: from || undefined,
				limit: 50,
				server: server === "all" ? undefined : server,
				timezone,
				to: to || undefined,
			}),
		queryKey: ["servers", "admin", "demos", server, from, to, timezone],
	});
	const rows = demos.data?.pages.flatMap((p) => p.items) ?? [];
	const filtered = server !== "all" || from !== "" || to !== "";

	return (
		<div className="space-y-3">
			<FilterBar>
				<SimpleSelect
					aria-label="Server"
					onChange={(next) => setFilters({ server: next })}
					options={[
						{ label: "All servers", value: "all" },
						...(choices.data?.servers ?? []).map((choice) => ({
							label: `#${choice.label} ${choice.name}`,
							value: choice.id,
						})),
					]}
					value={server}
				/>
				<DayRange
					from={from}
					label="Started from"
					onChange={setFilters}
					to={to}
				/>
			</FilterBar>
			{demos.isPending || (demos.isPlaceholderData && rows.length === 0) ? (
				<TableSkeleton rows={12} />
			) : null}
			{demos.isError && rows.length === 0 ? (
				<LoadError
					error={demos.error}
					onRetry={() => demos.refetch()}
					title="Could not load the recordings"
				/>
			) : null}
			{demos.isSuccess && !demos.isPlaceholderData && rows.length === 0 ? (
				<Empty className="rounded-xl bg-card">
					<EmptyHeader>
						<EmptyTitle>No recordings</EmptyTitle>
						<EmptyDescription>
							{filtered
								? "Nothing matches these filters."
								: "A recording shows up here after the match, once the server has sent it."}
						</EmptyDescription>
					</EmptyHeader>
				</Empty>
			) : null}
			{rows.length > 0 ? (
				<div className="overflow-hidden rounded-xl bg-card">
					<StackTable aria-label="Match recordings" stack="3xl">
						<TableHeader>
							<TableRow>
								<TableHead>Server</TableHead>
								<TableHead>Map</TableHead>
								<TableHead className="w-44">Started</TableHead>
								<TableHead className="w-24">Length</TableHead>
								<TableHead className="w-24">Size</TableHead>
								<TableHead className="w-32">
									<span className="sr-only">Download</span>
								</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{rows.map((demo) => (
								<DemoRow demo={demo} key={demo.id} />
							))}
						</TableBody>
					</StackTable>
				</div>
			) : null}
			{demos.data ? (
				<InfiniteEnd
					count={rows.length}
					noun="recordings"
					query={demos}
					skeletonClassName="h-10 rounded-lg"
				/>
			) : null}
		</div>
	);
}
