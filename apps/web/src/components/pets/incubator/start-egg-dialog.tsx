"use client";

import type { InventoryRow } from "@hype/contracts/inventory";
import { Button } from "@hype/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@hype/ui/components/dialog";
import { EggIcon } from "lucide-react";

import { EggOdds } from "../egg-odds";
import { usePetOdds } from "../pet-api";
import { useStartEgg } from "./incubator-api";

/**
 * A special egg before it is started (#5430): what it asks, the pets and the
 * odds. Without an `eggId` the player has none, and only reads about it.
 */
export function StartEggDialog({
	egg,
	eggId,
	onOpenChange,
	onStarted,
	open,
	taken = false,
}: {
	egg: Pick<InventoryRow, "function" | "name">;
	eggId: string | null;
	onOpenChange: (open: boolean) => void;
	onStarted?: () => void;
	open: boolean;
	/** Another egg of this kind is in its place. */
	taken?: boolean;
}) {
	const odds = usePetOdds(open, egg.function);
	const start = useStartEgg(() => {
		onOpenChange(false);
		onStarted?.();
	});
	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<DialogContent className="sm:max-w-lg">
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2">
						<EggIcon aria-hidden className="size-5" />
						{egg.name}
					</DialogTitle>
					<DialogDescription>
						{eggId
							? "You can't trade or sell it once it is started. You can take it back, but then it starts from nothing."
							: "You find it while you play on our servers."}
					</DialogDescription>
				</DialogHeader>
				<EggOdds enabled={open} fn={egg.function} />
				<DialogFooter>
					<Button onClick={() => onOpenChange(false)} variant="outline">
						{eggId ? "Cancel" : "Close"}
					</Button>
					{eggId ? (
						<Button
							busy={start.isPending}
							disabled={!odds.data || taken}
							onClick={() => start.mutate({ eggId })}
						>
							<EggIcon />
							{taken ? "Place taken" : "Start"}
						</Button>
					) : null}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
