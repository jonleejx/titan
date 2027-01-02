// The page render-unusual-art.ts opens: draws one Unusual effect the way an
// avatar shows it (components/flair/unusual-particles.ts, unusual-drawn.ts).
// It looks at the effect from further away first: one that the usual frame
// cuts off, or makes tiny, gets its own (still-frame.ts).
import type { DrawnEffect } from "@hype/contracts/drawn-effects";

import { openDrawn } from "@/components/flair/unusual-drawn";
import { openParticles } from "@/components/flair/unusual-particles";
import type { Frame } from "@/components/worn-look/fx-frame";
import { fadeAt, frameOfInk, WIDE } from "./still-frame";
import type { StillPage } from "./still-page";

const page = window as unknown as StillPage;

/** The moments an effect is looked at, in seconds from its still: our own
 * drawings go round slowly and cost little to draw. */
const LOOKS = {
	drawn: { count: 160, every: 0.05 },
	tf2: { count: 10, every: 0.4 },
};
/** The hats stand for a moment more, then they fly far apart: a frame round
 * that makes the tower tiny (#2816). */
const STANDING: Partial<Record<DrawnEffect, typeof LOOKS.drawn>> = {
	"hats-on-hats": { count: 5, every: 0.05 },
};
const looksAt = (effect: DrawnEffect | number) =>
	typeof effect === "string" ? (STANDING[effect] ?? LOOKS.drawn) : LOOKS.tf2;

const webp = (canvas: HTMLCanvasElement, quality: number) => {
	const picture = canvas.toDataURL("image/webp", quality);
	return picture.slice(picture.indexOf(",") + 1);
};

/** The effect, `draw` moves it on to a second after the one it starts at. */
async function open(
	canvas: HTMLCanvasElement,
	effect: DrawnEffect | number,
	frame: Frame | null
) {
	if (typeof effect === "string") {
		return openDrawn(canvas, effect, frame);
	}
	const playing = await openParticles(canvas, effect, frame);
	return (
		playing && {
			close: playing.close,
			draw: (second: number, shown?: Frame) => {
				playing.effect.update(playing.time + second);
				playing.draw(shown);
			},
			frame: playing.frame,
		}
	);
}

/** The frame of its own the effect needs, or null for the usual one. */
function frameOf(
	canvas: HTMLCanvasElement,
	look: NonNullable<Awaited<ReturnType<typeof open>>>,
	{ count, every }: { count: number; every: number },
	later: number
): Frame | null {
	const { height, width } = canvas;
	const ink = canvas.getContext("2d");
	const most = new Uint8Array(width * height);
	const wide = { ...look.frame, high: look.frame.high * WIDE };
	for (let i = 0; i < count; i += 1) {
		look.draw(later + i * every, wide);
		const seen = ink?.getImageData(0, 0, width, height).data;
		for (let at = 0; at < most.length; at += 1) {
			most[at] = Math.max(most[at] ?? 0, seen?.[at * 4 + 3] ?? 0);
		}
	}
	return frameOfInk(most, width, height, look.frame);
}

/** Fades the picture out towards its sides. */
function soften(canvas: HTMLCanvasElement) {
	const ink = canvas.getContext("2d");
	if (!ink) {
		return;
	}
	const { height, width } = canvas;
	const picture = ink.getImageData(0, 0, width, height);
	const { data } = picture;
	for (let at = 0; at < width * height; at += 1) {
		const cover = data[at * 4 + 3] ?? 0;
		const x = ((at % width) + 0.5) / width;
		const y = (Math.floor(at / width) + 0.5) / height;
		data[at * 4 + 3] = cover * fadeAt(x, y, cover / 255);
	}
	ink.putImageData(picture, 0, 0);
}

page.still = async ({ effect, height, later, quality, width }) => {
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const look = await open(canvas, effect, null);
	if (!look) {
		return null;
	}
	const frame = frameOf(canvas, look, looksAt(effect), later);
	look.close();
	const still = await open(canvas, effect, frame);
	if (!still) {
		return null;
	}
	still.draw(later);
	soften(canvas);
	still.close();
	return { frame, picture: webp(canvas, quality) };
};
page.ready = true;
