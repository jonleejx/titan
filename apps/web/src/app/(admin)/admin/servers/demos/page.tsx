import { DEMO_KEEP_DAYS } from "@hype/contracts/server-demos";
import type { Metadata } from "next";

import { AdminShell } from "@/components/servers/admin/admin-shell";
import { DemosPanel } from "@/components/servers/admin/demos-panel";

export const metadata: Metadata = { title: "Match recordings" };

export default async function Page() {
	return (
		<AdminShell
			description={`What happened on our servers, to check a report. Deleted after ${DEMO_KEEP_DAYS} days.`}
			minRole="mod"
			title="Match recordings"
		>
			<DemosPanel />
		</AdminShell>
	);
}
