import type { ServerPurchase } from "@hype/contracts/sponsored-server-shop";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PurchaseView } from "@/components/servers/sponsored/shop/purchase-view";
import { BackLink } from "@/components/site/back-link";
import { PageContainer } from "@/components/site/page-header";
import { SignInRequired } from "@/components/site/sign-in-required";
import { load } from "@/components/support/server-api";
import { NOINDEX } from "@/lib/seo";

export const metadata: Metadata = { ...NOINDEX, title: "Your server order" };

export default async function ServerPurchasePage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ paid?: string }>;
}) {
	const [{ id }, { paid }] = await Promise.all([params, searchParams]);
	const res = await load<ServerPurchase>(
		`/api/servers/sponsored/purchases/${encodeURIComponent(id)}`
	);
	if (!res.ok && res.status === 404) {
		notFound();
	}
	return (
		<PageContainer className="max-w-3xl">
			<BackLink className="mb-3" href="/servers/sponsored/servers">
				My servers
			</BackLink>
			{res.ok ? (
				<PurchaseView initial={res.data} isBack={paid !== undefined} />
			) : (
				<SignInRequired description="Sign in with Steam to see this order." />
			)}
		</PageContainer>
	);
}
