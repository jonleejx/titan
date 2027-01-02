"use client";

import type { HostConnected } from "@hype/contracts/staff-server-connect";
import type { ServerHost } from "@hype/contracts/staff-server-hosts";
import { Button } from "@hype/ui/components/button";
import { Dialog, DialogContent } from "@hype/ui/components/dialog";
import { PlugZapIcon } from "lucide-react";
import { useState } from "react";

import { useAskBeforeClose } from "@/components/core/ask-before-close";

import { ConnectForm } from "./connect-form";
import { ConnectToken } from "./connect-token";
import { useRefreshHost } from "./host-queries";

/** What the form leaves for the window with the agent's settings. */
export interface Connection {
	connected: HostConnected;
	gameFolder: string;
	unit: string;
}

/**
 * Connects a server's machine to Alchemy: a short form, then the settings of
 * its agent. The page reads the server again only once that window is closed:
 * it takes this one off the page, and the token is shown only once.
 */
export function ConnectHost({ host }: { host: ServerHost }) {
	const refresh = useRefreshHost(host.id);
	const [open, setOpen] = useState(false);
	const [made, setMade] = useState<Connection | null>(null);
	const close = () => {
		setOpen(false);
		if (made) {
			setMade(null);
			refresh();
		}
	};
	const ask = useAskBeforeClose({
		always: made !== null,
		confirmLabel: made ? "Close" : "Leave",
		description: made
			? "The settings hold the token of the machine's agent. They are not shown again."
			: "What you typed is not kept.",
		onOpenChange: (next) => {
			if (!next) {
				close();
			}
		},
		title: made ? "Did you copy the settings?" : "Leave without connecting?",
	});
	return (
		<>
			<Button onClick={() => setOpen(true)}>
				<PlugZapIcon data-icon="inline-start" />
				Connect
			</Button>
			<Dialog onOpenChange={ask.onOpenChange} open={open}>
				<DialogContent className="sm:max-w-lg" {...ask.inside}>
					{made ? (
						<ConnectToken connection={made} name={host.name} onClose={close} />
					) : (
						<ConnectForm host={host} onClose={close} onConnected={setMade} />
					)}
					{ask.question}
				</DialogContent>
			</Dialog>
		</>
	);
}
