import type { ServerShop } from "@hype/contracts/sponsored-server-shop";
import type { StartupMeta } from "@hype/contracts/support";
import type { Metadata } from "next";
import { BuyForm } from "@/components/servers/sponsored/shop/buy-form";
import { PageContainer, PageHeader } from "@/components/site/page-header";
import { SignInRequired } from "@/components/site/sign-in-required";
import { OrderForm } from "@/components/support/order-form";
import { SupportTabs } from "@/components/support/support-tabs";
import { apiGet } from "@/lib/api";
import { pageMetadata } from "@/lib/seo";
import { getMe } from "@/lib/session";

export const metadata: Metadata = pageMetadata({
	description:
		"Order a TF2 server of your own, hosted by Titan: pick the size, the place and the plan. It is set up once the first invoice is paid.",
	// Signed out it only asks for a sign-in.
	noindex: true,
	path: "/servers/sponsored/order",
	title: "Order a sponsored server",
});

/** `?by=staff`: a server that staff set up, also while servers are for sale. */
export default async function OrderPage({
	searchParams,
}: {
	searchParams: Promise<{ by?: string }>;
}) {
	const [{ by }, shop, meta, me] = await Promise.all([
		searchParams,
		// Closed or unreachable: the order form takes requests, as before.
		apiGet<ServerShop>("/api/servers/sponsored/shop").catch(() => null),
		// Live prices (#672); null when Alchemy's catalog cannot be read.
		apiGet<StartupMeta>("/api/support/startups/meta").catch(() => null),
		getMe(),
	]);
	const buying = shop?.open && by !== "staff" ? shop : null;
	return (
		<PageContainer className="max-w-3xl">
			<SupportTabs />
			<PageHeader
				description={
					buying
						? "Pick it, pay, and it is set up by itself within minutes."
						: "Tell us what to host and where. We'll set it up once the first invoice is paid."
				}
				title="Order a server"
			/>
			{me ? (
				<OrderBody buying={buying} meta={meta} userId={me.user.id} />
			) : (
				<SignInRequired description="Sign in with Steam to order a sponsored server." />
			)}
		</PageContainer>
	);
}

function OrderBody({
	buying,
	meta,
	userId,
}: {
	/** What is for sale now; null for a server that staff set up. */
	buying: ServerShop | null;
	meta: StartupMeta | null;
	userId: string;
}) {
	if (buying) {
		return <BuyForm shop={buying} userId={userId} />;
	}
	if (meta) {
		return <OrderForm meta={meta} userId={userId} />;
	}
	return (
		<p className="text-muted-foreground text-sm">
			Prices are not available right now. Please try again in a few minutes.
		</p>
	);
}
