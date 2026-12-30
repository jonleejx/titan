/// <reference types="bun" />
// Under Gems every order said "Paid", also one that still waited or failed.
// Under Titan+ a free gift from staff did.
import { describe, expect, test } from "bun:test";
import { QueryClientProvider } from "@tanstack/react-query";
import {
	AppRouterContext,
	type AppRouterInstance,
} from "next/dist/shared/lib/app-router-context.shared-runtime";
import { renderToStaticMarkup } from "react-dom/server";

import { createQueryClient } from "@/components/providers";

import { BillingView } from "./billing-view";
import { STATUS_LABEL } from "./format";
import type { OrderStatus } from "./types";

const TAGS = /<[^>]+>/g;
const STATUSES = Object.keys(STATUS_LABEL) as OrderStatus[];

/** The words of a row: gem orders from 7001, Titan+ from 8001. */
const rows = () => {
	const html = renderToStaticMarkup(
		<AppRouterContext.Provider value={{} as AppRouterInstance}>
			<QueryClientProvider client={createQueryClient({ me: null })}>
				<BillingView
					initial={{
						donations: [0, 500].map((amountCents, index) => ({
							amountCents,
							currency: "USD",
							date: "2026-12-01T12:00:00.000Z",
							id: `donation-${index}`,
							invoice: 8001 + index,
							months: 1,
						})),
						gems: STATUSES.map((status, index) => ({
							amount: 24,
							date: "2026-12-01T12:00:00.000Z",
							gemsSpent: 0,
							id: `order-${index}`,
							invoice: 7001 + index,
							priceCents: 4800,
							status,
							txHash: "",
							type: "Buy Gems",
						})),
						giftcards: [],
						payments: [],
						subscription: null,
					}}
				/>
			</QueryClientProvider>
		</AppRouterContext.Provider>
	);
	const texts = html.split("<tr").map((row) => row.replace(TAGS, " "));
	return (invoice: number) =>
		texts.find((row) => row.includes(String(invoice))) ?? "";
};

describe("the gem orders in Billing", () => {
	test("only a delivered one says Paid, the others their state (#4328)", () => {
		const row = rows();
		for (const [index, status] of STATUSES.entries()) {
			expect(row(7001 + index)).toContain("Buy Gems");
			if (status === "delivered") {
				expect(row(7001 + index)).toContain("Paid");
			} else {
				expect(row(7001 + index)).not.toContain("Paid");
				expect(row(7001 + index)).toContain(STATUS_LABEL[status]);
			}
		}
	});
});

describe("Titan+ in Billing", () => {
	test("a free gift from staff is not a payment (#5952)", () => {
		const row = rows();
		expect(row(8001)).toContain("Free");
		expect(row(8001)).not.toContain("Paid");
		expect(row(8001)).not.toContain("$0.00");
		expect(row(8002)).toContain("Paid");
		expect(row(8002)).toContain("$5.00");
	});
});
