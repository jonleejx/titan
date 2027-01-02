// Tests only: an Alchemy in memory, in place of `fetch`, that sells servers the
// way the real one does (titantf/titan#672), and a purchase to start from.
import {
	mongoose,
	ServerPurchaseModel,
	type ServerPurchaseRow,
	ServerTemplateModel,
	UserModel,
} from "@hype/db";

import { forgetCatalog } from "./catalog";

export const SETTINGS = {
	ALCHEMY_API_KEY: "fake-live-key",
	ALCHEMY_API_URL: "https://panel.example",
	ALCHEMY_SHOP_API_KEY: "fake-shop-key",
	ALCHEMY_TEST_API_KEY: "fake-test-key",
	ALCHEMY_WEBHOOK_SECRET: "whsec_fake",
	SPONSORED_SALES: "on",
};
export const DAY = 86_400_000;
export const PRICE = 3499;
export const ADDRESS = "203.0.113.5:27015";

export interface FakeServer {
	billing: { cancelAtPeriodEnd: boolean; currentPeriodEnd: string | null };
	connectAddress: string | null;
	externalRef: string;
	id: string;
	status: string;
}

interface Call {
	body: Record<string, unknown> | null;
	method: string;
	/** Without the origin and `/api`. */
	path: string;
	ref: string | null;
}

const CATALOG = {
	locationPriceZones: { malaysiawest: "asia" },
	locations: [
		{ city: "Kuala Lumpur", country: "Malaysia", id: "malaysiawest" },
	],
	openLocations: ["malaysiawest"],
	plans: [
		{
			id: "spark",
			locations: ["malaysiawest"],
			memoryMb: 4096,
			name: "Spark",
			recommendedFor: ["tf2"],
			sellable: true,
			vcpu: 2,
			zonePrices: { asia: { priceMonthlyCents: PRICE } },
		},
	],
};

interface FakeAlchemy {
	/** Runs once, after the next answer was made and before it arrives. */
	afterAnswer: (() => unknown) | null;
	calls: Call[];
	/** How often a payment page was asked for again; part of its address. */
	checkouts: number;
	isDown: boolean;
	/** So many of the next checkouts are made, but their answer gets lost. */
	losesAnswers: number;
	/** The code it refuses every new server with. */
	refuses: string | null;
	servers: Map<string, FakeServer>;
}

const fresh = (): FakeAlchemy => ({
	afterAnswer: null,
	calls: [],
	checkouts: 1,
	isDown: false,
	losesAnswers: 0,
	refuses: null,
	servers: new Map(),
});

export const alchemy: FakeAlchemy = fresh();

/** "METHOD /path" of every call so far. */
export const callList = (): string[] =>
	alchemy.calls.map((call) => `${call.method} ${call.path}`);

/* --------------------------------- answers -------------------------------- */

const refuse = (status: number, code: string) =>
	Response.json({ error: { code, message: code } }, { status });

const byRef = (ref: unknown) =>
	[...alchemy.servers.values()].find((server) => server.externalRef === ref);

/** A server of this purchase at Alchemy; not paid unless `over` says so. */
export function addServer(
	externalRef: string,
	over: Partial<FakeServer> = {}
): FakeServer {
	const server: FakeServer = {
		billing: { cancelAtPeriodEnd: false, currentPeriodEnd: null },
		connectAddress: null,
		externalRef,
		id: String(new mongoose.Types.ObjectId()),
		status: "pending_payment",
		...over,
	};
	alchemy.servers.set(server.id, server);
	return server;
}

/** The player paid at the checkout: the server runs for 30 more days. */
export function pay(server: FakeServer): void {
	server.billing = {
		cancelAtPeriodEnd: false,
		currentPeriodEnd: new Date(Date.now() + 30 * DAY).toISOString(),
	};
	server.connectAddress = ADDRESS;
	server.status = "active";
}

function sell(body: Call["body"]): Response {
	const had = byRef(body?.externalRef);
	if (!had && alchemy.refuses) {
		return refuse(409, alchemy.refuses);
	}
	const server = had ?? addServer(String(body?.externalRef));
	if (alchemy.losesAnswers > 0) {
		alchemy.losesAnswers -= 1;
		throw new TypeError("the connection was lost");
	}
	const isUnpaid = server.status === "pending_payment";
	return Response.json({
		checkoutUrl: isUnpaid ? `https://pay.example/${server.id}` : null,
		server,
	});
}

function payAgain(server: FakeServer): Response {
	return server.status === "pending_payment"
		? Response.json({
				checkoutUrl: `https://pay.example/${server.id}?again=${alchemy.checkouts}`,
				server,
			})
		: refuse(409, "invalid_state");
}

function renew(server: FakeServer, action: string): Response {
	if (server.status === "pending_payment") {
		return refuse(409, "invalid_state");
	}
	server.billing.cancelAtPeriodEnd = action === "cancel";
	return Response.json(server.billing);
}

function answer({ body, method, path, ref }: Call): Response {
	if (path === "/catalog") {
		return Response.json(CATALOG);
	}
	if (path === "/partner/servers") {
		return sell(body);
	}
	if (path === "/servers") {
		const found = byRef(ref);
		return Response.json({ servers: found ? [found] : [] });
	}
	const [id = "", action = ""] = path.split("/servers/")[1]?.split("/") ?? [];
	const server = alchemy.servers.get(id);
	if (!server) {
		return refuse(404, "not_found");
	}
	if (action === "checkout") {
		return payAgain(server);
	}
	if (action) {
		return renew(server, action);
	}
	if (method === "DELETE") {
		alchemy.servers.delete(id);
	}
	return Response.json(server);
}

/* ----------------------------- start and stop ----------------------------- */

const realFetch = globalThis.fetch;
const oldEnv = new Map(
	Object.keys(SETTINGS).map((key) => [key, process.env[key]])
);

async function fakeFetch(
	input: Parameters<typeof fetch>[0],
	init?: RequestInit
): Promise<Response> {
	const url = new URL(String(input));
	const call: Call = {
		body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
		method: init?.method ?? "GET",
		path: url.pathname.replace("/api", ""),
		ref: url.searchParams.get("externalRef"),
	};
	alchemy.calls.push(call);
	if (alchemy.isDown) {
		throw new TypeError("nobody answers");
	}
	const response = answer(call);
	const after = alchemy.afterAnswer;
	alchemy.afterAnswer = null;
	await after?.();
	return response;
}

/** An open shop at an Alchemy without servers; before each test. */
export function startAlchemy(): void {
	Object.assign(process.env, SETTINGS);
	Object.assign(alchemy, fresh());
	forgetCatalog();
	globalThis.fetch = Object.assign(fakeFetch, {
		preconnect: realFetch.preconnect,
	});
}

export function stopAlchemy(): void {
	globalThis.fetch = realFetch;
	forgetCatalog();
	for (const [key, value] of oldEnv) {
		if (value === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = value;
		}
	}
}

/* ------------------------------- purchases -------------------------------- */

export const BUYER = new mongoose.Types.ObjectId();
export const BUYER_STEAM = "76561198000000672";

/** A template staff let sponsors pick. */
export async function offeredTemplate(): Promise<string> {
	const { _id } = await ServerTemplateModel.create({
		name: "MvM",
		sponsorPick: true,
	});
	return String(_id);
}

/** The account of the buyer: a server goes off when its owner has none. */
export const addBuyer = () =>
	UserModel.collection.updateOne(
		{ _id: BUYER },
		{ $set: { name: "Buyer" } },
		{ upsert: true }
	);

/** A purchase that waits for its payment, unless `over` says otherwise. */
export async function addPurchase(
	over: Record<string, unknown> = {}
): Promise<string> {
	await addBuyer();
	const { _id } = await ServerPurchaseModel.create({
		monthlyCents: PRICE,
		name: "My server",
		payment: "unpaid",
		placeId: "malaysiawest",
		placeName: "Kuala Lumpur, Malaysia",
		requestKey: crypto.randomUUID(),
		sizeId: "spark",
		sizeName: "Spark",
		steamId: BUYER_STEAM,
		templateId: new mongoose.Types.ObjectId(),
		userId: BUYER,
		...over,
	});
	return String(_id);
}

export async function readPurchase(id: string): Promise<ServerPurchaseRow> {
	const row = await ServerPurchaseModel.findById(id).lean<ServerPurchaseRow>();
	if (!row) {
		throw new Error(`no purchase ${id}`);
	}
	return row;
}
