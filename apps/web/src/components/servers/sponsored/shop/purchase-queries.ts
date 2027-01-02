"use client";

import {
	type BuyServerInput,
	isPurchaseMoving,
	type ServerPurchase,
} from "@hype/contracts/sponsored-server-shop";
import {
	queryOptions,
	useMutation,
	useQueryClient,
} from "@tanstack/react-query";
import { useRouter } from "next/navigation";

import {
	isAdultGateClosed,
	withAdultCheck,
} from "@/components/age/adult-check";
import { toastError } from "@/components/commerce/use-api-error";
import { useKeptAttempt } from "@/hooks/use-kept-attempt";
import { ApiError, api, outcomeUncertain } from "@/lib/api-client";
import { livePoll } from "@/lib/query-policy";

import { purchaseHref } from "./purchase-model";
import { useLeaveToPay } from "./use-leave-to-pay";

const PURCHASES = "/api/servers/sponsored/purchases";
/** While it waits for the payment or is set up. */
const MOVING_POLL_MS = 10_000;
/** While a renewal did not go through. */
const OVERDUE_POLL_MS = 60_000;
/** What the page shows is out of date: the shop is read again. */
const SHOP_CHANGED: ReadonlySet<string> = new Set([
	"PRICE_CHANGED",
	"SHOP_CLOSED",
	"SHOP_SOLD_OUT",
	"TEMPLATE_NOT_OFFERED",
]);

const pollOf = (purchase: ServerPurchase): number | false => {
	if (purchase.payment === "overdue") {
		return OVERDUE_POLL_MS;
	}
	return isPurchaseMoving(purchase) ? MOVING_POLL_MS : false;
};

/** An order may be there already; the same form again finds it. */
export const mayBeOrdered = (error: Error | null): boolean =>
	error !== null &&
	(outcomeUncertain(error) ||
		(error instanceof ApiError && error.code === "SHOP_BUSY"));

export const purchaseQuery = (id: string) =>
	queryOptions({
		queryFn: () => api.get<ServerPurchase>(`${PURCHASES}/${id}`),
		queryKey: ["servers", "sponsored", "purchase", id],
		refetchInterval: livePoll<ServerPurchase>((purchase) =>
			purchase ? pollOf(purchase) : false
		),
	});

const toastPayError = (error: unknown, fallback: string) => {
	if (!isAdultGateClosed(error)) {
		toastError(error, fallback);
	}
};

/**
 * Buys a server and goes to its payment page. The same form again after a lost
 * answer, also after a refresh, is the same purchase.
 */
export function useBuyServer(userId: string, onBought: () => void) {
	const router = useRouter();
	const attempt = useKeptAttempt(`titan:server-buy-sent:${userId}`);
	const { leave } = useLeaveToPay();
	return useMutation({
		mutationFn: (input: BuyServerInput) =>
			withAdultCheck(() =>
				attempt.send(input, (init) =>
					api.post<ServerPurchase>(PURCHASES, input, init)
				)
			),
		onError: (error) => {
			toastPayError(error, "Could not open the payment page");
			if (error instanceof ApiError && SHOP_CHANGED.has(error.code)) {
				router.refresh();
			}
		},
		onSuccess: ({ checkoutUrl, id }) => {
			onBought();
			// Whoever comes back finds the purchase, never the form still filled in.
			const open = () => router.replace(purchaseHref(id));
			if (checkoutUrl) {
				leave(checkoutUrl, open);
			} else {
				open();
			}
		},
	});
}

/** Pays for a server ordered before, on a payment page that works now. */
export function usePayPurchase(id: string) {
	const queryClient = useQueryClient();
	const { leave, leaving } = useLeaveToPay();
	const { queryKey } = purchaseQuery(id);
	const pay = useMutation({
		mutationFn: () =>
			withAdultCheck(() =>
				api.post<ServerPurchase>(`${PURCHASES}/${id}/checkout`)
			),
		onError: (error) => {
			toastPayError(error, "Could not open the payment page");
			// It may be paid, sold out or given up by now.
			queryClient.invalidateQueries({ queryKey });
		},
		onSuccess: (purchase) => {
			queryClient.setQueryData(queryKey, purchase);
			if (purchase.checkoutUrl) {
				leave(purchase.checkoutUrl);
			}
		},
	});
	return { busy: pay.isPending || leaving, pay: () => pay.mutate() };
}
