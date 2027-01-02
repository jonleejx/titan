"use client";

import type { AutoSeedRules } from "@hype/contracts/auto-seed";
import type { WelcomeBoostRules } from "@hype/contracts/welcome-boost";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { ApiError, api } from "@/lib/api-client";
import { errorMessage } from "@/lib/error-message";
import { toast } from "@/lib/toast";

/** The blocks of the servers config that are saved whole. */
interface RuleBlocks {
	autoSeed: AutoSeedRules;
	welcomeBoost: WelcomeBoostRules;
}

/**
 * Saves one block of numbers. It goes with the ones the page shows as stored
 * (`rules`), so the server refuses it when somebody changed them meanwhile;
 * the page then reads the new ones and keeps what staff typed. What the form
 * clears after a save goes with its `mutate`: only the form knows what it sent.
 */
export function useRulesSave<K extends keyof RuleBlocks>({
	block,
	queryKey,
	rules,
}: {
	block: K;
	queryKey: readonly string[];
	rules: RuleBlocks[K];
}) {
	const queryClient = useQueryClient();
	const refresh = () => queryClient.invalidateQueries({ queryKey });
	return useMutation({
		mutationFn: (next: RuleBlocks[K]) =>
			api.put("/api/servers/admin/config", {
				[block]: next,
				was: { [block]: rules },
			}),
		onError: (error) => {
			toast.error(errorMessage(error, "Couldn't save"));
			if (error instanceof ApiError && error.code === "CONFIG_CHANGED") {
				refresh();
			}
		},
		onSuccess: async () => {
			await refresh();
			toast.success("Saved");
		},
	});
}
