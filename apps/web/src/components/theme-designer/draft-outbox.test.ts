/// <reference types="bun" />
// The designs that left the page before they were kept (#6941).
import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import type { ThemeDesign } from "@hype/contracts/theme-designs";

import { SITE_COLORS } from "./design-model";
import { restOf } from "./draft-body";
import { type DraftBody, DraftKeeper, RETRY_AFTER_MS } from "./draft-keeper";
import { DraftOutbox, withLeft } from "./draft-outbox";

const body = (name: string): DraftBody => ({
	look: {
		...SITE_COLORS,
		motion: "none",
		pieces: {},
		scene: { id: "2fort", kind: "ready" },
	},
	name,
});

const design = (id: string, name: string): ThemeDesign => ({
	draft: null,
	id,
	look: body(name).look,
	name,
	savedAt: null,
	updatedAt: "2027-01-01T00:00:00.000Z",
});

async function settled() {
	for (let i = 0; i < 10; i += 1) {
		// biome-ignore lint/performance/noAwaitInLoops: one turn after another.
		await Promise.resolve();
	}
}

/** A server that is away for the first `failures` requests. */
function server(failures: number) {
	const sent: string[] = [];
	const answer = (line: string, id: string) => {
		sent.push(line);
		return sent.length <= failures
			? Promise.reject(new Error("offline"))
			: Promise.resolve(design(id, line));
	};
	const port = {
		create: ({ name }: DraftBody) => answer(`create ${name}`, "new"),
		keep: (id: string, { name }: DraftBody) => answer(`keep ${id} ${name}`, id),
		onKept: () => undefined,
		onRefused: () => undefined,
		onState: () => undefined,
		retry: () => true,
	};
	return { port, sent };
}

beforeEach(() => {
	jest.useFakeTimers();
});
afterEach(() => {
	jest.useRealTimers();
});

describe("the designs that left the page", () => {
	test("stay until the server has them", async () => {
		const { port, sent } = server(1);
		const outbox = new DraftOutbox<ThemeDesign>();
		const told = jest.fn();
		outbox.watch(told);
		const keeper = new DraftKeeper<ThemeDesign>(null, port);
		keeper.change(body("one"));
		outbox.put("me", keeper, port);
		await settled();
		expect(outbox.all().map(({ id }) => id)).toEqual([null]);
		jest.advanceTimersByTime(RETRY_AFTER_MS);
		await settled();
		expect(sent).toEqual(["create one", "create one"]);
		expect(outbox.all()).toEqual([]);
		expect(told).toHaveBeenCalled();
	});

	test("one with nothing to send does not stay", () => {
		const { port, sent } = server(0);
		const outbox = new DraftOutbox<ThemeDesign>();
		outbox.put("me", new DraftKeeper<ThemeDesign>("a", port), port);
		expect(outbox.all()).toEqual([]);
		expect(sent).toEqual([]);
	});

	test("one that is opened again is the same keeper, for its own account", () => {
		const { port } = server(1);
		const outbox = new DraftOutbox<ThemeDesign>();
		const keeper = new DraftKeeper<ThemeDesign>("a", port);
		keeper.change(body("one"));
		outbox.put("me", keeper, port);
		expect(outbox.find("you", "a")).toBeNull();
		expect(outbox.find("me", "a")).toBe(keeper);
		outbox.take(keeper);
		expect(outbox.find("me", "a")).toBeNull();
	});

	test("a deleted one is not sent again", async () => {
		const { port, sent } = server(1);
		const outbox = new DraftOutbox<ThemeDesign>();
		const keeper = new DraftKeeper<ThemeDesign>("a", port);
		keeper.change(body("one"));
		outbox.put("me", keeper, port);
		await settled();
		keeper.drop();
		outbox.take(keeper);
		outbox.again(keeper);
		jest.advanceTimersByTime(RETRY_AFTER_MS * 4);
		await settled();
		expect(sent).toHaveLength(1);
		expect(outbox.all()).toEqual([]);
	});

	test("the list shows their changes, not the older look", () => {
		const { port } = server(1);
		const outbox = new DraftOutbox<ThemeDesign>();
		const keeper = new DraftKeeper<ThemeDesign>("a", port);
		const changed = body("new name");
		keeper.change(changed);
		outbox.put("me", keeper, port);
		const other = design("b", "other");
		const [first, second] = withLeft(
			[design("a", "old name"), other],
			outbox.all()
		);
		expect(first).toMatchObject({ draft: changed.look, name: "new name" });
		expect(second).toBe(other);
	});
});

describe("what is left after a save or a revert", () => {
	const saved = body("one").look;

	test("nothing, when the page shows what the server has", () => {
		expect(
			restOf({ look: saved, name: "one ", saved }, { name: "one" })
		).toBeNull();
	});

	test("a look or a name that was changed meanwhile", () => {
		const look = { ...saved, motion: "snow" } as DraftBody["look"];
		expect(restOf({ look, name: "one", saved }, { name: "one" })).toEqual({
			look,
			name: "one",
		});
		expect(
			restOf({ look: saved, name: "two", saved }, { name: "one" })
		).toEqual({ look: saved, name: "two" });
	});
});
