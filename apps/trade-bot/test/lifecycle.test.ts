// The end of the process waits for alerts on their way, at most five seconds,
// and the stop itself never waits for them (#6587).
import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";

import { createLifecycle, ExitCode } from "../src/lifecycle";
import { captureLogger } from "./fixtures";

beforeEach(() => {
	jest.useFakeTimers();
});

afterEach(() => {
	jest.useRealTimers();
});

/** Let everything that is ready run. */
const flush = async () => {
	for (let i = 0; i < 30; i += 1) {
		// biome-ignore lint/performance/noAwaitInLoops: one microtask after the other
		await Promise.resolve();
	}
};

function setup(answer: (event: string) => unknown) {
	const alerts: string[] = [];
	const codes: number[] = [];
	const ran: string[] = [];
	const life = createLifecycle({
		alert: (event) => {
			alerts.push(event);
			return answer(event);
		},
		exit: (code) => codes.push(code),
		logger: captureLogger().logger,
	});
	life.onStop("timers", () => ran.push("timers"));
	life.onStop("steam", () => ran.push("steam"));
	return { alerts, codes, life, ran };
}

const never = () => new Promise<void>(() => undefined);

describe("a fatal stop and its alert", () => {
	test("work stops at once, the exit waits until the alert is out", async () => {
		const { promise, resolve } = Promise.withResolvers<void>();
		const { alerts, codes, life, ran } = setup(() => promise);
		life.fatal("lease-lost", ExitCode.LeaseHeld);
		expect(alerts).toEqual(["bot.fatal"]);
		expect(life.stopping).toBe(true);
		expect(ran).toEqual(["timers"]); // in the same tick
		await flush();
		expect(ran).toEqual(["timers", "steam"]);
		jest.advanceTimersByTime(4000);
		await flush();
		expect(codes).toEqual([]);
		resolve();
		await flush();
		expect(codes).toEqual([ExitCode.LeaseHeld]);
		expect(ran).toEqual(["timers", "steam"]); // nothing more in that time
	});

	test("an alert without an answer holds the exit for five seconds", async () => {
		const { codes, life } = setup(never);
		life.fatal("wrong-steam-account");
		await flush();
		jest.advanceTimersByTime(4999);
		await flush();
		expect(codes).toEqual([]);
		jest.advanceTimersByTime(1);
		await flush();
		expect(codes).toEqual([ExitCode.Fatal]);
	});

	test("the time the steps take counts: no five seconds on top", async () => {
		const { codes, life } = setup(never);
		const { promise, resolve } = Promise.withResolvers<void>();
		life.onStop("slow", () => promise);
		life.fatal("compromise-signal");
		await flush();
		jest.advanceTimersByTime(6000);
		await flush();
		expect(codes).toEqual([]);
		resolve();
		await flush();
		expect(codes).toEqual([ExitCode.Fatal]);
	});

	test("an alert sent just before (security.sent_offer) gets out too", async () => {
		const { promise, resolve } = Promise.withResolvers<void>();
		const { alerts, codes, life } = setup((event) =>
			event === "security.sent_offer" ? promise : undefined
		);
		life.alert("security.sent_offer", { offerId: "77" });
		life.fatal("compromise-signal");
		await flush();
		expect(alerts).toEqual(["security.sent_offer", "bot.fatal"]);
		expect(codes).toEqual([]);
		resolve();
		await flush();
		expect(codes).toEqual([ExitCode.Fatal]);
	});

	test("an alert that fails, or none at all, does not hold the exit", async () => {
		const failing = [
			() => {
				throw new Error("broken");
			},
			() => Promise.reject(new Error("down")),
		];
		for (const answer of failing) {
			const { codes, life } = setup(answer);
			life.fatal("lease-held", ExitCode.LeaseHeld);
			// biome-ignore lint/performance/noAwaitInLoops: one case after the other
			await flush();
			expect(codes).toEqual([ExitCode.LeaseHeld]);
		}
		const { codes, life } = setup(never);
		life.shutdown("SIGTERM");
		await flush();
		expect(codes).toEqual([ExitCode.Ok]);
	});
});
