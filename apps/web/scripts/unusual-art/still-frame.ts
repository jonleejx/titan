// Which part of the world the picture of an Unusual effect shows, found in the
// picture itself. The player frames an effect round the middles of its sprites
// (packages/site, worn-look/fx-frame.ts). That is right for most, but it cuts
// through ribbons, one large picture among hundreds of sparks and wide glows,
// and it makes a small thing in a wide faint glow tiny (#2816).
import type { Frame } from "@/components/worn-look/fx-frame";

/** The look the ink is measured in shows this many times the frame. */
export const WIDE = 3;
/** Less than this part of the strongest ink is the soft end of a glow. */
const SEEN = 0.3;
/** The part of the ink left out on each side: a few sparks always stray. */
const STRAY = 0.0015;
/** The frame stays while this much of the ink, or less, is outside it, */
const CUT = 0.01;
/** and while ink crosses this much of its edge, or less, */
const TOUCHED = 0.08;
/** and while the ink fills this much of it, or more. */
const FULL = 0.62;
/** The picture is this many times as large as the ink. */
const ROOM = 1.12;
/** A glow goes on past that. The frame grows in these steps, */
const STEP = 1.05;
/** this many times at most, */
const STEPS = 7;
/** until no more than an eighth of each side is brighter than this, of 255,
 * where the picture starts to fade. */
const GLOW = 40;
/** What is this faint, 0 to 1, is a glow, and above SOLID it is the thing. */
const FAINT = 0.25;
const SOLID = 0.6;
/** A glow fades from this part of the way to the edge, all round. */
const ROUND = 0.5;
/** The part of the picture where all of it fades, on each side. */
const SOFT = 0.08;

const smooth = (low: number, high: number, at: number) => {
	const t = Math.min(Math.max((at - low) / (high - low), 0), 1);
	return t * t * (3 - 2 * t);
};

/**
 * How much stays of a pixel that covers `cover`, 0 to 1, at `x` and `y`, 0 to
 * 1 across and down the picture. No picture ends in a line: its sides fade,
 * and a faint glow that reaches them fades in a round before (#2816).
 */
export function fadeAt(x: number, y: number, cover: number): number {
	const side = (at: number) => Math.min(Math.min(at, 1 - at) / SOFT, 1);
	const far = Math.hypot(x * 2 - 1, y * 2 - 1);
	const round = 1 - smooth(ROUND, 1, far);
	const solid = smooth(FAINT, SOLID, cover);
	return side(x) * side(y) * (round + (1 - round) * solid);
}

/** The first and the last place of `sums` with all but STRAY of it between. */
function span(sums: Float64Array, all: number): [low: number, high: number] {
	const out = all * STRAY;
	let low = 0;
	let high = sums.length - 1;
	for (let sum = sums[low] ?? 0; sum <= out && low < high; ) {
		low += 1;
		sum += sums[low] ?? 0;
	}
	for (let sum = sums[high] ?? 0; sum <= out && high > low; ) {
		high -= 1;
		sum += sums[high] ?? 0;
	}
	return [low, high + 1];
}

/** `box`, in pixels of the look, grown until no glow is cut off at its sides. */
function pastGlow(
	ink: Uint8Array,
	width: number,
	height: number,
	box: { half: number; x: number; y: number }
): number {
	const at = (x: number, y: number) => {
		const inside = x >= 0 && x < width && y >= 0 && y < height;
		return inside ? (ink[Math.floor(y) * width + Math.floor(x)] ?? 0) : 0;
	};
	const places = Array.from({ length: 64 }, (_, i) => (i + 0.5) / 32 - 1);
	let { half } = box;
	for (let step = 0; step < STEPS; step += 1) {
		const high = half * (1 - SOFT * 2);
		const wide = high * (width / height);
		const sides = [
			places.map((t) => at(box.x + t * wide, box.y - high)),
			places.map((t) => at(box.x + t * wide, box.y + high)),
			places.map((t) => at(box.x - wide, box.y + t * high)),
			places.map((t) => at(box.x + wide, box.y + t * high)),
		];
		const bright = (side: number[]) =>
			side.filter((much) => much > GLOW).length > places.length / 8;
		if (!sides.some(bright)) {
			break;
		}
		half *= STEP;
	}
	return half;
}

/**
 * The frame that holds the effect, or null when `frame` does so already.
 * `ink` is how much each pixel of `width` x `height` covers at most, 0 to 255,
 * in a look WIDE times as large as `frame`, over all moments of the effect.
 */
export function frameOfInk(
	ink: Uint8Array,
	width: number,
	height: number,
	frame: Frame
): Frame | null {
	const most = ink.reduce((a, b) => Math.max(a, b), 0);
	const columns = new Float64Array(width);
	const rows = new Float64Array(height);
	let all = 0;
	let outside = 0;
	/** The frame in the look: its left, top, right and bottom pixel. */
	const x0 = Math.round((width * (1 - 1 / WIDE)) / 2);
	const y0 = Math.round((height * (1 - 1 / WIDE)) / 2);
	const x1 = width - 1 - x0;
	const y1 = height - 1 - y0;
	let touched = 0;
	for (let i = 0; i < ink.length; i += 1) {
		const much = ink[i] ?? 0;
		if (much < most * SEEN) {
			continue;
		}
		const x = i % width;
		const y = Math.floor(i / width);
		all += much;
		columns[x] = (columns[x] ?? 0) + much;
		rows[y] = (rows[y] ?? 0) + much;
		/** How far inside the frame the pixel is, 0 on its edge. */
		const inside = Math.min(x - x0, x1 - x, y - y0, y1 - y);
		if (inside < 0) {
			outside += much;
		} else if (inside === 0) {
			touched += 1;
		}
	}
	if (all === 0) {
		return null;
	}
	const [left, right] = span(columns, all);
	const [top, bottom] = span(rows, all);
	const fills = Math.max((right - left) / width, (bottom - top) / height);
	const whole =
		outside <= all * CUT && touched <= 2 * (x1 - x0 + y1 - y0) * TOUCHED;
	if (whole && fills * WIDE >= FULL) {
		return null;
	}
	/** Half the look's height, in metres; its width follows the picture's. */
	const half = frame.high * WIDE;
	const high = pastGlow(ink, width, height, {
		half: (height / 2) * fills * ROOM,
		x: (left + right) / 2,
		y: (top + bottom) / 2,
	});
	return {
		high: half * Math.min(high / (height / 2), 1),
		x: frame.x + ((left + right) / width - 1) * half * (width / height),
		y: frame.y - ((top + bottom) / height - 1) * half,
	};
}
