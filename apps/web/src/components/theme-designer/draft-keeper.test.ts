/// <reference types="bun" />
// Keeping a draft on the server (#1783): one request at a time, the newest
// look last, tried again after a failure.
import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";

import { SITE_COLORS } from "./design-model";
import {
	type DraftBody,
	DraftKeeper,
	type DraftState,
	KEEP_AFTER_MS,
	LEFT_TRIES,
	RETRY_AFTER_MS,
	RETRY_MOST_MS,
} from "./draft-keeper";

const body = (name: string): DraftBody => ({
	look: {
		...SITE_COLORS,
		motion: "none",
		pieces: {},
		scene: { id: "2fort", kind: "ready" },
	},
	name,
});

/** Lets the answers under way arrive. */
async function settled() {
	for (let i = 0; i < 10; i += 1) {
		// biome-ignore lint/performance/noAwaitInLoops: one turn after another.
		await Promise.resolve();
	}
}

/** A server that writes down what it was sent. */
function server({ retry = true } = {}) {
	const sent: string[] = [];
	const states: DraftState[] = [];
	const refused: unknown[] = [];
	const failures: Error[] = [];
	const givenUp: string[] = [];
	const keys: string[] = [];
	const answer = (line: string, id: string) => {
		sent.push(line);
		const failure = failures.shift();
		return failure ? Promise.reject(failure) : Promise.resolve({ id });
	};
	const port = {
		create: ({ name }: DraftBody, last: boolean, key: string) => {
			keys.push(key);
			return answer(`create ${name}${last ? " last" : ""}`, "new");
		},
		keep: (id: string, { name }: DraftBody, last: boolean) =>
			answer(`keep ${id} ${name}${last ? " last" : ""}`, id),
		onGivenUp: ({ name }: DraftBody) => givenUp.push(name),
		onKept: () => undefined,
		onRefused: (error: unknown) => refused.push(error),
		onState: (state: DraftState) => states.push(state),
		retry: () => retry,
	};
	return { failures, givenUp, keys, port, refused, sent, states };
}

beforeEach(() => {
	jest.useFakeTimers();
});
afterEach(() => {
	jest.useRealTimers();
});

describe("the draft keeper", () => {
	test("sends only the newest look, a second after the last change", async () => {
		const { port, sent, states } = server();
		const keeper = new DraftKeeper("a", port);
		keeper.change(body("one"));
		jest.advanceTimersByTime(KEEP_AFTER_MS - 1);
		keeper.change(body("two"));
		jest.advanceTimersByTime(KEEP_AFTER_MS - 1);
		expect(sent).toEqual([]);
		jest.advanceTimersByTime(1);
		await settled();
		expect(sent).toEqual(["keep a two"]);
		expect(states.at(-1)).toBe("kept");
	});

	test("a new design is made once, then kept under its id", async () => {
		const { port, sent } = server();
		const keeper = new DraftKeeper(null, port);
		keeper.change(body("one"));
		jest.advanceTimersByTime(KEEP_AFTER_MS);
		// Changed while the first request is under way.
		keeper.change(body("two"));
		await settled();
		jest.advanceTimersByTime(KEEP_AFTER_MS);
		await settled();
		expect(sent).toEqual(["create one", "keep new two"]);
	});

	test("tries again after a failure", async () => {
		const { failures, port, sent, states } = server();
		failures.push(new Error("offline"));
		const keeper = new DraftKeeper("a", port);
		keeper.change(body("one"));
		jest.advanceTimersByTime(KEEP_AFTER_MS);
		await settled();
		expect(states.at(-1)).toBe("failed");
		jest.advanceTimersByTime(RETRY_AFTER_MS);
		await settled();
		expect(sent).toEqual(["keep a one", "keep a one"]);
		expect(states.at(-1)).toBe("kept");
	});

	test("a lost first answer does not make a second design (#6749)", async () => {
		const { failures, keys, port, sent, states } = server();
		failures.push(new Error("offline"));
		const keeper = new DraftKeeper(null, port);
		keeper.change(body("one"));
		jest.advanceTimersByTime(KEEP_AFTER_MS);
		await settled();
		keeper.change(body("two"));
		jest.advanceTimersByTime(KEEP_AFTER_MS);
		await settled();
		// The same request again, which the server knows, then the newest look.
		expect(sent).toEqual(["create one", "create one"]);
		expect(new Set(keys).size).toBe(1);
		expect(states.at(-1)).toBe("waiting");
		jest.advanceTimersByTime(KEEP_AFTER_MS);
		await settled();
		expect(sent).toEqual(["create one", "create one", "keep new two"]);
		expect(states.at(-1)).toBe("kept");
	});

	test("a save after a lost first answer makes the same design", async () => {
		const { failures, port, sent } = server();
		failures.push(new Error("offline"));
		const keeper = new DraftKeeper(null, port);
		keeper.change(body("one"));
		jest.advanceTimersByTime(KEEP_AFTER_MS);
		await settled();
		expect(await keeper.settle()).toBeNull();
		expect((await keeper.make(body("two"))).id).toBe("new");
		expect(sent).toEqual(["create one", "create one"]);
	});

	test("a refused first look is not sent again", async () => {
		const { failures, port, sent } = server({ retry: false });
		failures.push(new Error("that name is not allowed"));
		const keeper = new DraftKeeper(null, port);
		keeper.change(body("one"));
		jest.advanceTimersByTime(KEEP_AFTER_MS);
		await settled();
		keeper.change(body("two"));
		jest.advanceTimersByTime(KEEP_AFTER_MS);
		await settled();
		expect(sent).toEqual(["create one", "create two"]);
	});

	test("does not send a refused draft twice", async () => {
		const { failures, port, refused, sent, states } = server({ retry: false });
		failures.push(new Error("no Titan+"));
		const keeper = new DraftKeeper("a", port);
		keeper.change(body("one"));
		jest.advanceTimersByTime(KEEP_AFTER_MS);
		await settled();
		jest.advanceTimersByTime(RETRY_AFTER_MS * 2);
		await settled();
		expect(sent).toHaveLength(1);
		expect(refused).toHaveLength(1);
		expect(states.at(-1)).toBe("refused");
	});

	test("closing sends what is left at once", async () => {
		const { port, sent } = server();
		const keeper = new DraftKeeper("a", port);
		keeper.change(body("one"));
		keeper.close();
		await settled();
		expect(sent).toEqual(["keep a one last"]);
	});

	test("a save waits for the request under way and gets the id", async () => {
		const { port, sent } = server();
		const keeper = new DraftKeeper(null, port);
		keeper.change(body("one"));
		jest.advanceTimersByTime(KEEP_AFTER_MS);
		keeper.change(body("two"));
		expect(await keeper.settle()).toBe("new");
		jest.advanceTimersByTime(RETRY_AFTER_MS);
		await settled();
		// The save itself carries the second look.
		expect(sent).toEqual(["create one"]);
	});

	test("waits longer after each failure, a minute at most", async () => {
		const { failures, port, sent } = server();
		failures.push(...Array.from({ length: 9 }, () => new Error("offline")));
		const keeper = new DraftKeeper("a", port);
		keeper.change(body("one"));
		jest.advanceTimersByTime(KEEP_AFTER_MS);
		await settled();
		jest.advanceTimersByTime(RETRY_AFTER_MS);
		await settled();
		expect(sent).toHaveLength(2);
		jest.advanceTimersByTime(RETRY_AFTER_MS * 2 - 1);
		await settled();
		expect(sent).toHaveLength(2);
		jest.advanceTimersByTime(1);
		await settled();
		expect(sent).toHaveLength(3);
		for (let tries = 4; tries <= 10; tries += 1) {
			jest.advanceTimersByTime(
				Math.min(RETRY_AFTER_MS * 2 ** (tries - 2), RETRY_MOST_MS)
			);
			// biome-ignore lint/performance/noAwaitInLoops: one try after another.
			await settled();
			expect(sent).toHaveLength(tries);
		}
		expect(keeper.unsent).toBeNull();
	});
});

describe("a design that left the page (#6941)", () => {
	test("is sent at once and tried again", async () => {
		const { failures, port, sent, states } = server();
		failures.push(new Error("offline"), new Error("offline"));
		const keeper = new DraftKeeper("a", port);
		keeper.change(body("one"));
		keeper.leave(port);
		await settled();
		expect(sent).toEqual(["keep a one"]);
		expect(keeper.failing).toBe(true);
		expect(keeper.unsent?.name).toBe("one");
		jest.advanceTimersByTime(RETRY_AFTER_MS);
		await settled();
		jest.advanceTimersByTime(RETRY_AFTER_MS * 2);
		await settled();
		expect(sent).toHaveLength(3);
		expect(keeper.unsent).toBeNull();
		expect(states.at(-1)).toBe("kept");
	});

	test("stops after enough tries, keeps the changes and can go on", async () => {
		const { failures, givenUp, port, sent } = server();
		failures.push(
			...Array.from({ length: LEFT_TRIES }, () => new Error("offline"))
		);
		const keeper = new DraftKeeper(null, port);
		keeper.change(body("one"));
		keeper.leave(port);
		for (let i = 0; i < LEFT_TRIES * 2; i += 1) {
			// biome-ignore lint/performance/noAwaitInLoops: one try after another.
			await settled();
			jest.advanceTimersByTime(RETRY_MOST_MS);
		}
		await settled();
		expect(sent).toHaveLength(LEFT_TRIES);
		expect(givenUp).toEqual(["one"]);
		expect(keeper.unsent?.name).toBe("one");
		keeper.again();
		await settled();
		expect(sent).toHaveLength(LEFT_TRIES + 1);
		expect(keeper.designId).toBe("new");
		expect(keeper.unsent).toBeNull();
	});

	test("comes back with its newest look, and that one is sent last", async () => {
		const { port, sent } = server();
		const keeper = new DraftKeeper("a", port);
		keeper.change(body("one"));
		keeper.leave(port);
		// The request is under way: the page shows what it carries.
		expect(keeper.unsent?.name).toBe("one");
		keeper.reopen(port);
		keeper.change(body("two"));
		await settled();
		expect(keeper.unsent?.name).toBe("two");
		jest.advanceTimersByTime(KEEP_AFTER_MS);
		await settled();
		expect(sent).toEqual(["keep a one", "keep a two"]);
	});

	test("says so when the server refuses it, and stops", async () => {
		const { failures, port, refused, sent } = server({ retry: false });
		failures.push(new Error("deleted"));
		const keeper = new DraftKeeper("a", port);
		keeper.change(body("one"));
		keeper.leave(port);
		await settled();
		jest.advanceTimersByTime(RETRY_MOST_MS);
		await settled();
		expect(sent).toHaveLength(1);
		expect(refused).toHaveLength(1);
		expect(keeper.unsent).toBeNull();
	});
});

describe("a request that settles the whole design (#6942)", () => {
	test("gives the last change back when it fails", async () => {
		const { port, sent, states } = server();
		const keeper = new DraftKeeper("a", port);
		keeper.change(body("one"));
		expect(await keeper.settle()).toBe("a");
		jest.advanceTimersByTime(RETRY_MOST_MS);
		await settled();
		expect(sent).toEqual([]);
		keeper.giveBack();
		jest.advanceTimersByTime(KEEP_AFTER_MS);
		await settled();
		expect(sent).toEqual(["keep a one"]);
		expect(states.at(-1)).toBe("kept");
	});

	test("gives back a newer change before an older one", async () => {
		const { port, sent } = server();
		const keeper = new DraftKeeper("a", port);
		await keeper.settle(body("one"));
		keeper.change(body("two"));
		keeper.giveBack();
		jest.advanceTimersByTime(KEEP_AFTER_MS);
		await settled();
		expect(sent).toEqual(["keep a two"]);
	});

	test("sends only what was changed meanwhile when it is done", async () => {
		const { port, sent, states } = server();
		const keeper = new DraftKeeper("a", port);
		await keeper.settle(body("one"));
		keeper.finish();
		expect(states.at(-1)).toBe("kept");
		expect(keeper.unsent).toBeNull();
		await keeper.settle(body("one"));
		keeper.change(body("two"));
		keeper.finish();
		jest.advanceTimersByTime(KEEP_AFTER_MS);
		await settled();
		expect(sent).toEqual(["keep a two"]);
	});

	test("a deleted design is never sent again", async () => {
		const { port, sent } = server();
		const keeper = new DraftKeeper("a", port);
		keeper.change(body("one"));
		await keeper.settle();
		keeper.drop();
		keeper.change(body("two"));
		keeper.giveBack();
		keeper.leave(port);
		jest.advanceTimersByTime(RETRY_MOST_MS);
		await settled();
		expect(sent).toEqual([]);
		expect(keeper.unsent).toBeNull();
	});
});
