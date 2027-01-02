/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { createStageControl, MAX_ZOOM, MIN_ZOOM } from "./stage-control";

function fakeStage() {
	const zooms: number[] = [];
	const turns: number[] = [];
	let resets = 0;
	return {
		reset: () => {
			resets += 1;
		},
		resets: () => resets,
		setZoom: (zoom: number) => {
			zooms.push(zoom);
		},
		turnBy: (angle: number) => {
			turns.push(angle);
		},
		turns,
		zooms,
	};
}

describe("the viewer's control of its figure", () => {
	test("zooms the figure within its limits", () => {
		const control = createStageControl();
		const stage = fakeStage();
		control.attach(stage);
		control.zoomBy(2);
		control.zoomBy(100);
		control.zoomBy(100);
		control.zoomBy(0.0001);
		expect(stage.zooms).toEqual([2, MAX_ZOOM, MIN_ZOOM]);
		expect(control.zoom()).toBe(MIN_ZOOM);
	});

	test("a reset gives back the whole figure and its first angle", () => {
		const control = createStageControl();
		const stage = fakeStage();
		control.attach(stage);
		control.zoomBy(3);
		control.reset();
		expect(stage.zooms).toEqual([3, 1]);
		expect(stage.resets()).toBe(1);
	});

	test("turns the figure on show, not one taken away", () => {
		const control = createStageControl();
		const first = fakeStage();
		const detach = control.attach(first);
		control.turnBy(0.5);
		detach();
		const second = fakeStage();
		control.attach(second);
		control.turnBy(-0.5);
		expect(first.turns).toEqual([0.5]);
		expect(second.turns).toEqual([-0.5]);
	});

	test("the next figure keeps the zoom, one taken away hears nothing", () => {
		const control = createStageControl();
		const first = fakeStage();
		const detach = control.attach(first);
		control.zoomBy(2);
		detach();
		const second = fakeStage();
		control.attach(second);
		control.zoomBy(2);
		expect(first.zooms).toEqual([2]);
		expect(second.zooms).toEqual([2, 4]);
	});

	test("a figure taken away for good gives the picture back", () => {
		const control = createStageControl();
		control.report("ready");
		control.clear();
		expect(control.state()).toBe("loading");
		control.report("failed");
		control.clear();
		expect(control.state()).toBe("failed");
	});

	test("says whether 3D was asked for: the item viewer's was", () => {
		expect(createStageControl().asked).toBe(true);
		expect(createStageControl(false).asked).toBe(false);
	});

	test("a figure that swaps for another one stays on show", () => {
		const control = createStageControl();
		let heard = 0;
		const stop = control.subscribe(() => {
			heard += 1;
		});
		control.report("loading");
		control.report("ready");
		control.report("loading");
		expect(control.state()).toBe("ready");
		expect(heard).toBe(1);
		control.report("failed");
		expect(control.state()).toBe("failed");
		stop();
		control.zoomBy(2);
		expect(heard).toBe(2);
	});
});
