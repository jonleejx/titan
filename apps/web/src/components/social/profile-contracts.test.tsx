/// <reference types="bun" />
// The contract cards of a profile's Contracts tab (#3638): the hub's cards,
// without a button or a word about what to claim, pay or drop.
import { describe, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";

import { ContractCards } from "@/components/contracts-hub/contract-cards";
import { GroupContracts } from "@/components/contracts-hub/group-contracts";
import { sampleHub } from "@/components/contracts-hub/sample-hub";
import type { HubContract, HubGroup } from "@/components/contracts-hub/types";
import { contractParts } from "./profile-contract-parts";

const NOW = Date.UTC(2026, 10, 30, 15, 0, 0);
const TAGS_RE = /<[^>]*>/gu;
const YOU_RE = /\byou(?:r|rs)?\b/iu;
const nothing = () => undefined;
const actions = {
	onClaim: nothing,
	onDrop: nothing,
	onPin: nothing,
	onReport: nothing,
	onTake: () => Promise.resolve(null),
	pending: [],
};
const { contracts } = sampleHub(NOW, "busy");
const shown = contracts.filter(({ status }) =>
	["active", "complete", "rewarded"].includes(status)
);

const cards = (onOpen?: (contract: HubContract) => void) =>
	renderToStaticMarkup(
		<QueryClientProvider client={new QueryClient()}>
			<ContractCards
				actions={actions}
				full={null}
				label="Contracts"
				layout="grid"
				list={shown}
				nowMs={NOW}
				onOpen={onOpen}
				publicView
				viewer={null}
			/>
		</QueryClientProvider>
	);

describe("a contract on a profile", () => {
	test("says nothing about claiming, fees or the viewer", () => {
		const words = cards().replace(TAGS_RE, " ");
		expect(shown.length).toBeGreaterThan(3);
		expect(words).not.toContain("Claim it");
		expect(words).not.toContain("Claim Reward");
		expect(words).not.toContain("late fee");
		expect(words).not.toContain("your pace");
	});

	test("its name is a button only where it opens the contract", () => {
		const name = shown[0]?.name ?? "";
		const button = new RegExp(`<button[^>]*>${name}</button>`, "u");
		expect(cards()).not.toMatch(button);
		expect(cards(nothing)).toMatch(button);
	});
});

describe("a team contract on a profile", () => {
	test("is about their part", () => {
		const group: HubGroup = {
			description: "Hold the line",
			endsAt: new Date(NOW + 3_600_000).toISOString(),
			goal: 10,
			hard: false,
			id: "g1",
			minPart: 3,
			mine: 1,
			paid: false,
			place: null,
			progress: 4,
			rewards: [],
			rule: {
				filter: null,
				module: "kill",
				moduleClass: "count",
				moduleDescription: "Kills",
			},
			scope: "team",
			team: null,
		};
		const words = renderToStaticMarkup(
			<QueryClientProvider client={new QueryClient()}>
				<GroupContracts groups={[group]} nowMs={NOW} publicView />
			</QueryClientProvider>
		).replace(TAGS_RE, " ");
		expect(words).toContain("Their part to get paid");
		expect(words).toContain("Their team on the server");
		expect(words).not.toMatch(YOU_RE);
	});
});

describe("contractParts", () => {
	test("campaigns stand on their own, and what is done comes last first", () => {
		const { active, campaigns, finished } = contractParts(shown, NOW);
		expect(active.length + campaigns.length + finished.length).toBe(
			shown.length
		);
		expect(active.every(({ kind }) => kind !== "challenge")).toBe(true);
		expect(campaigns.every(({ kind }) => kind === "challenge")).toBe(true);
		const at = finished.map(({ claimedAt, completedAt }) =>
			Date.parse(completedAt ?? claimedAt ?? "1970-01-01")
		);
		expect(at).toEqual(at.toSorted((a, b) => b - a));
	});
});
