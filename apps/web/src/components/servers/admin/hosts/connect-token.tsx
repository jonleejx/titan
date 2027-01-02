"use client";

import { agentSettings } from "@hype/contracts/staff-server-connect";
import { Button } from "@hype/ui/components/button";
import {
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@hype/ui/components/dialog";

import { CopyButton } from "@/components/core/copy-button";

import type { Connection } from "./connect-host";

/** The settings of the machine's agent, with its token: shown this once. */
export function ConnectToken({
	connection: { connected, gameFolder, unit },
	name,
	onClose,
}: {
	connection: Connection;
	name: string;
	onClose: () => void;
}) {
	const settings = agentSettings(connected, { gameFolder, unit });
	return (
		<div className="min-w-0 space-y-4">
			<DialogHeader>
				<DialogTitle>{name} is connected</DialogTitle>
				<DialogDescription>
					Put these settings in the Alchemy agent on the machine and start it.
					They hold its token and are shown only now.
				</DialogDescription>
			</DialogHeader>
			<div className="relative rounded-lg bg-tint">
				<pre className="overflow-x-auto p-3 pr-12 text-xs leading-relaxed">
					{settings}
				</pre>
				<CopyButton
					className="absolute top-1.5 right-1.5"
					label="Copy the settings"
					value={settings}
				/>
			</div>
			<p className="text-muted-foreground text-sm">
				The status shows here once the agent runs. Console commands also need
				its console pipe (AGENT_SYSTEMD_CONSOLE).
			</p>
			<DialogFooter>
				<Button onClick={onClose} type="button">
					I have them
				</Button>
			</DialogFooter>
		</div>
	);
}
