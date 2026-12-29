// The clock of the Climb (#4659) for the Web shots workflow, the set
// "climb-midnight" of web-shots-fixtures.mjs: /arcade/climb opens ten seconds
// before 00:00 UTC on the day of tower 34, whose first seven steps go right. A
// tap on the game is a step to the right, and the first one takes the clock
// past midnight. The log says which day's best this browser kept. The page
// plays its own rules; only the clock and the taps are ours.

const OPENS = Date.UTC(2027, 0, 3, 23, 59, 50);

const NONCE = /nonce="([^"]+)"/;
const HEAD = /<head[^>]*>/;

/** Runs in the page, before its own scripts. */
function passMidnight(opens) {
	const RealDate = Date;
	let ahead = opens - RealDate.now();
	let stepped = false;
	window.Date = class extends RealDate {
		constructor(...given) {
			super(...(given.length > 0 ? given : [RealDate.now() + ahead]));
		}

		static now() {
			return RealDate.now() + ahead;
		}
	};
	const say = (text) => reportError(new Error(`climb: ${text}`));
	window.addEventListener(
		"pointerdown",
		(event) => {
			if (event.target.localName !== "canvas") {
				return;
			}
			event.stopPropagation();
			window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
			if (!stepped) {
				stepped = true;
				ahead += 20_000;
				say(`the first step, and it is ${new Date().toISOString()}`);
			}
		},
		true
	);
	const kept = new Map();
	setInterval(() => {
		for (const [key, value] of Object.entries(localStorage)) {
			if (key.includes("climb:daily:") && kept.get(key) !== value) {
				kept.set(key, value);
				say(`${key} is floor ${value}, at ${new Date().toISOString()}`);
			}
		}
	}, 500);
}

export const climbMidnight = () => ({
	pages: [
		(html) =>
			html.replace(
				HEAD,
				(head) =>
					`${head}<script nonce="${NONCE.exec(html)?.[1]}">(${passMidnight})(${OPENS})</script>`
			),
	],
	reads: {},
	writes: [],
});
