import { describe, expect, test } from "bun:test";
import { chooseLines, LINES, trialJobs, workInLines } from "./trial-lines";

const waiting = (name: string) => ({ name, status: "pending" });
const EMPTY = workInLines([]);
const ALL = trialJobs(
	"types tests lint build plugins",
	[0, 1, 2, 3, 4, 5, 6, 7, 8]
);

describe("the work in each line", () => {
	test("a waiting job counts whole, a running one half, a finished one not", () => {
		const work = workInLines([
			waiting("Tests (3), side-4"),
			{ name: "Tests (1), side-4", status: "in_progress" },
			{ name: "Build, side-4", status: "completed" },
		]);
		expect(work.get(4)).toBe(9);
		expect(work.get(3)).toBe(0);
	});

	test("jobs without a line, or with one of other workflows, are left out", () => {
		const work = workInLines([waiting("Tests (3)"), waiting("Tests, side-1")]);
		expect(work).toEqual(EMPTY);
	});
});

describe("the line of each job", () => {
	test("a full trial spreads over all lines, none twice as long as another", () => {
		const lines = chooseLines(ALL, EMPTY, 0);
		expect(Object.keys(lines).length).toBe(14);
		const work = workInLines(
			ALL.map(([key, name]) => waiting(`${name}, side-${lines[key]}`))
		);
		const minutes = [...work.values()];
		expect(Math.min(...minutes)).toBeGreaterThan(0);
		expect(Math.max(...minutes)).toBeLessThan(2 * Math.min(...minutes));
	});

	test("a small trial takes the empty line, not the one behind a large trial", () => {
		const busy = LINES.filter((line) => line !== 13).map((line) =>
			waiting(`Tests (0), side-${line}`)
		);
		for (const turn of [0, 1, 2]) {
			expect(
				chooseLines(trialJobs("lint", []), workInLines(busy), turn)
			).toEqual({ lint: 13 });
		}
	});

	test("trials sent together start in different lines", () => {
		const first = [0, 1, 2].map(
			(turn) => chooseLines(trialJobs("lint", []), EMPTY, turn).lint
		);
		expect(new Set(first).size).toBe(3);
	});
});
