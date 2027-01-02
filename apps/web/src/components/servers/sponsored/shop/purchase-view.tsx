"use client";

import {
	type ServerPurchase,
	SHOP_CHECKOUT_HOURS,
} from "@hype/contracts/sponsored-server-shop";
import { Button, buttonVariants } from "@hype/ui/components/button";
import { Spinner } from "@hype/ui/components/spinner";
import { cn } from "@hype/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import {
	CheckIcon,
	CircleIcon,
	CreditCardIcon,
	SlidersHorizontalIcon,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";

import { Fact } from "@/components/admin/kit/fact";
import { StatusPill } from "@/components/admin/kit/status-pill";
import { Panel, PanelTitle } from "@/components/admin/kit/surface";
import { ViewerDate } from "@/components/core/viewer-date";
import { PageHeader } from "@/components/site/page-header";
import { usd } from "@/components/support/format";

import {
	isToPay,
	purchaseState,
	type SetupStep,
	setupSteps,
} from "./purchase-model";
import { purchaseQuery, usePayPurchase } from "./purchase-queries";
import { renewalText } from "./renewal-model";

function PayPanel({
	isBack,
	purchase,
}: {
	isBack: boolean;
	purchase: ServerPurchase;
}) {
	const { busy, pay } = usePayPurchase(purchase.id);
	return (
		<Panel aria-label="Payment">
			<PanelTitle
				icon={CreditCardIcon}
				title={isBack ? "Checking your payment" : "Waiting for your payment"}
			/>
			<p className="mt-3 max-w-prose text-sm">
				{isBack
					? "Your payment can take a minute to arrive. This page changes by itself when it does. If you did not finish it, open the payment page again."
					: `Pay and your server is set up by itself. An order that is not paid within ${SHOP_CHECKOUT_HOURS} hours ends, and costs nothing.`}
			</p>
			<Button
				busy={busy}
				className="mt-4"
				onClick={pay}
				variant={isBack ? "outline" : "default"}
			>
				{isBack
					? "Open the payment page again"
					: `Pay ${usd(purchase.monthlyCents)}`}
			</Button>
		</Panel>
	);
}

const STEP_ICON = {
	done: <CheckIcon aria-hidden className="size-4 text-success" />,
	next: <CircleIcon aria-hidden className="size-4 text-muted-foreground" />,
	now: <Spinner aria-hidden />,
} satisfies Record<SetupStep["state"], React.ReactNode>;

function SetupPanel({ purchase }: { purchase: ServerPurchase }) {
	return (
		<Panel aria-label="Setup">
			<PanelTitle
				hint="This takes some minutes. You can close this page: it goes on by itself."
				title="Your server is being set up"
			/>
			<ol className="mt-4 space-y-3 text-sm">
				{setupSteps(purchase.setup).map(({ id, label, state }) => (
					<li
						aria-current={state === "now" ? "step" : undefined}
						className={cn(
							"flex items-center gap-3",
							state === "now" && "font-medium",
							state === "next" && "text-muted-foreground"
						)}
						key={id}
					>
						{STEP_ICON[state]}
						{label}
						{state === "done" ? <span className="sr-only">(done)</span> : null}
					</li>
				))}
			</ol>
			{purchase.setupMessage ? (
				<p className="mt-4 text-muted-foreground text-sm">
					{purchase.setupMessage}
				</p>
			) : null}
		</Panel>
	);
}

function StoppedPanel({ purchase }: { purchase: ServerPurchase }) {
	return (
		<Panel aria-label="Setup">
			<PanelTitle title="The setup stopped" />
			<p className="mt-3 max-w-prose text-sm">
				Your payment arrived, but the server could not be set up. Staff can
				start the setup again: open a ticket if it still says this in an hour.
			</p>
			{purchase.setupMessage ? (
				<p className="mt-2 max-w-prose text-muted-foreground text-sm">
					{purchase.setupMessage}
				</p>
			) : null}
			<Link
				className={cn(buttonVariants({ variant: "outline" }), "mt-4")}
				href="/tickets/new"
			>
				Open a ticket
			</Link>
		</Panel>
	);
}

function ReadyPanel({ serverId }: { serverId: string }) {
	return (
		<Panel aria-label="Your server">
			<PanelTitle
				hint="Change its game mode, maps, plugins and settings, or stop the renewal."
				title="Your server is ready"
			/>
			<Link
				className={cn(buttonVariants(), "mt-4")}
				href={`/servers/sponsored/manage/${serverId}` as Route}
			>
				<SlidersHorizontalIcon /> Manage your server
			</Link>
		</Panel>
	);
}

function EndedPanel({ endReason }: Pick<ServerPurchase, "endReason">) {
	const isUnpaid = endReason === "unpaid";
	return (
		<Panel aria-label="Ended">
			<PanelTitle
				title={isUnpaid ? "This order was not paid" : "This server has ended"}
			/>
			<p className="mt-3 max-w-prose text-sm">
				{isUnpaid
					? "It ended without a payment, and costs nothing."
					: "The paid time is over, and nothing more is charged for it."}
			</p>
			<Link
				className={cn(buttonVariants({ variant: "outline" }), "mt-4")}
				href="/servers/sponsored/order"
			>
				Order a new server
			</Link>
		</Panel>
	);
}

/** What comes next for this purchase. */
function NextStep({
	isBack,
	purchase,
}: {
	isBack: boolean;
	purchase: ServerPurchase;
}) {
	const { endReason, payment, serverId, setup } = purchase;
	if (payment === "ended") {
		return <EndedPanel endReason={endReason} />;
	}
	if (isToPay(purchase)) {
		return <PayPanel isBack={isBack} purchase={purchase} />;
	}
	if (payment === "overdue") {
		return (
			<Panel aria-label="Payment">
				<PanelTitle title="The last payment did not go through" />
				<p className="mt-3 max-w-prose text-sm">
					Your server is stopped until it does. To change your card, open the
					link in the receipt e-mail you got when you paid.
				</p>
			</Panel>
		);
	}
	if (setup === "failed") {
		return <StoppedPanel purchase={purchase} />;
	}
	return setup === "ready" && serverId ? (
		<ReadyPanel serverId={serverId} />
	) : (
		<SetupPanel purchase={purchase} />
	);
}

/**
 * One server somebody bought: its payment, its setup and what it costs. It
 * asks again by itself while something is still going to change. `isBack`: the
 * player comes from the payment page, which is no proof of a payment.
 */
export function PurchaseView({
	initial,
	isBack,
}: {
	initial: ServerPurchase;
	isBack: boolean;
}) {
	const { data: purchase } = useQuery({
		...purchaseQuery(initial.id),
		initialData: initial,
	});
	const state = purchaseState(purchase);
	return (
		<>
			<PageHeader
				badge={
					<output>
						<StatusPill dot tone={state.tone}>
							{state.label}
						</StatusPill>
					</output>
				}
				title={purchase.name}
			/>
			<div className="space-y-5">
				<NextStep isBack={isBack} purchase={purchase} />
				<Panel aria-label="Order">
					<PanelTitle title="Your order" />
					<dl className="mt-3 space-y-2 text-sm">
						<Fact label="Size">{purchase.size}</Fact>
						<Fact label="Place">{purchase.place}</Fact>
						<Fact label="Price">{usd(purchase.monthlyCents)} a month</Fact>
						<Fact label="Ordered">
							<ViewerDate at={purchase.createdAt} />
						</Fact>
						{purchase.paidUntil ? (
							<Fact label="Paid until">
								<ViewerDate at={purchase.paidUntil} />
							</Fact>
						) : null}
						{purchase.payment === "paid" ? (
							<Fact label="Renewal">{renewalText(purchase)}</Fact>
						) : null}
					</dl>
				</Panel>
			</div>
		</>
	);
}
