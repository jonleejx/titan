"use client";

// The /plus "Custom tag" options for a Titan+ member: the tag is the real one
// (#1166). It starts from the saved Custom Title, the one `!tag` changes in
// game, and Save writes it back there, so the game and the website always
// show the same tag. Without Titan+ the options stay a preview.
import type { PlayerSettingsPatch } from "@hype/contracts/player-settings";
import { Button } from "@hype/ui/components/button";
import { useEffect, useRef } from "react";

import {
	usePlayerSettings,
	useSavePlayerSettings,
} from "@/components/core/use-player-settings";
import { isColour } from "@/lib/hex-colour";
import { toast } from "@/lib/toast";

export interface TagLook {
	tag: string;
	tagColor: string;
}

/** A tag and its colour as one text, to compare them. */
export const tagKey = ({ tag, tagColor }: TagLook) =>
	`${tag.trim()}\u0000${tagColor}`;

/**
 * The saved tag goes on the stage when it first loads and when it changed
 * elsewhere. What is being saved from here shows as saved at once and falls
 * back to the old tag when that fails (use-player-settings.ts): both leave the
 * typed text alone (#6867).
 */
export const loadsSaved = (
	saved: string,
	/** The saved tag known before; null before the first. */
	seen: string | null,
	/** What the boxes hold now. */
	typed: string
) => seen === null || (saved !== seen && saved !== typed);

/**
 * Save for the tag on the stage. `onLoad` (stable) gets the saved tag when it
 * first loads and whenever it changes elsewhere (in game, another tab).
 */
export function PlusTagSave({
	look,
	onLoad,
}: {
	look: TagLook;
	onLoad: (look: TagLook) => void;
}) {
	const settings = usePlayerSettings({ onFocus: true });
	const save = useSavePlayerSettings();
	const values = settings.data?.values;
	const saved: TagLook | null = values
		? { tag: values.customTitle, tagColor: values.customTitleColor }
		: null;
	const seen = useRef<string | null>(null);
	const savedKey = saved ? `${saved.tag}\u0000${saved.tagColor}` : null;
	const typed = useRef("");
	typed.current = tagKey(look);

	useEffect(() => {
		if (
			savedKey === null ||
			!loadsSaved(savedKey, seen.current, typed.current)
		) {
			return;
		}
		seen.current = savedKey;
		const [tag = "", tagColor = ""] = savedKey.split("\u0000");
		onLoad({ tag, tagColor });
	}, [onLoad, savedKey]);

	if (!(settings.data && saved)) {
		return null;
	}
	if (settings.data.lockedSettings.includes("customTitle")) {
		return null;
	}
	const tag = look.tag.trim();
	const patch: PlayerSettingsPatch = {};
	if (tag !== saved.tag) {
		patch.customTitle = tag;
	}
	if (look.tagColor !== saved.tagColor) {
		patch.customTitleColor = look.tagColor;
	}
	const changed = Object.keys(patch).length > 0;
	const valid = isColour(look.tagColor);
	const sent = tagKey(look);

	return (
		<div className="flex flex-wrap items-center justify-between gap-3">
			<p className="text-muted-foreground text-xs">
				{changed
					? "Not saved yet. Saving changes your tag in game too."
					: "Your saved tag, the same one !tag changes in game."}
			</p>
			<Button
				busy={save.isPending}
				disabled={!(changed && valid)}
				onClick={() =>
					save.mutate(patch, {
						onSuccess: () => {
							seen.current = sent;
							toast.success("Tag saved for the game too");
						},
					})
				}
				size="sm"
				type="button"
			>
				{save.isPending ? "Saving…" : "Save tag"}
			</Button>
		</div>
	);
}
