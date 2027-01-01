"use client";

import type {
	PluginUploadDetail,
	PluginUploadOptions,
	PluginUploadTargets,
} from "@hype/contracts/staff-plugin-uploads";
import { Button } from "@hype/ui/components/button";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { Panel, PanelTitle } from "@/components/admin/kit/surface";
import { ConfirmButton } from "@/components/core/confirm-button";

import { LeaveGuard } from "../leave-guard";
import { LoadError, SkeletonRows } from "../staff-list-parts";
import { StartAgain } from "./start-again";
import { TargetPicker } from "./target-picker";
import {
	draftIsOld,
	openDraft,
	pickTargets,
	type TargetsDraft,
	targetsChange,
} from "./upload-model";
import { uploadsQuery } from "./upload-queries";

interface TargetsPanelProps {
	busy: boolean;
	canAdmin: boolean;
	/** `seen` is the revision the choice started from. */
	onSave: (
		targets: PluginUploadTargets,
		seen: number,
		onSaved: () => void
	) => void;
	upload: PluginUploadDetail;
}

/** Which servers, templates and game modes get the plugin. Saved on its own. */
export function UploadTargetsPanel(props: TargetsPanelProps) {
	return props.upload.sponsored ? (
		<Panel aria-label="Where it runs">
			<PanelTitle
				hint="A sponsor uploaded it for their server. It runs only there, and leaves when they no longer sponsor it."
				title="Where it runs"
			/>
		</Panel>
	) : (
		<TargetsPanel {...props} />
	);
}

function panelHint(canAdmin: boolean, removed: boolean, old: boolean): string {
	if (!canAdmin) {
		return "Only admins can change this.";
	}
	if (removed) {
		return "Put the plugin back to change this.";
	}
	return old
		? "This plugin has changed. Start again below."
		: "Tick or clear, then save.";
}

/** What the choice does, with Save and Discard. */
function SaveChoice({
	busy,
	onDiscard,
	onSave,
	options,
	targets,
	upload,
}: {
	busy: boolean;
	onDiscard: () => void;
	onSave: () => void;
	options: PluginUploadOptions;
	targets: PluginUploadTargets;
	upload: PluginUploadDetail;
}) {
	const text = targetsChange(upload.targets, targets, options);
	return (
		<div className="mt-4 space-y-3">
			<p className="text-sm" role="status">
				{text}
			</p>
			<div className="flex flex-wrap gap-2">
				<Button busy={busy} onClick={onDiscard} variant="outline">
					Discard
				</Button>
				<ConfirmButton
					busy={busy}
					confirmLabel="Save servers"
					description={text}
					onConfirm={onSave}
					size="default"
					title={`Change where ${upload.name} runs?`}
					variant="default"
				>
					Save servers
				</ConfirmButton>
			</div>
		</div>
	);
}

function TargetsPanel({ busy, canAdmin, onSave, upload }: TargetsPanelProps) {
	const list = useQuery(uploadsQuery);
	/** What was picked here and is not saved yet. */
	const [picked, setPicked] = useState<TargetsDraft | null>(null);
	const options = list.data?.options;
	const draft = openDraft(picked, upload);
	const targets = draft?.targets ?? upload.targets;
	const seen = draft?.seen;
	const old = draftIsOld(draft, upload);
	const discard = () => setPicked(null);
	const locked = busy || upload.removed || !canAdmin;
	return (
		<Panel aria-label="Where it runs">
			<PanelTitle
				hint={panelHint(canAdmin, upload.removed, old)}
				title="Where it runs"
			/>
			<div className="mt-3">
				{options ? (
					<TargetPicker
						disabled={locked || old}
						onChange={(next) => setPicked(pickTargets(draft, upload, next))}
						options={options}
						targets={targets}
					/>
				) : null}
				{!options && list.error ? (
					<LoadError
						error={list.error}
						onRetry={() => list.refetch()}
						title="Could not load the servers"
					/>
				) : null}
				{options || list.error ? null : (
					<SkeletonRows className="h-10 rounded-lg" count={4} />
				)}
			</div>
			{old ? <StartAgain busy={busy} onStart={discard} /> : null}
			{seen && options && !old ? (
				<SaveChoice
					busy={busy}
					onDiscard={discard}
					onSave={() => onSave(targets, seen.revision, discard)}
					options={options}
					targets={targets}
					upload={upload}
				/>
			) : null}
			<LeaveGuard
				description="Your choice of where it runs is not saved and is lost."
				dirty={draft !== null && canAdmin}
			/>
		</Panel>
	);
}
