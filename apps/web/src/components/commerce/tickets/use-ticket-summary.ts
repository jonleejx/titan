"use client";

import type { RewardTicketSummary } from "@hype/contracts/reward-tickets";
import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api-client";

import { SUMMARY_KEY } from "./query-keys";

/** The player's tickets and the Titan+ price, for the page and the wallet card. */
export const useTicketSummary = (enabled = true) =>
	useQuery({
		enabled,
		queryFn: () => api.get<RewardTicketSummary>("/api/commerce/tickets"),
		queryKey: SUMMARY_KEY,
	});
