// Which part of the world the picture of an Unusual effect shows, for the few
// that the usual frame cuts off or makes tiny (#2816). Its still, its film and
// the effect itself all show this, so nothing jumps when one follows the other.
// apps/web/scripts/unusual-art finds the frames when it draws the stills.
import type { DrawnEffect } from "@hype/contracts/drawn-effects";

import type { Frame } from "@/components/worn-look/fx-frame";
import FRAMES from "./unusual-frames.json";

/** By effect: the middle of the picture, across and up, and half its height. */
const frames: Partial<Record<string, number[]>> = FRAMES;

/** The frame of the effect, or null when the usual one is right. */
export function frameFor(effect: DrawnEffect | number): Frame | null {
	const [x, y, high] = frames[effect] ?? [];
	return x === undefined || y === undefined || high === undefined
		? null
		: { high, x, y };
}
