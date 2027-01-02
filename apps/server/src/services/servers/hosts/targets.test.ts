// Which Alchemy key reaches which server (titantf/titan#672): a bought server
// only through the key that sold it, and no key does another one's work.
import { describe, expect, test } from "bun:test";

import {
	type Env,
	resolveTarget,
	shopPanel,
	shopTarget,
	testPanel,
} from "./targets";

const ID = "0123456789abcdef01234567";
const ROW = "aaaaaaaaaaaaaaaaaaaaaaaa";
const env: Env = {
	ALCHEMY_API_KEY: "live",
	ALCHEMY_API_URL: "https://panel.example",
	ALCHEMY_SHOP_API_KEY: "shop",
	ALCHEMY_TEST_API_KEY: "test",
};

describe("the key that sells servers", () => {
	test("is its own key, on an https address", () => {
		expect(shopPanel(env)).toEqual({
			baseUrl: "https://panel.example",
			token: "shop",
		});
		for (const wrong of [
			{ ALCHEMY_SHOP_API_KEY: undefined },
			{ ALCHEMY_SHOP_API_KEY: " live " },
			{ ALCHEMY_SHOP_API_KEY: "test" },
			{ ALCHEMY_API_URL: undefined },
			{ ALCHEMY_API_URL: "http://panel.example" },
		]) {
			expect(shopPanel({ ...env, ...wrong })).toBeNull();
			expect(shopTarget({ ...env, ...wrong }, ID)).toBeNull();
		}
	});

	test("never makes test servers", () => {
		expect(testPanel(env)?.token).toBe("test");
		expect(testPanel({ ...env, ALCHEMY_TEST_API_KEY: "shop" })).toBeNull();
	});

	test("only takes an Alchemy id", () => {
		expect(shopTarget(env, ID)).toMatchObject({
			kind: "alchemy",
			remoteId: ID,
			token: "shop",
			writes: true,
		});
		expect(shopTarget(env, "../admin")).toBeNull();
	});
});

describe("the panel of a registry row", () => {
	test("a bought server uses the shop key and may be changed", () => {
		const { problem, target } = resolveTarget(
			{ _id: ROW, alchemyId: ID, alchemyKey: "shop" },
			env
		);
		expect(problem).toBeNull();
		expect(target).toMatchObject({ token: "shop", writes: true });
	});

	test("a bought server never falls back to the live key", () => {
		const { problem, target } = resolveTarget(
			{ _id: ROW, alchemyId: ID, alchemyKey: "shop" },
			{ ...env, ALCHEMY_SHOP_API_KEY: undefined, ALCHEMY_WRITES: "on" }
		);
		expect(target).toBeNull();
		expect(problem).toContain("bought servers");
	});

	test("every other row stays on the live key, read only by default", () => {
		for (const alchemyKey of [undefined, null, "live"]) {
			const { target } = resolveTarget(
				{ _id: ROW, alchemyId: ID, alchemyKey },
				env
			);
			expect(target).toMatchObject({ token: "live", writes: false });
		}
	});
});
