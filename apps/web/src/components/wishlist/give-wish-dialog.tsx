"use client";

import { TRADE_MESSAGE_MAX } from "@hype/contracts/market-limits";
// "Give yours" on somebody's wishlist (#4987): a spare copy of the viewer goes
// into a trade offer that asks for nothing back.
import type { WishMine } from "@hype/contracts/wishlist";
import { Button } from "@hype/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
} from "@hype/ui/components/dialog";
import { Label } from "@hype/ui/components/label";
import { Textarea } from "@hype/ui/components/textarea";
import { ArrowLeftRightIcon } from "lucide-react";
import { useId, useState } from "react";

import { useInvalidateCommerce } from "@/components/commerce/hooks";
import {
	EMPTY_DRAFT,
	sendOfferBody,
} from "@/components/market/offer-builder/offer-draft";
import { sendOfferRequest } from "@/components/market/offer-source";
import type { SendOfferBody } from "@/components/market/types";
import { useMarketAction } from "@/components/market/use-market-action";

import type { WishOption, WishPlayer } from "./wish-list";
import { WishWindowTop } from "./wish-window";

const copiesLine = (spare: number, name: string) =>
	spare === 1
		? `You have 1 to spare. It goes to ${name} for free.`
		: `You have ${spare} to spare. One of them goes to ${name} for free.`;

export function GiveWishDialog({
	mine,
	onClose,
	onTrade,
	player,
	wish,
}: {
	mine: WishMine;
	onClose: () => void;
	/** Ask for something back: the full offer window. */
	onTrade: () => void;
	player: WishPlayer;
	wish: WishOption;
}) {
	const [message, setMessage] = useState("");
	const id = useId();
	const invalidate = useInvalidateCommerce();
	const send = useMarketAction(
		(body: SendOfferBody, { idempotencyKey }) =>
			sendOfferRequest(body, idempotencyKey),
		{
			onSuccess: () => {
				onClose();
				invalidate();
			},
			success: () =>
				`Offer sent. ${player.name} has to accept it before anything moves.`,
		}
	);
	return (
		<Dialog onOpenChange={(open) => (open ? undefined : onClose())} open>
			<DialogContent>
				<WishWindowTop item={wish.item} player={player} title="Give yours" />
				<p className="text-muted-foreground text-sm">
					{copiesLine(mine.spare, player.name)}
				</p>
				<div className="space-y-1.5">
					<Label htmlFor={id}>Message</Label>
					<Textarea
						id={id}
						maxLength={TRADE_MESSAGE_MAX}
						onChange={(event) => setMessage(event.target.value)}
						placeholder="Optional"
						rows={2}
						value={message}
					/>
				</div>
				<DialogFooter>
					{mine.canTrade ? (
						<Button
							className="max-md:h-11"
							disabled={send.isPending}
							onClick={onTrade}
							variant="secondary"
						>
							<ArrowLeftRightIcon />
							Trade it instead
						</Button>
					) : null}
					<Button
						busy={send.isPending}
						className="max-md:h-11"
						onClick={() =>
							send.mutate(
								sendOfferBody(
									{
										...EMPTY_DRAFT,
										mine: { ...EMPTY_DRAFT.mine, items: [mine.copyId] },
									},
									message,
									player.id,
									"",
									true
								)
							)
						}
					>
						Send offer
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
