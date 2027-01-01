import { expect, test } from "bun:test";

import { withTick } from "./server-ticks";

test("a tick that is set and cleared again is no change", () => {
	const ticked = withTick({ s2: false }, "s1", true, false);
	expect(ticked).toEqual({ s1: true, s2: false });
	expect(withTick(ticked, "s1", false, false)).toEqual({ s2: false });
});

test("a server taken off and put back is no change", () => {
	const cleared = withTick({}, "s1", false, true);
	expect(cleared).toEqual({ s1: false });
	expect(withTick(cleared, "s1", true, true)).toEqual({});
});
