"use client";

import type {
	WardrobeCatalog,
	WardrobeCatalogItem,
} from "@hype/contracts/wardrobe";
import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api-client";

/** How long a list without TF2's taunts and stances is kept (#6867). */
const PARTIAL_MS = 60_000;

/** Every Wardrobe item there is, TF2's own effects, taunts and stances too
 * (GET /api/wardrobe/catalog), read once a page; again while it is not whole. */
export function useWardrobeCatalog(enabled = true) {
	return useQuery({
		enabled,
		queryFn: () => api.get<WardrobeCatalog>("/api/wardrobe/catalog"),
		queryKey: ["wardrobe-catalog"],
		staleTime: ({ state }) =>
			state.data?.partial ? PARTIAL_MS : Number.POSITIVE_INFINITY,
	});
}

/** One item of the full list; undefined until it is read, and without an id. */
export function useCatalogItem(
	id: string | null | undefined
): WardrobeCatalogItem | undefined {
	const { data } = useWardrobeCatalog(Boolean(id));
	return id ? data?.items.find((item) => item.id === id) : undefined;
}
