"use client";

import { Button } from "@hype/ui/components/button";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@hype/ui/components/empty";
import type { Route } from "next";
import Link from "next/link";
import { PurchasesNav } from "@/components/commerce/purchases-nav";
import { PageContainer, PageHeader } from "@/components/site/page-header";

import { MyOrders } from "./my-orders";

const STORE = "/supply" as Route;

/** /supply/orders: every supply order of the signed-in player. */
export function SupplyOrdersView() {
	return (
		<PageContainer className="max-w-3xl">
			<PurchasesNav />
			<PageHeader
				actions={
					<Button
						nativeButton={false}
						render={<Link href={STORE} />}
						variant="outline"
					>
						Supply Store
					</Button>
				}
				description="Orders on the way, arrived, cancelled and refunded. A waiting order can be cancelled for a full refund until it arrives."
				title="Supply orders"
			/>
			<MyOrders
				empty={
					<Empty className="bg-card">
						<EmptyHeader>
							<EmptyTitle>No supply orders yet</EmptyTitle>
							<EmptyDescription>
								Order a crate in the Supply Store. It is listed here with its
								delivery time, and you can cancel it until it arrives.
							</EmptyDescription>
						</EmptyHeader>
						<EmptyContent>
							<Button nativeButton={false} render={<Link href={STORE} />}>
								Go to the Supply Store
							</Button>
						</EmptyContent>
					</Empty>
				}
			/>
		</PageContainer>
	);
}
