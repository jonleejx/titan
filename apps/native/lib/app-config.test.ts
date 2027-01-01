/// <reference types="bun" />
// What a build gets on top of app.json. Push on Android needs the Expo project
// id and the Firebase file (#6347); without them the config must not name them.
import { afterEach, describe, expect, test } from "bun:test";
import type { ConfigContext } from "expo/config";

import appConfig from "../app.config";

const NAMES = ["EAS_PROJECT_ID", "GOOGLE_SERVICES_FILE"] as const;
const before = NAMES.map((name) => [name, process.env[name]] as const);

function setEnv(name: (typeof NAMES)[number], value: string | undefined) {
	if (value === undefined) {
		delete process.env[name];
	} else {
		process.env[name] = value;
	}
}

const build = () =>
	appConfig({
		config: {
			android: { package: "tf.titan.hype" },
			name: "titan.tf",
			slug: "hype",
			version: "1.2.3",
		},
	} as ConfigContext);

afterEach(() => {
	for (const [name, value] of before) {
		setEnv(name, value);
	}
});

describe("app.config", () => {
	test("push settings reach the build when both are set", () => {
		setEnv("EAS_PROJECT_ID", "project-id");
		setEnv("GOOGLE_SERVICES_FILE", "/tmp/google-services.json");
		const config = build();
		expect(config.extra?.eas?.projectId).toBe("project-id");
		expect(config.android).toEqual({
			googleServicesFile: "/tmp/google-services.json",
			package: "tf.titan.hype",
			versionCode: 10_203,
		});
	});

	test("no push settings without them, also when they are empty", () => {
		for (const value of [undefined, ""]) {
			setEnv("EAS_PROJECT_ID", value);
			setEnv("GOOGLE_SERVICES_FILE", value);
			const config = build();
			expect(config.extra?.eas).toBeUndefined();
			expect(config.android).toEqual({
				package: "tf.titan.hype",
				versionCode: 10_203,
			});
		}
	});
});
