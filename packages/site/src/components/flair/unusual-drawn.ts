// The Unusual effects we drew ourselves (#1837) on an avatar (#1897): the flat
// drawings of tf-stage, cut to the box an avatar gives an effect. Loaded only
// for an avatar on screen that may move; apps/web/scripts/unusual-art
// draws the stills with it.
import type { DrawnEffect } from "@hype/contracts/drawn-effects";
import {
	AVATAR_IN_BOX,
	createUnusual,
	startTicking,
	type UnusualEffect,
} from "@hype/tf-stage";

import type { Frame } from "@/components/worn-look/fx-frame";
import { unusualCanvas } from "./unusual-canvas";
import { frameFor } from "./unusual-frames";

const { left, size, top } = AVATAR_IN_BOX;
/** The drawings are made for a large box and reach past the one of an avatar,
 * whose edges fade: they are drawn this many times smaller, round the crown. */
const ROOM = 1.3;
/** .flair-unusual of flair-avatar.css (140% by 80% of the avatar, the top of
 * the avatar 37% of its size down), in the units of the drawings, with y up as
 * in every frame. A drawing that reaches past it has its own
 * (unusual-frames.ts). */
const CROP: Frame = {
	high: size * 0.4 * ROOM,
	x: left + size * 0.5,
	y: -(top + size * 0.03 * ROOM),
};

/** The second of the still, when the effect shows best. It plays on from there. */
const START: Record<DrawnEffect, number> = {
	"arrow-practice": 1.5,
	"bread-teleport": 0.4,
	"circling-doves": 1,
	"circling-sandvich": 1,
	"contested-points": 1,
	"falling-paperwork": 1.5,
	"foul-balls": 1.2,
	"ghost-conga": 1,
	"hats-on-hats": 0.2,
	"open-jar": 1.2,
	"payload-lap": 1,
	"pocket-sentry": 0.4,
	"pumpkin-committee": 1,
	"rocket-crossfire": 1,
	"sticky-halo": 0.3,
	"tiny-abduction": 3.3,
	"unboxing-loop": 3,
};
const STEP = 1 / 30;

/** The effect at the moment of its still. */
function begin(name: DrawnEffect): UnusualEffect {
	const effect = createUnusual(name);
	for (let i = Math.round(START[name] / STEP); i > 0; i -= 1) {
		effect.step(STEP);
	}
	return effect;
}

function paint(canvas: HTMLCanvasElement, effect: UnusualEffect, frame: Frame) {
	const ink = canvas.getContext("2d");
	const { height, width } = canvas;
	if (!(ink && width > 0 && height > 0)) {
		return;
	}
	/** Pixels to a unit. */
	const scale = height / (frame.high * 2);
	ink.setTransform(1, 0, 0, 1, 0, 0);
	ink.clearRect(0, 0, width, height);
	ink.setTransform(
		scale,
		0,
		0,
		scale,
		width / 2 - frame.x * scale,
		height / 2 + frame.y * scale
	);
	effect.back(ink);
	effect.front(ink);
}

/** The effect for a still or a film of it (unusual-recorder.ts): `draw` moves
 * it on to the given second and draws it on `canvas`, as large as that is.
 * With null as its `given` frame it is framed as most of them are. */
export function openDrawn(
	canvas: HTMLCanvasElement,
	name: DrawnEffect,
	given: Frame | null = frameFor(name)
) {
	const effect = begin(name);
	const frame = given ?? CROP;
	let now = 0;
	return {
		close: () => undefined,
		draw: (second: number, shown = frame) => {
			effect.step(second - now);
			now = second;
			paint(canvas, effect, shown);
		},
		frame,
	};
}

/** Plays the effect in `box` until the returned function is called. */
export function playDrawn(box: HTMLElement, name: DrawnEffect): () => void {
	const { canvas, drop, show } = unusualCanvas(box);
	const effect = begin(name);
	const frame = frameFor(name) ?? CROP;
	paint(canvas, effect, frame);
	show();
	const stop = startTicking((dt) => {
		effect.step(dt);
		paint(canvas, effect, frame);
	});
	return () => {
		stop();
		drop();
	};
}
