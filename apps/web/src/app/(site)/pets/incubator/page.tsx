import type { PetIncubatorResponse } from "@hype/contracts/pets/incubator-api";
import type { Metadata } from "next";

import { IncubatorView } from "@/components/pets/incubator/incubator-view";
import { PageContainer, PageHeader } from "@/components/site/page-header";
import { SignInRequired } from "@/components/site/sign-in-required";
import { apiGet } from "@/lib/api";
import { NOINDEX, pageMetadata } from "@/lib/seo";
import { getMe } from "@/lib/session";

const DESCRIPTION =
	"Special eggs take their time. Wait for them, or finish their contract.";

export const metadata: Metadata = {
	...pageMetadata({
		description: DESCRIPTION,
		path: "/pets/incubator",
		title: "Incubator",
	}),
	...NOINDEX,
};

/** The eggs that do not hatch at once (#5430), a tab of the Petdex (#3608). */
export default async function PetIncubatorPage() {
	const me = await getMe();
	const header = <PageHeader description={DESCRIPTION} title="Incubator" />;
	if (!me) {
		return (
			<PageContainer>
				{header}
				<SignInRequired
					callbackURL="/pets/incubator"
					description="Sign in to see your eggs."
				/>
			</PageContainer>
		);
	}
	// A failure leaves it to the client, which offers to try again.
	const initial = await apiGet<PetIncubatorResponse>(
		"/api/pets/incubator"
	).catch(() => undefined);
	return (
		<PageContainer>
			{header}
			<IncubatorView initial={initial} />
		</PageContainer>
	);
}
