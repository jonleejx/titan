// How the game starts a particle (fx-initial.js and spawn() of fx-system.js),
// with blocks as the exported effects have them (#6915).
import { describe, expect, test } from "bun:test";
import {
	type BufferGeometry,
	type Mesh,
	Object3D,
	Scene,
	Texture,
} from "three";

import { Effect } from "@/components/worn-look/fx-player";
import { turnToGameAxes } from "@/components/worn-look/game-axes";

/** One game unit in metres (fx-shared.js). */
const UNIT = 0.0254;

type Block = Record<string, unknown> & { fn: string };

/** One system on its own, each part empty unless given. */
function system(parts: Record<string, unknown>) {
	return {
		children: [],
		constraints: [],
		emitters: [],
		forces: [],
		initial: 1,
		initializers: [],
		material: "spark",
		operators: [],
		renderers: [{ fn: "render_animated_sprites" }],
		...parts,
	};
}

const MIDDLE: Block = {
	distance_max: 0,
	distance_min: 0,
	fn: "Position Within Sphere Random",
};
const LASTS: Block = {
	fn: "Lifetime Random",
	lifetime_max: 60,
	lifetime_min: 60,
	lifetime_random_exponent: 1,
};
const DIES: Block = { fn: "Lifespan Decay" };
const MOVES: Block = { drag: 0, fn: "Movement Basic", gravity: [0, 0, 0] };
const lifted = (height: number): Block => ({
	fn: "Position Modify Offset Random",
	"offset in local space 0/1": false,
	"offset max": [0, 0, height],
	"offset min": [0, 0, height],
});

/** Plays the systems for some seconds at a figure's feet. */
function played(systems: object[], seconds = 0.05) {
	const effect = new Effect(
		{ materials: { spark: { additive: false } }, systems },
		{ spark: new Texture() },
		new Scene(),
		turnToGameAxes(new Object3D())
	);
	effect.update(seconds);
	return effect;
}

/** The particles of a system, in game units: forward, left, up, and more. */
function sprites(effect: Effect, mesh = 0) {
	const { geometry } = effect.group.children[mesh] as Mesh<BufferGeometry>;
	const place = geometry.getAttribute("iPos");
	const color = geometry.getAttribute("iColor");
	const misc = geometry.getAttribute("iMisc");
	return Array.from({ length: effect.particles }, (_, i) => ({
		alpha: color.getW(i),
		// No -0, which toEqual tells from 0.
		at: [place.getZ(i), place.getX(i), place.getY(i)].map(
			(v) => Math.round((v / UNIT) * 100) / 100 + 0
		),
		radius: misc.getX(i) / UNIT,
	}));
}

const places = (systems: object[], seconds?: number) =>
	sprites(played(systems, seconds)).map((one) => one.at);

describe("the order of the blocks", () => {
	test("an offset listed before the place is not lost", () => {
		const rain = system({ initializers: [lifted(60), LASTS, MIDDLE] });
		expect(places([rain])).toEqual([[0, 0, 60]]);
	});

	test("two blocks that change the place keep the order of the file", () => {
		const fin: Block = {
			fn: "Remap Scalar to Vector",
			"input field": 8,
			"output field": 0,
			"output maximum": [0, 0, -6],
			"output minimum": [0, 0, -6],
		};
		expect(
			places([system({ initializers: [lifted(60), fin, MIDDLE] })])
		).toEqual([[0, 0, -6]]);
		expect(
			places([system({ initializers: [fin, lifted(60), MIDDLE] })])
		).toEqual([[0, 0, 54]]);
	});
});

test("a system that names one above it again has an end", () => {
	const loop = [
		system({ children: [{ i: 1 }] }),
		system({ children: [{ i: 0 }, { i: 1 }] }),
	];
	expect(played(loop).particles).toBe(2);
});

test("sparks fly apart at the random speed of the data", () => {
	const spark = system({
		initial: 8,
		initializers: [
			MIDDLE,
			LASTS,
			{
				fn: "Velocity Random",
				random_speed_max: 240,
				random_speed_min: 240,
				speed_in_local_coordinate_system_max: [0, 0, 0],
				speed_in_local_coordinate_system_min: [0, 0, 0],
			},
		],
		operators: [MOVES],
	});
	const away = places([spark], 0.5).map((at) => Math.hypot(...at));
	expect(away).toHaveLength(8);
	for (const far of away) {
		expect(far).toBeGreaterThan(110);
		expect(far).toBeLessThan(125);
	}
});

describe("what a figure sheds as it walks, on one that stands still", () => {
	const SPEED: Block = {
		"Output field 0-2 X/Y/Z": 0,
		fn: "Remap CP Speed to CP",
		"input control point": 0,
		"input maximum": 255,
		"input minimum": 0,
		"output control point": 2,
		"output maximum": 200,
		"output minimum": 0,
	};
	const walks = (field: number): Block => ({
		fn: "Remap Control Point to Scalar",
		"input control point number": 2,
		"input field 0-2 X/Y/Z": 0,
		"input maximum": 100,
		"input minimum": 0,
		"output field": field,
		"output is scalar of initial random range": true,
		"output maximum": 1,
		"output minimum": 0,
	});
	const shed = (field: number, operators: Block[]) =>
		system({ initializers: [walks(field), MIDDLE, LASTS], operators });

	test("is not there when its life comes from the speed", () => {
		expect(played([shed(1, [DIES, SPEED])]).particles).toBe(0);
	});

	test("is clear when its opacity does, also from a system above", () => {
		const above = system({
			children: [{ i: 1 }],
			initial: 0,
			operators: [SPEED],
		});
		const trail = sprites(played([above, shed(7, [])]), 1);
		expect(trail.map((one) => one.alpha)).toEqual([0]);
	});

	test("keeps its size: Stamp Spin has nothing else to show", () => {
		const [stamp] = sprites(played([{ ...shed(3, [SPEED]), radius: 4 }]));
		expect(stamp?.radius).toBeCloseTo(4, 4);
	});

	test("stays when no speed is behind the control point", () => {
		expect(played([shed(1, [DIES])]).particles).toBe(1);
	});
});

describe("a place along a path", () => {
	/** A string of lights between two points, as Fairy Lights has it. */
	const lights = (path: Record<string, unknown>, initial: number) =>
		system({
			initial,
			initializers: [
				{
					"end control point number": 2,
					"maximum distance": 0,
					"start control point number": 1,
					...path,
				},
				LASTS,
			],
			operators: [
				{
					"First Control Point Location": [0, 0, 8],
					"First Control Point Number": 1,
					"Fourth Control Point Location": [0, -128, 0],
					"Fourth Control Point Number": 4,
					"Second Control Point Location": [0, -12, 8],
					"Second Control Point Number": 2,
					"Third Control Point Location": [0, -12, 20],
					"Third Control Point Number": 3,
					fn: "Set Control Point Positions",
				},
			],
		});
	const steps = {
		fn: "Position Along Path Sequential",
		"particles to map from start to end": 4,
		"restart behavior (0 = bounce, 1 = loop )": false,
	};
	const across = (path: Record<string, unknown>, initial: number) =>
		places([lights(path, initial)]).map((at) => at[1]);

	test("goes step by step to the end, then back or from the start", () => {
		expect(across(steps, 7)).toEqual([0, -4, -8, -12, -8, -4, 0]);
		expect(
			across({ ...steps, "restart behavior (0 = bounce, 1 = loop )": true }, 6)
		).toEqual([0, -4, -8, -12, -4, -8]);
	});

	test("goes through every control point between when it is told to", () => {
		const through = {
			...steps,
			"Use sequential CP pairs between start and end point": true,
			"end control point number": 3,
			"particles to map from start to end": 5,
		};
		expect(places([lights(through, 5)])).toEqual([
			[0, 0, 8],
			[0, -6, 8],
			[0, -12, 8],
			[0, -12, 14],
			[0, -12, 20],
		]);
	});

	test("is anywhere on it when it is a random one", () => {
		const found = places([lights({ fn: "Position Along Path Random" }, 40)]);
		const left = found.map((at) => at[1] ?? 0);
		expect(Math.min(...left)).toBeGreaterThanOrEqual(-12);
		expect(Math.min(...left)).toBeLessThan(-9);
		expect(Math.max(...left)).toBeLessThanOrEqual(0);
		expect(Math.max(...left)).toBeGreaterThan(-3);
		expect(new Set(found.map((at) => at[2]))).toEqual(new Set([8]));
	});
});

test("each flame of a stove burns in its own place", () => {
	const flame = (place: number[]) =>
		system({
			initializers: [
				MIDDLE,
				LASTS,
				{
					control_point_number: 0,
					fn: "Remap Scalar to Vector",
					"input field": 8,
					"input maximum": 1,
					"input minimum": 0,
					"output field": 0,
					"output maximum": place,
					"output minimum": place,
					"use local system": true,
				},
			],
			operators: [MOVES],
		});
	expect(places([flame([5, 0, -5.5])], 1)).toEqual([[5, 0, -5.5]]);
	expect(places([flame([-3, 3, -8.5])], 1)).toEqual([[-3, 3, -8.5]]);
});

test("a random value with exponent 0 is always the largest", () => {
	const sand = system({
		initial: 20,
		initializers: [
			{
				fn: "Lifetime Random",
				lifetime_max: 1,
				lifetime_min: 0.1,
				lifetime_random_exponent: 0,
			},
		],
		operators: [DIES],
	});
	expect(played([sand], 0.9).particles).toBe(20);
	expect(played([sand], 1.1).particles).toBe(0);
});
