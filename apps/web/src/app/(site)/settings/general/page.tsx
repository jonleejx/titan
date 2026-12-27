import type { Metadata } from "next";

import type { SettingsResponse } from "@/components/core/types";
import { apiGet } from "@/lib/api";

import { GeneralSettings } from "./general-settings";

export const metadata: Metadata = { title: "General settings" };

/**
 * The settings are in the first HTML, so a slow phone shows them before the
 * page's scripts run (#3115). They are private: `apiGet` reads them as the
 * viewer and is never cached. When it fails, the page reads them itself.
 */
export default async function GeneralSettingsPage() {
	const settings = await apiGet<SettingsResponse>("/api/core/settings").catch(
		() => undefined
	);
	return <GeneralSettings initial={settings} />;
}
