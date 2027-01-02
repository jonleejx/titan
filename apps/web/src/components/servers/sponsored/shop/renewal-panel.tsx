"use client";

import type { ServerPurchase } from "@hype/contracts/sponsored-server-shop";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";

import { Fact } from "@/components/admin/kit/fact";
import { StatusPill } from "@/components/admin/kit/status-pill";
import { Panel, PanelTitle } from "@/components/admin/kit/surface";
import { ConfirmButton } from "@/components/core/confirm-button";
import { ViewerDate } from "@/components/core/viewer-date";
import { usd } from "@/components/support/format";

import { LoadError } from "../../admin/staff-list-parts";
import { purchaseHref, purchaseState } from "./purchase-model";
import { canChangeRenewal, renewalText, stopText } from "./renewal-model";
import { serverPurchaseQuery, useSetRenewal } from "./renewal-queries";

/** Stop paying each month, or take that back. */
function RenewalButton({
	purchase,
	serverId,
}: {
	purchase: ServerPurchase;
	serverId: string;
}) {
	const renewal = useSetRenewal(serverId, purchase.id);
	const price = usd(purchase.monthlyCents);
	return purchase.cancelAtPeriodEnd ? (
		<ConfirmButton
			busy={renewal.isPending}
			confirmLabel="Resume renewal"
			description={`You pay ${price} each month again, from the end of the paid time on, until you stop it.`}
			onConfirm={() => renewal.mutate(true)}
			title="Resume the renewal?"
		>
			Resume renewal
		</ConfirmButton>
	) : (
		<ConfirmButton
			busy={renewal.isPending}
			confirmLabel="Stop renewal"
			description={stopText(purchase)}
			destructive
			onConfirm={() => renewal.mutate(false)}
			title="Stop the renewal?"
		>
			Stop renewal
		</ConfirmButton>
	);
}

/**
 * What the owner pays for a server they bought on the order page, and whether
 * it renews. Shows nothing on a server that staff made, and nothing while that
 * is not known: most servers have no purchase.
 */
export function SponsoredRenewalPanel({ serverId }: { serverId: string }) {
	const query = useQuery(serverPurchaseQuery(serverId));
	if (!query.data) {
		return query.isError ? (
			<LoadError
				error={query.error}
				onRetry={() => query.refetch()}
				title="The cost and renewal did not load"
			/>
		) : null;
	}
	const { purchase } = query.data;
	if (!purchase) {
		return null;
	}
	const state = purchaseState(purchase);
	return (
		<Panel aria-label="Cost and renewal">
			<PanelTitle
				actions={
					<StatusPill dot tone={state.tone}>
						{state.label}
					</StatusPill>
				}
				title="Cost and renewal"
			/>
			{purchase.payment === "overdue" ? (
				<p className="mt-3 rounded-lg bg-warning/15 p-3 text-sm">
					The last payment did not go through. The server is stopped until it
					does. To change your card, open the link in the receipt e-mail you got
					when you paid.
				</p>
			) : null}
			<dl className="mt-3 space-y-2 text-sm">
				<Fact label="Price">{usd(purchase.monthlyCents)} a month</Fact>
				<Fact label="Size">{purchase.size}</Fact>
				<Fact label="Place">{purchase.place}</Fact>
				{purchase.paidUntil ? (
					<Fact label="Paid until">
						<ViewerDate at={purchase.paidUntil} />
					</Fact>
				) : null}
				<Fact label="Renewal">{renewalText(purchase)}</Fact>
			</dl>
			<div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
				{canChangeRenewal(purchase) ? (
					<RenewalButton purchase={purchase} serverId={serverId} />
				) : null}
				<Link
					className="text-muted-foreground text-sm underline"
					href={purchaseHref(purchase.id)}
				>
					Open the purchase
				</Link>
			</div>
		</Panel>
	);
}
