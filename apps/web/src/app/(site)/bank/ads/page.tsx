import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";

import { WatchAdsView } from "@/components/rewarded-ads/watch-ads-view";
import { bankSeo } from "@/config/bank-pages";
import { getFeatureFlags } from "@/lib/feature-flags";
import { inLauncher } from "@/lib/launcher-shell";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata(bankSeo("ads"));

/**
 * /bank/ads (#678): gems for watching an ad. The flag reads as on only while
 * the ad settings are in place, so without them there is no page either.
 */
export default async function WatchAdsPage() {
	const [{ rewardedAds: open }, jar] = await Promise.all([
		getFeatureFlags(),
		cookies(),
	]);
	if (!open) {
		notFound();
	}
	return <WatchAdsView launcher={inLauncher(jar)} />;
}
