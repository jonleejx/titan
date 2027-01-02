// What the player does for a picture of an effect alone, without a figure,
// and when a part of an effect runs (#2816).
import { expect, test } from "bun:test";
import { type BufferGeometry, type Mesh, Scene, Texture } from "three";

import { effectAnchor, effectOptions } from "@/components/worn-look/fx-frame";
import { Effect } from "@/components/worn-look/fx-player";

/** One game unit in metres (fx-shared.js). */
const UNIT = 0.0254;
/** What the game lays inside the figure, for the light round its outline. */
const MASK = "effects/workshop/nothing2";

/** One system with one sprite, each part empty unless given. */
function system(parts: Record<string, unknown>) {
	return {
		children: [],
		constraints: [],
		emitters: [],
		forces: [],
		initial: 1,
		initializers: [{ fn: "Lifetime Random", lifetime_max: 2, lifetime_min: 2 }],
		material: "spark",
		operators: [],
		renderers: [{ fn: "render_animated_sprites" }],
		...parts,
	};
}

/** The sideways move of a sprite that swings in the given part of its life. */
function moved(seconds: number, window: Record<string, unknown>) {
	const swing = {
		fn: "Oscillate Vector",
		"oscillation field": 0,
		"oscillation frequency max": [0, 0, 0],
		"oscillation frequency min": [0, 0, 0],
		"oscillation multiplier": 2,
		"oscillation rate max": [0, 60, 0],
		"oscillation rate min": [0, 60, 0],
		"oscillation start phase": 0.5,
		...window,
	};
	const effect = new Effect(
		{
			materials: { spark: { additive: false } },
			systems: [system({ operators: [swing] })],
		},
		{ spark: new Texture() },
		new Scene(),
		effectAnchor(13)
	);
	effect.update(seconds);
	const [mesh] = effect.group.children as Mesh<BufferGeometry>[];
	return Math.abs((mesh?.geometry.getAttribute("iPos").getX(0) ?? 0) / UNIT);
}

test("a swing runs in its own part of a sprite's life only", () => {
	const always = moved(1, {});
	expect(always).toBeGreaterThan(50);
	// The last half of a life of two seconds, and its first quarter.
	expect(moved(0.9, { "end time min": 1, "start time min": 0.5 })).toBe(0);
	const quarter = moved(1, { "end time min": 0.25, "start time min": 0 });
	expect(quarter / always).toBeCloseTo(0.5, 1);
	// The same, in seconds.
	const seconds = { "end time min": 0.5, "start/end proportional": false };
	expect(moved(1, seconds)).toBeCloseTo(quarter, 3);
});

test("the mask inside a figure goes when there is no figure to hide it", () => {
	const meshes = (options?: ReturnType<typeof effectOptions>) =>
		new Effect(
			{
				materials: { spark: { additive: false } },
				refracts: { [MASK]: { additive: false, amount: 0 } },
				systems: [
					system({ children: [{ delay: 0, i: 1 }] }),
					system({ material: MASK }),
				],
			},
			{ [MASK]: new Texture(), spark: new Texture() },
			new Scene(),
			effectAnchor(3196),
			options
		).group.children.length;
	expect(meshes()).toBe(3);
	expect(meshes(effectOptions(3196))).toBe(1);
});
