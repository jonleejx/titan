import { describe, expect, test } from "bun:test";

import {
	clientErrorReport,
	crashReportsAllowed,
	createReportGate,
	sendClientError,
} from "./client-errors";

describe("client error reports", () => {
	test("the report carries the build, the request id and a bounded stack", () => {
		const error = Object.assign(new TypeError("x is undefined"), {
			requestId: "req-12345678",
		});
		error.stack = "s".repeat(10_000);
		const report = clientErrorReport(error, "0.1.0");
		expect(report).toMatchObject({
			app: "extension",
			message: "x is undefined",
			name: "TypeError",
			requestId: "req-12345678",
			route: "popup",
			version: "0.1.0",
		});
		expect(report.stack?.length).toBe(4000);
	});

	test("the report does not carry the id Firefox gives each install", () => {
		const id = "0f6a1c52-8f0e-4f0b-9f58-6c1f1f0a7b11";
		const error = new Error(`no moz-extension://${id}/popup.html`);
		error.stack = `load@moz-extension://${id}/chunks/popup.js:1:20\nat chrome-extension://abcdefghijklmnop/background.js:2:3`;
		const report = clientErrorReport(error, "0.1.0");
		expect(report.message).toBe("no moz-extension://id/popup.html");
		expect(report.stack).toBe(
			"load@moz-extension://id/chunks/popup.js:1:20\nat chrome-extension://id/background.js:2:3"
		);
	});

	test("Firefox sends reports only when the player allowed them", () => {
		expect(
			crashReportsAllowed({
				data_collection: ["authenticationInfo", "technicalAndInteraction"],
			})
		).toBe(true);
		expect(
			crashReportsAllowed({ data_collection: ["authenticationInfo"] })
		).toBe(false);
		expect(crashReportsAllowed({ permissions: ["alarms"] })).toBe(false);
	});

	test("the gate reports an error once and caps the total", () => {
		const gate = createReportGate(2);
		const a = new Error("a");
		expect(gate(a)).toBe(true);
		expect(gate(a)).toBe(false);
		expect(gate(new Error("b"))).toBe(true);
		expect(gate(new Error("c"))).toBe(false);
	});

	test("reports are sent without cookies and never throw", async () => {
		const calls: { init: RequestInit; url: string }[] = [];
		const ok = await sendClientError(
			"https://hype.example",
			clientErrorReport(new Error("boom"), "0.1.0"),
			{
				fetch: ((url: string, init: RequestInit) => {
					calls.push({ init, url });
					return Promise.resolve(new Response(null, { status: 204 }));
				}) as unknown as typeof fetch,
				headers: { "x-hype-client": "extension/0.1.0" },
			}
		);
		expect(ok).toBe(true);
		expect(calls[0]?.url).toBe("https://hype.example/api/core/client-errors");
		expect(calls[0]?.init.credentials).toBe("omit");
		expect(calls[0]?.init.method).toBe("POST");
		const failing = await sendClientError(
			"https://hype.example",
			clientErrorReport(new Error("boom"), "0.1.0"),
			{
				fetch: (() =>
					Promise.reject(new Error("offline"))) as unknown as typeof fetch,
			}
		);
		expect(failing).toBe(false);
	});
});
