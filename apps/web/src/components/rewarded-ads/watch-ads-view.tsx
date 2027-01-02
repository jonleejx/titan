"use client";

import {
	REWARDED_AD_GEMS,
	REWARDED_ADS_BLOCK_ERRORS,
	REWARDED_ADS_ERRORS,
	REWARDED_ADS_PER_DAY,
	type RewardedAdsBlock,
} from "@hype/contracts/rewarded-ads-rules";
import { Button, buttonVariants } from "@hype/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@hype/ui/components/card";
import { Skeleton } from "@hype/ui/components/skeleton";
import { ExternalLinkIcon, PlayIcon } from "lucide-react";
import Link from "next/link";

import {
	CurrencyAmount,
	CurrencyText,
} from "@/components/core/currency-amount";
import { PageContainer, PageHeader } from "@/components/site/page-header";
import { QueryError } from "@/components/site/query-state";
import { SignInRequired } from "@/components/site/sign-in-required";
import { BANK_PAGES } from "@/config/bank-pages";
import { ENV } from "@/env";
import { useMe } from "@/hooks/use-me";

import { browserAddress } from "./browser-address";
import {
	type AdOutcome,
	type AdStep,
	adErrorText,
	useOwnDocument,
	useRewardedAds,
	useWatchAd,
} from "./use-rewarded-ad";

const { description, path, title } = BANK_PAGES.ads;

const STEP_TEXT: Record<AdStep, string> = {
	confirming: "Ad finished. Waiting for the ad company to confirm it.",
	consent: "Answer the question about ads to go on.",
	loading: "Looking for an ad.",
	playing: "Watch the ad to the end.",
};

const OUTCOME_TEXT: Record<AdOutcome, string> = {
	banned: "No gems for this ad: your account is banned.",
	expired: "No gems for this ad: it was confirmed too late.",
	limit: `No gems for this ad: you already had ${REWARDED_ADS_PER_DAY} today.`,
	paid: `You got ${REWARDED_AD_GEMS} gems.`,
	playing: "No gems for this ad: you were on a server while it played.",
	waiting:
		"The ad company has not confirmed this ad yet. If you watched it to the end, your gems come as soon as it does.",
};

const blockText = (blocked: RewardedAdsBlock) =>
	REWARDED_ADS_ERRORS[REWARDED_ADS_BLOCK_ERRORS[blocked]].message;

/** The button, and what the last ad paid, which stays with no ad left today. */
function WatchPanel({
	blocked,
	consentUrl,
}: {
	blocked: boolean;
	consentUrl: string;
}) {
	const { step, watch } = useWatchAd();
	return (
		<>
			{blocked && !watch.isPending ? null : (
				<Button
					busy={watch.isPending}
					onClick={() => watch.mutate(consentUrl)}
					size="lg"
				>
					<PlayIcon />
					Watch an ad
				</Button>
			)}
			<p aria-live="polite" className="text-sm empty:hidden" role="status">
				{watch.isPending ? STEP_TEXT[step] : null}
				{watch.isSuccess ? (
					<CurrencyText>{OUTCOME_TEXT[watch.data]}</CurrencyText>
				) : null}
				{watch.isError ? adErrorText(watch.error) : null}
			</p>
		</>
	);
}

/** Ads play in the browser, not in the launcher's window. */
function BrowserLink() {
	return (
		<>
			<a
				className={buttonVariants({ size: "lg" })}
				href={browserAddress(ENV.NEXT_PUBLIC_APP_URL, path)}
				rel="noreferrer"
				target="_blank"
			>
				<ExternalLinkIcon />
				Watch an ad
			</a>
			<p className="text-muted-foreground text-sm">
				This page opens in your browser. Sign in there with the same Steam
				account.
			</p>
		</>
	);
}

function WatchAdsBody({ launcher }: { launcher: boolean }) {
	const { data, error, refetch } = useRewardedAds();
	if (error && !data) {
		return (
			<QueryError
				error={error}
				onRetry={() => refetch()}
				title="Couldn't load your ads"
			/>
		);
	}
	if (!data) {
		return <Skeleton className="h-56 w-full max-w-xl rounded-xl" />;
	}
	const { blocked, consentUrl, paidToday } = data;
	return (
		<Card className="max-w-xl">
			<CardHeader>
				<CardTitle>
					<CurrencyAmount amount={REWARDED_AD_GEMS} currency="gems" /> for each
					ad
				</CardTitle>
				<CardDescription>
					{paidToday} of {REWARDED_ADS_PER_DAY} ads today. The count starts
					again at 00:00 UTC.
				</CardDescription>
			</CardHeader>
			<CardContent className="flex flex-col items-start gap-3">
				{launcher && !blocked ? <BrowserLink /> : null}
				{launcher ? null : (
					<WatchPanel blocked={blocked !== null} consentUrl={consentUrl} />
				)}
				{blocked ? <p className="text-sm">{blockText(blocked)}</p> : null}
				<p className="text-muted-foreground text-sm">
					Watch the ad to the end, and stay off our servers until it is
					confirmed. The ads come from ayeT-Studios.{" "}
					<Link className="underline" href="/privacy#services">
						What they receive
					</Link>
				</p>
			</CardContent>
		</Card>
	);
}

/** /bank/ads (#678): gems for watching an ad. */
export function WatchAdsView({ launcher }: { launcher: boolean }) {
	const { data: me } = useMe();
	useOwnDocument(path, Boolean(me) && !launcher);
	return (
		<PageContainer>
			<PageHeader description={description} title={title} />
			{me ? (
				<WatchAdsBody launcher={launcher} />
			) : (
				<SignInRequired
					callbackURL={path}
					description="Sign in with Steam to watch ads for gems."
				/>
			)}
		</PageContainer>
	);
}
