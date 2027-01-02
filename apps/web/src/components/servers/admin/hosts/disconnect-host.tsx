"use client";

import { useMutation } from "@tanstack/react-query";
import { UnplugIcon } from "lucide-react";

import { ConfirmButton } from "@/components/core/confirm-button";
import { api, errorMessage } from "@/lib/api-client";
import { toast } from "@/lib/toast";

import { hostApi, useRefreshHost } from "./host-queries";

/** Takes a server's machine out of Alchemy; the machine stays as it is. */
export function DisconnectHost({ id, name }: { id: string; name: string }) {
	const refresh = useRefreshHost(id);
	const disconnect = useMutation({
		mutationFn: () => api.delete(hostApi(id, "/connection")),
		onError: (error) =>
			toast.error(errorMessage(error, "Could not disconnect the server")),
		onSettled: () => refresh(),
		onSuccess: () => {
			toast.success(`${name} is disconnected`);
		},
	});
	return (
		<ConfirmButton
			busy={disconnect.isPending}
			confirmLabel="Disconnect"
			description="The game keeps running and every file stays. The console, files and backups here stop working, and connecting again needs a new token on the machine."
			destructive
			onConfirm={() => disconnect.mutate()}
			title={`Disconnect ${name}?`}
		>
			<UnplugIcon />
			Disconnect
		</ConfirmButton>
	);
}
