// When a page of the Web speed workflow (web-speed.mjs) gets smooth. One count
// of a few seconds after the load says too little: that count came at another
// moment of the page's start each time (a load event at 8 s or at 14 s), and
// the same page had 20 frames a second in one run and 60 in the next.

/** So many pictures a second is smooth: 60, less a few that come late. */
const SMOOTH_FPS = 50;

/**
 * In the page, before its own code: the pictures of each second since the
 * page was asked for, when low performance mode came on, and when the site
 * asked a worker what draws 3D (renderer-name.ts, the only one it makes of
 * its own text) and had its answer.
 */
export function recordFrames() {
	const seen = { answered: null, asked: null, counts: [], lite: null };
	window.__frames = seen;
	const PageWorker = window.Worker;
	window.Worker = class extends PageWorker {
		constructor(address, options) {
			super(address, options);
			if (seen.asked === null && String(address).startsWith("blob:")) {
				seen.asked = performance.now();
				const answer = () => {
					seen.answered ??= performance.now();
				};
				this.addEventListener("message", answer, { once: true });
				this.addEventListener("error", answer, { once: true });
			}
		}
	};
	const step = (now) => {
		const second = Math.floor(now / 1000);
		seen.counts[second] = (seen.counts[second] ?? 0) + 1;
		if (
			seen.lite === null &&
			document.documentElement?.hasAttribute("data-lite")
		) {
			seen.lite = now;
		}
		requestAnimationFrame(step);
	};
	requestAnimationFrame(step);
}

/** In the page, before it is scrolled: what was seen until now. */
export function framesUntilNow() {
	const { answered, asked, counts, lite } = window.__frames;
	const seconds = Math.floor(performance.now() / 1000);
	return {
		answered,
		asked,
		counts: Array.from({ length: seconds }, (_, at) => counts[at] ?? 0),
		lite,
	};
}

/**
 * The first second from which every second was smooth, in ms like the other
 * times; Infinity when the last one was not.
 */
export function smoothFrom(counts) {
	const lastSlow = counts.findLastIndex((frames) => frames < SMOOTH_FPS);
	return lastSlow === counts.length - 1
		? Number.POSITIVE_INFINITY
		: (lastSlow + 1) * 1000;
}

const secondsOf = (ms) =>
	ms === null ? "never" : `${(ms / 1000).toFixed(1)} s`;

/**
 * For the log: "0 12 60 60, low performance mode from 9.8 s, graphics card
 * asked 3.1 s, answered 9.7 s".
 */
export const framesLine = ({ answered, asked, counts, lite }) =>
	`${counts.join(" ")}, low performance mode from ${secondsOf(lite)}, graphics card asked ${secondsOf(asked)}, answered ${secondsOf(answered)}`;
