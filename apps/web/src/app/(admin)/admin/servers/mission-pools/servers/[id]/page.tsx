import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { isObjectId } from "@/components/admin/items/item-pages";
import { requireAdminRole } from "@/components/admin/require-role";
import { MissionServerPage } from "@/components/servers/admin/mission-pools/mission-server-page";

export const metadata: Metadata = { title: "Game server · Mission pools" };

/** What one game server plays. Mods and up, like the API. */
export default async function Page({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	await requireAdminRole("mod", `/admin/servers/mission-pools/servers/${id}`);
	if (!isObjectId(id)) {
		notFound();
	}
	return <MissionServerPage id={id} />;
}
