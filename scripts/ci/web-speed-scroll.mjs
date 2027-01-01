// How smoothly a page scrolls, for web-speed-backpack.mjs.

/**
 * In the page: frames a second while it is scrolled for three seconds: up, or
 * down and up again after every `turn` frames.
 */
function scrollFrames(turn) {
	return new Promise((resolve) => {
		const start = performance.now();
		let frames = 0;
		const step = (now) => {
			if (now - start >= 3000) {
				resolve((frames * 1000) / (now - start));
				return;
			}
			const down = turn > 0 && Math.floor(frames / turn) % 2 === 0;
			frames += 1;
			window.scrollBy({ behavior: "instant", top: down ? 24 : -24 });
			requestAnimationFrame(step);
		};
		requestAnimationFrame(step);
	});
}

/**
 * The frames a second of a scroll and what the page itself was busy with, as
 * parts of that time. A slow scroll with an idle page is slow in the drawing,
 * which these machines do without a graphics card.
 */
export async function scrolling(page, cdp, turn = 0) {
	const spent = async () => {
		const { metrics } = await cdp.send("Performance.getMetrics");
		return Object.fromEntries(metrics.map(({ name, value }) => [name, value]));
	};
	await cdp.send("Performance.enable");
	const before = await spent();
	const frames = await page.evaluate(scrollFrames, turn);
	const after = await spent();
	await cdp.send("Performance.disable");
	const part = (...names) =>
		names.reduce((sum, name) => sum + after[name] - before[name], 0) /
		(after.Timestamp - before.Timestamp);
	return {
		busy: part("TaskDuration"),
		frames,
		layout: part("LayoutDuration", "RecalcStyleDuration"),
		script: part("ScriptDuration"),
	};
}
