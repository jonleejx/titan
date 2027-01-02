"use client";

import type { StaffServerPurchase } from "@hype/contracts/sponsored-server-shop";
import { RotateCcwIcon } from "lucide-react";
import Link from "next/link";

import { Person } from "@/components/admin/kit/person";
import { StaffTime } from "@/components/admin/kit/staff-time";
import { StatusPill } from "@/components/admin/kit/status-pill";
import { ConfirmButton } from "@/components/core/confirm-button";
import { ViewerDate } from "@/components/core/viewer-date";
import { hostHref } from "@/components/servers/admin/hosts/host-links";
import { purchaseState } from "@/components/servers/sponsored/shop/purchase-model";
import { usd } from "@/components/support/format";

import { canRetrySetup, paidLine } from "./bought-model";
import { useRetrySetup } from "./queries";

function PaidText({ purchase }: { purchase: StaffServerPurchase }) {
	const { after, at, before } = paidLine(purchase);
	return (
		<>
			{before}
			{at ? (
				<>
					{" "}
					<ViewerDate at={at} />
				</>
			) : null}
			{after ? `, ${after}` : null}
		</>
	);
}

/** One bought server: who pays for it, until when, and how its setup goes. */
export function BoughtServerRow({
	purchase,
}: {
	purchase: StaffServerPurchase;
}) {
	const retry = useRetrySetup();
	const { alchemyId, name, place, serverId, setupMessage, size } = purchase;
	const state = purchaseState(purchase);
	return (
		<li className="space-y-3 rounded-xl bg-card p-4">
			<div className="flex flex-wrap items-start gap-x-3 gap-y-2">
				<div className="min-w-0 flex-1 basis-48">
					{serverId ? (
						<Link
							className="wrap-anywhere font-medium text-sm hover:underline"
							href={hostHref(serverId)}
						>
							{name}
						</Link>
					) : (
						<p className="wrap-anywhere font-medium text-sm">{name}</p>
					)}
					<p className="text-muted-foreground text-sm">
						{size} · {place} · {usd(purchase.monthlyCents)} a month
					</p>
				</div>
				<StatusPill dot tone={state.tone}>
					{state.label}
				</StatusPill>
			</div>
			<Person
				avatar={purchase.ownerAvatar}
				id={purchase.ownerId}
				name={purchase.ownerName || "Unknown player"}
				size="sm"
				steamId={purchase.ownerSteamId}
			/>
			<div className="space-y-1 text-muted-foreground text-sm">
				<p>
					<PaidText purchase={purchase} />
				</p>
				<p>
					Ordered <StaffTime date={purchase.createdAt} line />
				</p>
				{alchemyId ? (
					<p className="wrap-anywhere">Server at Alchemy: {alchemyId}</p>
				) : null}
			</div>
			{setupMessage ? (
				<p className="wrap-anywhere text-sm">
					<span className="text-muted-foreground">The player reads:</span>{" "}
					{setupMessage}
				</p>
			) : null}
			{canRetrySetup(purchase) ? (
				<ConfirmButton
					busy={retry.isPending}
					confirmLabel="Start again"
					description="The setup runs again from its first step. The player sees on their page how it goes."
					onConfirm={() => retry.mutate(purchase.id)}
					title={`Start the setup of ${name} again?`}
				>
					<RotateCcwIcon />
					Start the setup again
				</ConfirmButton>
			) : null}
		</li>
	);
}
