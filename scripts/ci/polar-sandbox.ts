#!/usr/bin/env bun
/**
 * The products and the webhook of one `polar-sandbox.yml` run (#1566, #501),
 * always on Polar's sandbox: `polarSandbox` has a fixed address, so a live
 * token is refused, and `POLAR_SERVER=production` stops before any request.
 *
 *   bun scripts/ci/polar-sandbox.ts up     # products + webhook → GITHUB_ENV
 *   bun scripts/ci/polar-sandbox.ts down   # removes what `up` and the run made
 *
 * The sandbox organization is shared: `down` only touches the customers of this
 * run's products, its webhook and the products themselves.
 */
import { appendFileSync } from "node:fs";

import { polarSandbox } from "../../packages/auth/src/lib/payments";

const EVENTS = [
	"order.paid",
	"order.refunded",
	"subscription.active",
	"subscription.canceled",
	"subscription.updated",
	"subscription.revoked",
];
/** $2.39, the price Titan+ had by card before. */
const PRICE_CENTS = 239;
/** A pack for the test only: the owner sets the real one. */
const GEM_PACK = { cents: 499, gems: 500 } as const;

function need(name: string): string {
	const value = process.env[name];
	if (!value) {
		throw new Error(`${name} is not set`);
	}
	return value;
}

const polar = <T>(
	method: "DELETE" | "GET" | "PATCH" | "POST",
	path: string,
	body?: unknown
): Promise<T> =>
	polarSandbox<T>({ body, method, path, token: need("POLAR_ACCESS_TOKEN") });

/** A live token gets no further than this one read. */
async function assertSandboxToken() {
	try {
		await polar("GET", "/products/?limit=1");
	} catch (error) {
		throw new Error(
			"Polar's sandbox did not take the token. POLAR_SANDBOX_ACCESS_TOKEN must come from sandbox.polar.sh, never from the live account.",
			{ cause: error }
		);
	}
}

const fixedPrice = (cents: number) => [
	{ amount_type: "fixed", price_amount: cents, price_currency: "usd" },
];

async function up() {
	const origin = need("POLAR_E2E_ORIGIN");
	const out = need("GITHUB_ENV");
	const save = (name: string, value: string) =>
		appendFileSync(out, `${name}=${value}\n`);
	await assertSandboxToken();
	const plus = await polar<{ id: string }>("POST", "/products/", {
		description:
			"A monthly subscription for perks in game and on the website. Cancel any time.",
		metadata: { titan_e2e: "true" },
		name: "Titan+",
		prices: fixedPrice(PRICE_CENTS),
		recurring_interval: "month",
	});
	save("POLAR_PRODUCT_TITAN_PLUS", plus.id);
	// Without an interval it is paid once.
	const gems = await polar<{ id: string }>("POST", "/products/", {
		description:
			"Gems for spending on the website. They can not be withdrawn as items.",
		metadata: { gems: GEM_PACK.gems, titan_e2e: "true" },
		name: `${GEM_PACK.gems} gems`,
		prices: fixedPrice(GEM_PACK.cents),
	});
	save("POLAR_PRODUCT_GEMS", gems.id);
	const endpoint = await polar<{ id: string; secret: string }>(
		"POST",
		"/webhooks/endpoints",
		{
			api_version: "2026-10",
			events: EVENTS,
			format: "raw",
			name: "titan e2e",
			url: `${origin}/api/auth/polar/webhooks`,
		}
	);
	console.log(`::add-mask::${endpoint.secret}`);
	save("POLAR_E2E_ENDPOINT", endpoint.id);
	save("POLAR_WEBHOOK_SECRET", endpoint.secret);
	console.log(`Products ${plus.id} and ${gems.id}, webhook ${endpoint.id}`);
}

/** One step of the clean-up: a failure is told, and the rest still runs. */
async function remove(what: string, work: () => Promise<unknown>) {
	try {
		await work();
		console.log(`removed: ${what}`);
	} catch (error) {
		process.exitCode = 1;
		console.error(`NOT removed: ${what}: ${(error as Error).message}`);
	}
}

/**
 * Who bought this run's product. A gem pack is an order without a
 * subscription; deleting a customer also ends a subscription.
 */
async function removeCustomers(list: "orders" | "subscriptions", id: string) {
	const { items } = await polar<{ items: { customer_id: string }[] }>(
		"GET",
		`/${list}/?product_id=${id}&limit=100`
	);
	const customers = [...new Set(items.map((item) => item.customer_id))];
	await Promise.all(
		customers.map((customer) =>
			remove(`customer ${customer}`, () =>
				polar("DELETE", `/customers/${customer}`)
			)
		)
	);
}

async function removeProduct(
	list: "orders" | "subscriptions",
	id: string | undefined
) {
	if (!id) {
		return;
	}
	await remove(`customers of ${id}`, () => removeCustomers(list, id));
	await remove(`product ${id}`, () =>
		polar("PATCH", `/products/${id}`, { is_archived: true })
	);
}

async function down() {
	const endpoint = process.env.POLAR_E2E_ENDPOINT;
	if (endpoint) {
		await remove(`webhook ${endpoint}`, () =>
			polar("DELETE", `/webhooks/endpoints/${endpoint}`)
		);
	}
	await removeProduct("subscriptions", process.env.POLAR_PRODUCT_TITAN_PLUS);
	await removeProduct("orders", process.env.POLAR_PRODUCT_GEMS);
}

if (process.env.POLAR_SERVER === "production") {
	throw new Error("POLAR_SERVER is production: this script is sandbox only");
}
const [, , command] = process.argv;
if (command === "up") {
	await up();
} else if (command === "down") {
	await down();
} else {
	throw new Error("usage: polar-sandbox.ts up | down");
}
