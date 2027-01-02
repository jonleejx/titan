"use client";

import { useQuery } from "@tanstack/react-query";
import { ServerIcon } from "lucide-react";

import { FilterChips } from "@/components/admin/kit/controls";
import { pageNumber } from "@/components/admin/kit/filter-memory";
import { EmptyState } from "@/components/admin/kit/surface";
import {
	IN_PLACE,
	useUrlFilters,
} from "@/components/admin/kit/use-url-filters";
import { QueryState, SkeletonList } from "@/components/site/query-state";

import { Pager } from "../../contests/pager";
import { FILTER_OPTIONS, filterOf, pagesOf } from "./bought-model";
import { BoughtServerRow } from "./bought-row";
import { boughtServersQuery } from "./queries";

const DEFAULTS = { filter: "current", page: "1" };

/** The servers players bought on the order page, newest first (#672). */
export function BoughtServers() {
	const [address, setAddress] = useUrlFilters(DEFAULTS, IN_PLACE);
	const filter = filterOf(address.filter);
	const page = pageNumber(address.page);
	const query = useQuery(boughtServersQuery(filter, page));
	const { data } = query;
	const items = data?.items ?? [];
	return (
		<>
			{data?.problem ? (
				<p className="rounded-lg bg-warning/15 p-3 text-sm" role="status">
					Players cannot buy a server right now. {data.problem}
				</p>
			) : null}
			<FilterChips
				label="Show"
				onChange={(next) => setAddress({ filter: next })}
				options={FILTER_OPTIONS}
				value={filter}
			/>
			<QueryState
				empty={
					<EmptyState
						hint="Servers that players buy on the order page show up here."
						icon={ServerIcon}
						title="No servers here"
					/>
				}
				error={data ? null : query.error}
				errorTitle="Couldn't load the bought servers"
				isEmpty={items.length === 0}
				loading={query.isPending}
				onRetry={query.refetch}
				skeleton={<SkeletonList className="h-40 rounded-xl" count={3} />}
			>
				<ul className="grid gap-3">
					{items.map((purchase) => (
						<BoughtServerRow key={purchase.id} purchase={purchase} />
					))}
				</ul>
			</QueryState>
			<Pager
				onPage={(next) => setAddress({ page: String(next) })}
				page={page}
				pages={data ? pagesOf(data) : 1}
			/>
		</>
	);
}
