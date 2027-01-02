import type { DrawnEffect } from "@hype/contracts/drawn-effects";

import type { Frame } from "@/components/worn-look/fx-frame";

/** What render-unusual-art-page.ts puts on its window for the script. */
export interface StillPage {
	ready?: boolean;
	/** The still of the effect; null when it draws nothing. */
	still: (wanted: {
		/** TF2's number of it, or the name of one we drew ourselves. */
		effect: DrawnEffect | number;
		height: number;
		/** Seconds after the moment an avatar starts it at; for TF2's own. */
		later: number;
		quality: number;
		width: number;
	}) => Promise<{
		/** Its own frame, or null when the usual one is right. */
		frame: Frame | null;
		/** A webp, base64. */
		picture: string;
	} | null>;
}
