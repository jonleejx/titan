/// <reference types="bun" />

// The first setup asks for a code from the account's email, and that address
// cannot be changed before a second step is set up. Somebody whose inbox is
// gone must read on the page who can help.
import { describe, expect, test } from "bun:test";
import type { SetupEmail, TwoStepStatus } from "@hype/contracts/two-step";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";

import { FirstMethod } from "./first-method";
import type { MethodSetup } from "./use-method-setup";

const HELP = "Ask an owner for help.";
const nothing = () => undefined;

const html = (email: SetupEmail["state"] | null) => {
	const status: TwoStepStatus = {
		app: null,
		confirmedUntil: null,
		email: email && {
			address: "a•••@example.test",
			canSendAt: null,
			state: email,
		},
		enforceAt: "2027-01-01T00:00:00.000Z",
		freshSignIn: true,
		passkeys: [],
		recovery: null,
		role: "mod",
		state: "setup",
	};
	const method = {
		addingPasskey: false,
		addPasskey: nothing,
		busy: false,
		startApp: nothing,
	} as unknown as MethodSetup;
	return renderToStaticMarkup(
		<QueryClientProvider client={new QueryClient()}>
			<FirstMethod
				back="/two-step"
				method={method}
				onSend={nothing}
				status={status}
			/>
		</QueryClientProvider>
	);
};

describe("the first second step", () => {
	test("a lost inbox has a way on, before and after the mail", () => {
		const before = html("needed");
		expect(before).toContain("Confirm your email");
		expect(before).toContain(HELP);
		const after = html("sent");
		expect(after).toContain("Enter the code from your email");
		expect(after).toContain(HELP);
	});

	test("without a code by email nobody reads about it", () => {
		for (const page of [html("done"), html(null)]) {
			expect(page).toContain("Choose your second step");
			expect(page).not.toContain(HELP);
		}
	});
});
