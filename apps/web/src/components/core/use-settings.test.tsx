/// <reference types="bun" />

// The settings the page read are there in the first draw (#3115), so the
// server's HTML holds them.
import { describe, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";

import { SAMPLE_SETTINGS } from "@/app/(site)/settings/general/general-sample";
import type { SettingsResponse } from "@/components/core/types";

import { useSettings } from "./use-settings";

function Name({ initial }: { initial?: SettingsResponse }) {
	const { data, isPending } = useSettings(initial);
	return <p>{isPending ? "loading" : data?.identity.name}</p>;
}

const html = (initial?: SettingsResponse) =>
	renderToStaticMarkup(
		<QueryClientProvider client={new QueryClient()}>
			<Name initial={initial} />
		</QueryClientProvider>
	);

describe("useSettings", () => {
	test("the first draw has what the page read", () => {
		expect(html(SAMPLE_SETTINGS)).toBe("<p>Sample Pyro</p>");
	});

	test("without it, the browser loads them", () => {
		expect(html()).toBe("<p>loading</p>");
	});
});
