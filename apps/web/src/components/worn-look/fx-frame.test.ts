import { expect, test } from "bun:test";
import { type BufferGeometry, type Mesh, Scene, Texture } from "three";

import { effectAnchor } from "@/components/worn-look/fx-frame";
import { Effect } from "@/components/worn-look/fx-player";

/** Where a spark 50 units along the effect's own third axis is drawn in the
 * picture of effect `id`, in game units: across, up, towards the viewer. */
function sparkOf(id: number): number[] {
	const spark = {
		children: [],
		constraints: [],
		emitters: [],
		forces: [],
		initial: 1,
		initializers: [
			{
				fn: "Position Modify Offset Random",
				"offset in local space 0/1": true,
				"offset max": [0, 0, 50],
				"offset min": [0, 0, 50],
			},
		],
		material: "spark",
		operators: [],
		renderers: [{ fn: "render_animated_sprites" }],
	};
	const effect = new Effect(
		{ materials: { spark: { additive: false } }, systems: [spark] },
		{ spark: new Texture() },
		new Scene(),
		effectAnchor(id)
	);
	effect.update(1 / 30);
	const { geometry } = effect.group.children[0] as Mesh<BufferGeometry>;
	const place = geometry.getAttribute("iPos");
	return [place.getX(0), place.getY(0), place.getZ(0)].map(
		(v) => Math.round(v / 0.0254) + 0
	);
}

test("a taunt's effect rises in its picture, as at a player's feet (#6915)", () => {
	expect(sparkOf(3151)).toEqual([0, 50, 0]);
});

test("a hat's effect keeps the axes of the head it hangs on", () => {
	expect(sparkOf(13)).toEqual([0, 0, 50]);
});
