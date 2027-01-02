"use client";

import type { InventoryRow } from "@hype/contracts/inventory";
import { shownColourSpec } from "@hype/contracts/item-paint";
import type { NameSlot } from "@hype/contracts/name-tags";
import { isTitleItemType } from "@hype/contracts/player-titles";
import { TITLE_SIZE_NORMAL } from "@hype/contracts/title-size";
import { ArrowDownIcon } from "lucide-react";

import { useOwnedWearables } from "@/components/inventory/use-loadout";
import { SizedTitle } from "@/components/title-size/sized-title";
import { useMe } from "@/hooks/use-me";

import { shownWords } from "./paint-look";
import { PaintedText } from "./paint-swatch";
import { tagSideOf } from "./tag-side";

/** TF2's chat: the panel, a BLU name and the cream message text. */
const PANEL = "#1a1612";
const BLU_NAME = "#99ccff";
const CHAT_TEXT = "#fbeccb";
const CAPTION = "#a59a86";

function ChatLine({
	caption,
	name,
	side,
	spec,
	words,
}: {
	caption: string;
	name: string;
	side: NameSlot;
	spec: string;
	words: string;
}) {
	const painted = (
		<PaintedText className="font-semibold" spec={spec}>
			{words}
		</PaintedText>
	);
	return (
		<div className="grid gap-0.5">
			<span
				className="font-medium text-[0.65rem] uppercase tracking-wider"
				style={{ color: CAPTION }}
			>
				{caption}
			</span>
			<p
				className="truncate text-[0.95rem] leading-snug"
				style={{ color: CHAT_TEXT }}
			>
				{side === "front" ? <>{painted} </> : null}
				<span className="font-semibold" style={{ color: BLU_NAME }}>
					{name}
				</span>
				{side === "back" ? <> {painted}</> : null}
				<span> : gg</span>
			</p>
		</div>
	);
}

/** A name tag in the game's chat, on the side of the name it is worn on. */
function TagPreview({ row, spec }: { row: InventoryRow; spec: string }) {
	const { data: me } = useMe();
	const wearables = useOwnedWearables();
	const worn = wearables?.items.get(row.itemId)?.worn ?? [];
	const line = {
		name: me?.user.name || "You",
		side: tagSideOf(
			row.name,
			worn
				.filter(({ preset }) => preset === wearables?.activePreset)
				.map(({ slot }) => slot)
		),
		words: shownWords(row.name),
	};
	return (
		<div
			className="grid gap-2 rounded-lg p-3 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]"
			style={{ backgroundColor: PANEL }}
		>
			<ChatLine caption="Now" spec={shownColourSpec(row)} {...line} />
			<ArrowDownIcon
				aria-hidden
				className="size-3.5"
				style={{ color: CAPTION }}
			/>
			<ChatLine caption="Painted" spec={spec} {...line} />
		</div>
	);
}

/** A title above the player's own character: the game never shows one in chat. */
function TitlePreview({ row, spec }: { row: InventoryRow; spec: string }) {
	const sides = [
		{ caption: "Now", shown: shownColourSpec(row) },
		{ caption: "Painted", shown: spec },
	];
	return (
		<div className="grid grid-cols-2 gap-2">
			{sides.map(({ caption, shown }) => (
				<div className="grid min-w-0 gap-1.5" key={caption}>
					<span className="text-center text-muted-foreground text-xs">
						{caption}
					</span>
					<SizedTitle
						percent={row.titleSize?.percent ?? TITLE_SIZE_NORMAL}
						spec={shown}
						words={shownWords(row.name)}
					/>
				</div>
			))}
		</div>
	);
}

/**
 * The live preview of a paint (#1357): the chosen name tag or title where the
 * game shows it, now and painted. A name tag stands beside the player's name
 * in chat, a title floats over their head (#6958).
 */
export function PaintPreview({
	row,
	spec,
}: {
	/** The copy being painted. */
	row: InventoryRow;
	/** The paint it gets. */
	spec: string;
}) {
	return isTitleItemType(row.type) ? (
		<TitlePreview row={row} spec={spec} />
	) : (
		<TagPreview row={row} spec={spec} />
	);
}
