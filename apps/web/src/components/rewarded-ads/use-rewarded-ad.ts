"use client";

import type {
	RewardedAdStart,
	RewardedAdsState,
	RewardedAdViewStatus,
} from "@hype/contracts/rewarded-ads";
import type { RewardedAdRefusal } from "@hype/contracts/rewarded-ads-rules";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { useInvalidateMe } from "@/hooks/use-me";
import { ApiError, api } from "@/lib/api-client";
import { livePoll } from "@/lib/query-policy";

import { adSdk, NoAdError, playAd } from "./ad-sdk";
import { askAdConsent } from "./consent";

const ADS_KEY = ["rewarded-ads"] as const;

/** What the button waits for. */
export type AdStep = "confirming" | "consent" | "loading" | "playing";
/** `waiting`: the ad company's message is not in yet; the gems still come. */
export type AdOutcome = "paid" | "waiting" | RewardedAdRefusal;

/** Their message comes within a minute, mostly in seconds. */
const CONFIRM_WAIT_MS = 75_000;
const CONFIRM_POLL_MS = 3000;
/** On a server now: look again, so the button is back soon after leaving. */
const PLAYING_POLL_MS = 15_000;

const wait = (ms: number) =>
	new Promise<void>((resolve) => {
		setTimeout(resolve, ms);
	});

/** Whether an ad can start now, and how many paid today. */
export const useRewardedAds = () =>
	useQuery({
		queryFn: () => api.get<RewardedAdsState>("/api/rewarded-ads"),
		queryKey: ADS_KEY,
		refetchInterval: livePoll<RewardedAdsState>((data) =>
			data?.blocked === "playing" ? PLAYING_POLL_MS : false
		),
		refetchOnWindowFocus: true,
	});

/** Asks until the ad is paid or refused; a lost request is asked again. */
async function outcomeOf(id: string, until: number): Promise<AdOutcome> {
	const view = await api
		.get<RewardedAdViewStatus>(`/api/rewarded-ads/views/${id}`)
		.catch(() => null);
	if (view?.status === "paid") {
		return "paid";
	}
	if (view?.status === "refused") {
		return view.refusedFor ?? "expired";
	}
	if (Date.now() >= until) {
		return "waiting";
	}
	await wait(CONFIRM_POLL_MS);
	return await outcomeOf(id, until);
}

/** What the page says when an ad did not play to its end. */
export const adErrorText = (error: unknown): string =>
	error instanceof ApiError || error instanceof NoAdError
		? error.message
		: "The ad did not play, so it paid nothing. Turn off your ad blocker for this page and try again.";

/** One ad from the press of the button to the gems. */
export function useWatchAd() {
	const queryClient = useQueryClient();
	const invalidateMe = useInvalidateMe();
	const [step, setStep] = useState<AdStep>("consent");
	const watch = useMutation({
		mutationFn: async (consentUrl: string): Promise<AdOutcome> => {
			setStep("consent");
			await askAdConsent(consentUrl);
			setStep("loading");
			const start = await api.post<RewardedAdStart>("/api/rewarded-ads/views");
			await playAd(await adSdk(start), start, () => setStep("playing"));
			setStep("confirming");
			return await outcomeOf(start.id, Date.now() + CONFIRM_WAIT_MS);
		},
		onSettled: async () => {
			await Promise.all([
				queryClient.invalidateQueries({ queryKey: ADS_KEY }),
				queryClient.invalidateQueries({ queryKey: ["commerce", "ledger"] }),
				invalidateMe(),
			]);
		},
	});
	return { step, watch };
}

/**
 * The page policy lets ad hosts in on this address only (lib/csp.ts), and a
 * policy belongs to the document the browser loaded. Somebody who came here
 * from another page of the site has that page's policy, so the page loads once
 * more.
 */
export function useOwnDocument(path: string, needed: boolean) {
	useEffect(() => {
		const [loaded] = performance.getEntriesByType("navigation");
		if (
			needed &&
			loaded &&
			URL.canParse(loaded.name) &&
			new URL(loaded.name).pathname !== path
		) {
			window.location.reload();
		}
	}, [needed, path]);
}
