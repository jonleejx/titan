import type { ServerPurchase } from "@hype/contracts/sponsored-server-shop";
import { buttonVariants } from "@hype/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@hype/ui/components/card";
import Link from "next/link";

import { StatusPill } from "@/components/admin/kit/status-pill";
import { usd } from "@/components/support/format";

import { isToPay, purchaseHref, purchaseState } from "./purchase-model";

/** Servers this player bought that do not run yet, or need a look. */
export function PurchaseList({ items }: { items: readonly ServerPurchase[] }) {
	return (
		<section className="mb-6 space-y-3">
			<h2 className="font-semibold">Your orders</h2>
			<div className="grid gap-3 md:grid-cols-2">
				{items.map((purchase) => {
					const { label, tone } = purchaseState(purchase);
					const action = isToPay(purchase) ? "Pay" : "Details";
					return (
						<Card key={purchase.id} size="sm">
							<CardHeader>
								<CardTitle className="flex items-center justify-between gap-2">
									<span className="truncate">{purchase.name}</span>
									<StatusPill dot tone={tone}>
										{label}
									</StatusPill>
								</CardTitle>
							</CardHeader>
							<CardContent className="space-y-4">
								<dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
									<dt className="text-muted-foreground">Place</dt>
									<dd className="truncate">{purchase.place}</dd>
									<dt className="text-muted-foreground">Size</dt>
									<dd className="truncate">{purchase.size}</dd>
									<dt className="text-muted-foreground">Price</dt>
									<dd>{usd(purchase.monthlyCents)} a month</dd>
								</dl>
								<Link
									aria-label={`${action}: ${purchase.name}`}
									className={buttonVariants({
										size: "sm",
										variant: isToPay(purchase) ? "default" : "outline",
									})}
									href={purchaseHref(purchase.id)}
								>
									{action}
								</Link>
							</CardContent>
						</Card>
					);
				})}
			</div>
		</section>
	);
}
