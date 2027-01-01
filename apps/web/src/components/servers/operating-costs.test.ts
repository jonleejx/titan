import { describe, expect, test } from "bun:test";
import type { ServerCostsResponse } from "@hype/contracts/servers";

import {
	costRows,
	OPERATING_COSTS,
	totalLabel,
	totalSgd,
} from "./operating-costs";

const live = { available: true, forecastCents: 100_070 } as ServerCostsResponse;

describe("operating costs", () => {
	test("lists only the providers Titan pays today", () => {
		const providers = OPERATING_COSTS.map((row) => row.provider);
		for (const gone of [
			"Contabo",
			"LeaseWeb",
			"OVH",
			"DigitalOcean",
			"Hetzner Cloud",
		]) {
			expect(providers).not.toContain(gone);
		}
		expect(providers).toContain("Microsoft Azure");
	});

	test("totals every currency in SGD", () => {
		// 1.42 USD + 1.80 SGD at the stated rates.
		const rows = costRows(undefined);
		expect(totalSgd(rows, 1)).toBeCloseTo(3.63, 2);
		expect(totalSgd(rows, 12)).toBeCloseTo(totalSgd(rows, 1) * 12, 6);
	});

	test("uses the live game server cost, never a typed-in 0", () => {
		const servers = (costs?: ServerCostsResponse) =>
			costRows(costs).find((row) => row.service === "Game servers")?.monthly;
		expect(servers(live)).toBe(1000.7);
		expect(servers()).toBeNull();
		expect(servers({ ...live, available: false })).toBeNull();
		// 3.63 SGD + 1,000.70 USD.
		expect(totalSgd(costRows(live), 1)).toBeCloseTo(1294.3, 2);
	});

	test("calls it the total only when every cost is known", () => {
		const rows = costRows(live);
		expect(totalLabel(rows.filter((row) => row.monthly !== null))).toBe(
			"Total"
		);
		// The website has no bill for a full month yet.
		for (const costs of [live, undefined, { ...live, available: false }]) {
			expect(totalLabel(costRows(costs))).toBe("Total of the known costs");
		}
	});
});
