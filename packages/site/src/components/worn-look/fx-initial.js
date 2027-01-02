// biome-ignore-all lint: part of the particle simulation of fx-system.js, in its style.
// biome-ignore-all format: as above.
// biome-ignore-all assist: as above.
// What the game's initializers need beside their own numbers (fx-system.js): the order they run in, a place on the
// path between two control points, and the speed a figure walks with.
import { remap } from "./fx-shared.js";

// these change a value that another block gives
const CHANGES = /^(Position Modify|Velocity|Remap)/i;

// the game first runs the blocks that give a value, then those that change one, each in the order of the file
export function inOrder(blocks) {
	return [...blocks.filter((b) => !CHANGES.test(b.fn)), ...blocks.filter((b) => CHANGES.test(b.fn))];
}

// how far along its path particle number `made` starts, 0 to 1: each a step further, then again from the start or back
function stepAlong(i, made) {
	const steps = (i["particles to map from start to end"] ?? 100) - 1;
	if (steps <= 0 || made === 0) return 0;
	if (i["restart behavior (0 = bounce, 1 = loop )"] ?? true) return (((made - 1) % steps) + 1) / steps;
	const n = made % (steps * 2);
	return (n > steps ? steps * 2 - n : n) / steps;
}

// a place on the straight line between two control points; no effect here bends it. `between` is the random of spawn()
export function onPath(sys, i, between) {
	let a = i["start control point number"] ?? 0, b = i["end control point number"] ?? 0;
	let t = i.fn === "Position Along Path Sequential" ? stepAlong(i, sys.spawned) : between(0, 1);
	if (i["Use sequential CP pairs between start and end point"] && b > a) {
		// from each control point to the next one
		const at = t * (b - a), leg = Math.min(Math.floor(at), b - a - 1);
		a += leg;
		b = a + 1;
		t = at - leg;
	}
	const from = sys.cp(a), to = sys.cp(b), far = i["maximum distance"] ?? 0;
	return from.map((v, k) => v + (to[k] - v) * t + (far > 0 ? between(-far, far) : 0));
}

// "Remap Control Point to Scalar" of a control point that holds how fast the figure walks: he stands still, so the value
// for speed 0. The system or one above it writes that point; undefined when none does
export function atRest(sys, i) {
	const n = i["input control point number"] ?? 0, axis = i["input field 0-2 X/Y/Z"] ?? 0;
	for (let s = sys; s; s = s.parent) {
		const op = s.def.operators.find((o) =>
			o.fn === "Remap CP Speed to CP" && (o["output control point"] ?? 0) === n && (o["Output field 0-2 X/Y/Z"] ?? 0) === axis);
		if (!op) continue;
		const speed = remap(0, op["input minimum"] ?? 0, op["input maximum"] ?? 1, op["output minimum"] ?? 0, op["output maximum"] ?? 1);
		return remap(speed, i["input minimum"] ?? 0, i["input maximum"] ?? 1, i["output minimum"] ?? 0, i["output maximum"] ?? 1);
	}
	return undefined;
}
