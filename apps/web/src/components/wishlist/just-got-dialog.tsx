"use client";

// Two friends pay for the same wish at once (#4987): the second one reads
// this before anything is charged.
import { Button } from "@hype/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@hype/ui/components/dialog";

import type { WishOption, WishPlayer } from "./wish-list";
import { WishPicture } from "./wish-window";

export function JustGotDialog({
	onClose,
	player,
	wish,
}: {
	onClose: () => void;
	player: WishPlayer;
	wish: WishOption;
}) {
	return (
		<Dialog onOpenChange={(open) => (open ? undefined : onClose())} open>
			<DialogContent>
				<div className="flex items-center gap-4">
					<WishPicture item={wish.item} />
					<DialogHeader className="min-w-0 flex-1 text-left">
						<DialogTitle className="break-words font-display font-extrabold text-xl uppercase leading-tight">
							{player.name} just got this
						</DialogTitle>
						<DialogDescription>
							Somebody was faster. You were not charged.
						</DialogDescription>
					</DialogHeader>
				</div>
				<Button className="w-full max-md:h-11" onClick={onClose}>
					See the rest of the list
				</Button>
			</DialogContent>
		</Dialog>
	);
}
