// How a flat picture of one of TF2's effects is framed and played: seen from
// the front and a little from above, on a clear canvas. How big an effect is
// differs a lot, so it plays a few seconds unseen first and the picture is
// framed round what it drew. For an item's backdrop (apps/web,
// unusual-backdrop-stage.ts) and an avatar (flair/unusual-particles.ts).
import { effectGroupOf } from "@hype/contracts/wardrobe-tf2";
import { createPace, isLeaving } from "@hype/tf-stage";
import {
	type InstancedBufferGeometry,
	type Mesh,
	Object3D,
	OrthographicCamera,
	SRGBColorSpace,
	Vector3,
	WebGLRenderer,
} from "three";

import type { BodyPart, Effect, EffectOptions } from "./fx-player";
import { turnToGameAxes } from "./game-axes";

/** Seconds an effect has already played when it is first measured. */
const WARM = 3;
/** It is measured this often, this many seconds apart. */
const LOOKS = 8;
const LOOK_EVERY = 0.4;
/** A few effects draw nothing at first: they get this many looks. */
const PATIENCE = 40;
/** The part of the sprites left out on each side: a few always stray. */
const STRAY = 0.04;
/** How much of a sprite's half size counts: its edges are clear. */
const SOLID = 0.7;
/** A sprite fainter than this isn't measured. */
const FAINT = 0.05;
/**
 * A sprite further from the middle than this many metres isn't measured: some
 * taunts throw parts that fall for ever, where in game the ground stops them.
 */
const FAR = 4;
/** A small picture needs no more than 30 pictures a second. */
const FRAME_SECONDS = 1 / 30;
/** How far above the front the camera stands, radians. */
const TILT = 0.2;
const DISTANCE = 50;

interface Span {
	max: number;
	min: number;
}

/** The span that holds nearly all of the given ends. */
function spanOf(lows: number[], highs: number[]): Span {
	lows.sort((a, b) => a - b);
	highs.sort((a, b) => a - b);
	const out = Math.floor(lows.length * STRAY);
	return { max: highs.at(-1 - out) ?? 1, min: lows[out] ?? -1 };
}

/** The number nearly all of the others stay under. */
function upperOf(all: number[]): number {
	all.sort((a, b) => a - b);
	return all[Math.floor(all.length * 0.95)] ?? 0;
}

type Place = readonly [x: number, y: number, z: number];

/**
 * A figure that stands with its arms down, in metres from the ground between
 * its feet: the parts and their thickness are those of bodyOf (apps/web,
 * worn-look/engine-effects.ts), in the places a class has them.
 */
const FIGURE: readonly [from: Place, to: Place, radius: number][] = [
	[[0, 1.5, 0], [0, 1.65, 0], 5],
	[[0, 1, 0], [0, 1.1, 0], 7],
	[[0, 1.1, 0], [0, 1.4, 0], 8],
	...[-1, 1].flatMap((side): [Place, Place, number][] => [
		[[side * 0.2, 1.45, 0], [side * 0.35, 1.2, 0], 3],
		[[side * 0.35, 1.2, 0], [side * 0.4, 0.95, 0.05], 3],
		[[side * 0.1, 0.95, 0], [side * 0.15, 0.55, 0], 4],
		[[side * 0.15, 0.55, 0], [side * 0.17, 0.1, 0], 3],
	]),
];

function pointAt([x, y, z]: Place): Object3D {
	const point = new Object3D();
	point.position.set(x, y, z);
	return point;
}

/** The unseen figure a taunt's effect plays on in a picture without one. */
const figure = (): BodyPart[] =>
	FIGURE.map(([from, to, radius]) => ({
		from: pointAt(from),
		radius,
		to: pointAt(to),
	}));

/**
 * How effect `id` is loaded for a picture: a taunt's effect stands on the
 * ground, and what it throws lands there. The game starts the sparks of many
 * all over the player; on no figure they would all start in one point.
 */
export const effectOptions = (id: number): EffectOptions => ({
	body: effectGroupOf(id) === "taunt" ? figure() : null,
	unseen: true,
});

/**
 * What effect `id` plays on in a picture: a taunt's effect stands upright in
 * the game's axes, the others hang on a head bone, whose axes lie as a plain
 * point's.
 */
export const effectAnchor = (id: number): Object3D =>
	effectGroupOf(id) === "taunt"
		? turnToGameAxes(new Object3D())
		: new Object3D();

/** Where the effect draws, in the camera's plane; null when it draws nothing. */
function measure(effect: Effect, camera: OrthographicCamera) {
	const left: number[] = [];
	const right: number[] = [];
	const bottom: number[] = [];
	const top: number[] = [];
	const halves: number[] = [];
	const at = new Vector3();
	const look = (node: Object3D) => {
		// What bends the picture behind the effect draws nothing of its own.
		if (!(node as Mesh).isMesh || node.userData.bends) {
			return;
		}
		const geometry = (node as Mesh).geometry as InstancedBufferGeometry;
		const place = geometry.getAttribute("iPos");
		const color = geometry.getAttribute("iColor");
		const misc = geometry.getAttribute("iMisc");
		for (let i = 0; i < geometry.instanceCount; i += 1) {
			if (color.getW(i) < FAINT) {
				continue;
			}
			at.set(place.getX(i), place.getY(i), place.getZ(i));
			if (at.length() > FAR) {
				continue;
			}
			at.applyMatrix4(camera.matrixWorldInverse);
			const half = Math.abs(misc.getX(i)) * SOLID;
			halves.push(half);
			left.push(at.x - half);
			right.push(at.x + half);
			bottom.push(at.y - half);
			top.push(at.y + half);
		}
	};
	let time = WARM;
	for (let i = 0; i < (left.length > 0 ? LOOKS : PATIENCE); i += 1) {
		time = WARM + i * LOOK_EVERY;
		effect.update(time);
		effect.group.traverse(look);
	}
	return left.length > 0
		? {
				half: upperOf(halves),
				time,
				x: spanOf(left, right),
				y: spanOf(bottom, top),
			}
		: null;
}

/** What a picture shows, in metres in the camera's plane: its middle, and half
 * its height. */
export interface Frame {
	high: number;
	x: number;
	y: number;
}

/** The clear canvas an effect is drawn on, or null without WebGL. */
export function createRenderer(): WebGLRenderer | null {
	try {
		const renderer = new WebGLRenderer({
			alpha: true,
			// A ribbon seen from its side is thinner than a pixel: dots without this.
			antialias: true,
			powerPreference: "low-power",
			premultipliedAlpha: true,
		});
		renderer.setClearColor(0x00_00_00, 0);
		renderer.outputColorSpace = SRGBColorSpace;
		return renderer;
	} catch {
		return null;
	}
}

/**
 * A camera on the effect and `fit`, which fits the whole effect in a picture
 * `aspect` times as wide as it is high, `room` times as large as the effect,
 * and gives back how large a large sprite is then, as part of the height.
 * `frameOf` is the frame `fit` takes for that, and `show` takes any other one.
 * `time` is the second the effect is at then. Null when it draws nothing.
 */
export function frameEffect(effect: Effect) {
	const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, DISTANCE * 2);
	camera.position.set(0, Math.sin(TILT) * DISTANCE, Math.cos(TILT) * DISTANCE);
	camera.lookAt(0, 0, 0);
	camera.updateMatrixWorld(true);
	const size = measure(effect, camera);
	if (!size) {
		return null;
	}
	const { half, time, x, y } = size;
	const frameOf = (aspect: number, room = 1): Frame => ({
		high: room * Math.max((y.max - y.min) / 2, (x.max - x.min) / 2 / aspect),
		x: (x.min + x.max) / 2,
		y: (y.min + y.max) / 2,
	});
	const show = (frame: Frame, aspect: number) => {
		camera.left = frame.x - frame.high * aspect;
		camera.right = frame.x + frame.high * aspect;
		camera.top = frame.y + frame.high;
		camera.bottom = frame.y - frame.high;
		camera.updateProjectionMatrix();
		return half / frame.high;
	};
	const fit = (aspect: number, room = 1) => show(frameOf(aspect, room), aspect);
	return { camera, fit, frameOf, show, time };
}

/**
 * Moves an effect on from second `from` and draws it, until the answer is
 * called. On a slow device less often, or not at all (tf-stage pace.ts), and
 * not on a page the player leaves (tf-stage leaving.ts).
 */
export function keepPlaying(
	effect: Effect,
	draw: () => void,
	from: number
): () => void {
	const pace = createPace();
	let frame = 0;
	let last = 0;
	let time = from;
	/** Seconds the effect is behind. */
	let owed = 0;
	const tick = (now: number) => {
		frame = window.requestAnimationFrame(tick);
		if (isLeaving()) {
			// The wait is not a slow frame.
			last = 0;
			return;
		}
		// A tab that was hidden goes on where it was: a step is short.
		owed += pace.step(last === 0 ? 0 : (now - last) / 1000, false) ?? 0;
		last = now;
		if (owed < FRAME_SECONDS - 0.002) {
			return;
		}
		time += owed;
		owed = 0;
		effect.update(time);
		draw();
	};
	frame = window.requestAnimationFrame(tick);
	return () => window.cancelAnimationFrame(frame);
}
