import type { Metadata } from "next";

import { StaffPage } from "@/components/admin/kit/surface";
import { requireAdminRole } from "@/components/admin/require-role";
import { BoughtServers } from "@/components/admin/sponsorships/bought-servers/bought-servers";

export const metadata: Metadata = { title: "Bought servers" };

/** Servers players bought on the order page (admin+, #672). */
export default async function BoughtServersPage() {
	await requireAdminRole("admin", "/admin/sponsorships/servers");
	return (
		<StaffPage
			description="Servers that players bought on the order page: who pays, until when, and how the setup went."
			title="Bought servers"
		>
			<BoughtServers />
		</StaffPage>
	);
}
