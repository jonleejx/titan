"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { leaveForPayment } from "@/components/commerce/leave-for-payment";

/**
 * Goes to Alchemy's payment page. `leaving` from then on, so a second press
 * does nothing. `onStayed` runs when this page shows again: the launcher opens
 * the payment in the browser and keeps the page, and Back may show the page as
 * it was.
 */
export function useLeaveToPay() {
	const [leaving, setLeaving] = useState(false);
	const afterStay = useRef<(() => void) | null>(null);

	const stay = useCallback(() => {
		const onStayed = afterStay.current;
		afterStay.current = null;
		setLeaving(false);
		onStayed?.();
	}, []);

	useEffect(() => {
		const back = (event: PageTransitionEvent) => {
			if (event.persisted) {
				stay();
			}
		};
		window.addEventListener("pageshow", back);
		return () => {
			window.removeEventListener("pageshow", back);
			// This page is gone: nothing may move the player from the next one.
			afterStay.current = null;
		};
	}, [stay]);

	const leave = (url: string, onStayed?: () => void) => {
		afterStay.current = onStayed ?? null;
		setLeaving(true);
		leaveForPayment(url, stay);
	};
	return { leave, leaving };
}
