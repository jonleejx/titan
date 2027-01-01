"use client";

// "Uploaded missions" under the mission pools (titantf/titan#690): the files
// staff sent, and the way to take one out again. Not there without an upload.
import type { ListedMission } from "@hype/contracts/staff-mission-pools";
import { missionUploadPath } from "@hype/contracts/staff-mission-uploads";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { PanelTitle } from "@/components/admin/kit/surface";
import { ConfirmButton } from "@/components/core/confirm-button";
import { api, errorMessage } from "@/lib/api-client";
import { countLabel } from "@/lib/format";
import { toast } from "@/lib/toast";

import { poolCatalogQuery } from "../map-pools/pool-queries";
import { missionListQuery } from "./mission-queries";
import { missionDetail } from "./mission-words";

function UploadedMission({
	canEdit,
	mission,
}: {
	canEdit: boolean;
	mission: ListedMission;
}) {
	const queryClient = useQueryClient();
	const remove = useMutation({
		mutationFn: () => api.delete<{ ok: true }>(missionUploadPath(mission.name)),
		onError: (error) =>
			toast.error(errorMessage(error, "Could not remove the mission")),
		onSuccess: () => {
			toast.success(`Removed ${mission.name}`);
			for (const { queryKey } of [missionListQuery, poolCatalogQuery]) {
				queryClient.invalidateQueries({ queryKey });
			}
		},
	});
	return (
		<li className="flex items-center gap-3 rounded-xl bg-card p-4">
			<div className="min-w-0 flex-1 text-sm">
				<p className="break-words font-medium">{mission.label}</p>
				<p className="break-words text-muted-foreground tabular-nums">
					{missionDetail(mission)}
				</p>
				<p className="break-all text-muted-foreground text-xs">
					{mission.name}
				</p>
			</div>
			{canEdit ? (
				<ConfirmButton
					busy={remove.isPending}
					className="h-11 md:h-9"
					confirmLabel="Remove mission"
					description="Its file is deleted for good. Take it out of every mission pool first. To have it back, upload the file again."
					destructive
					label={`Remove ${mission.name}`}
					onConfirm={() => remove.mutate()}
					title={`Remove ${mission.label}?`}
				>
					Remove
				</ConfirmButton>
			) : null}
		</li>
	);
}

/** The missions staff uploaded; nothing while there are none. */
export function UploadedMissions({ canEdit }: { canEdit: boolean }) {
	const { data } = useQuery(missionListQuery);
	const uploaded = (data?.items ?? []).filter(
		({ source }) => source === "upload"
	);
	if (uploaded.length === 0) {
		return null;
	}
	return (
		<section aria-label="Uploaded missions" className="space-y-3">
			<PanelTitle
				hint="Mission files that staff uploaded. The pools say where they play."
				title={countLabel(uploaded.length, "uploaded mission")}
			/>
			<ul className="space-y-2">
				{uploaded.map((mission) => (
					<UploadedMission
						canEdit={canEdit}
						key={mission.name}
						mission={mission}
					/>
				))}
			</ul>
		</section>
	);
}
