// What a player can buy, read live from Alchemy's public catalog
// (titantf/titan#672): the sizes made for TF2, the places that are open and
// what each size costs in each place. Nothing is typed in here. The startup
// prices (support/startups/prices.ts) read the same copy.
import { DomainError } from "@hype/contracts/errors";
import type {
	ServerShop,
	ShopPlace,
	ShopPrice,
	ShopSize,
} from "@hype/contracts/sponsored-server-shop";

import { type Env, panelOrigin } from "../../hosts/targets";

const PUBLIC_ALCHEMY_API = "https://alchemy-api.titan.tf";
/** Without this Alchemy leaves out its Azure regions. */
const CAPABILITIES = "regions-azure";
const GAME = "tf2";
const TTL_MS = 5 * 60_000;
/** After a failed read the old copy serves this long before the next try. */
const RETRY_MS = 30_000;
const TIMEOUT_MS = 5000;

/** 503 while Alchemy's catalog has never been read. */
export const pricesUnavailable = (cause: unknown) =>
	new DomainError(
		503,
		"PRICES_UNAVAILABLE",
		"Prices are not available right now. Please try again in a few minutes.",
		undefined,
		{ cause }
	);

/* --------------------------------- reading -------------------------------- */

let cached: { catalog: unknown; until: number } | null = null;
let pending: Promise<unknown> | null = null;

async function fetchCatalog(): Promise<unknown> {
	// Optional, like the other panel settings (servers/hosts/targets.ts).
	const env: Env = process.env;
	const origin = panelOrigin(env.ALCHEMY_API_URL) ?? PUBLIC_ALCHEMY_API;
	const res = await fetch(`${origin}/api/catalog?caps=${CAPABILITIES}`, {
		headers: { accept: "application/json" },
		signal: AbortSignal.timeout(TIMEOUT_MS),
	});
	if (!res.ok) {
		throw new Error(`Alchemy catalog ${res.status}`);
	}
	const catalog = (await res.json()) as { plans?: unknown } | null;
	if (!Array.isArray(catalog?.plans)) {
		throw new Error("Alchemy catalog has no plans");
	}
	return catalog;
}

/**
 * Alchemy's catalog as it was sent, kept for five minutes. When Alchemy cannot
 * be reached the last good copy stays; with none yet this is a 503.
 */
export async function alchemyCatalog(now = Date.now()): Promise<unknown> {
	if (cached && now < cached.until) {
		return cached.catalog;
	}
	pending ??= fetchCatalog().finally(() => {
		pending = null;
	});
	try {
		const catalog = await pending;
		cached = { catalog, until: now + TTL_MS };
		return catalog;
	} catch (error) {
		if (!cached) {
			throw pricesUnavailable(error);
		}
		cached = { ...cached, until: now + RETRY_MS };
		return cached.catalog;
	}
}

/** Tests: forget the copy, so the next call reads it again. */
export function forgetCatalog(): void {
	cached = null;
}

/* ---------------------------------- shop ---------------------------------- */

type Shop = Pick<ServerShop, "places" | "prices" | "sizes">;

/** The fields used here; all of them come from outside, so none is trusted. */
interface RawCatalog {
	locationPriceZones?: Record<string, unknown>;
	locations?: unknown;
	openLocations?: unknown;
	plans?: unknown;
	salePauses?: { plans?: unknown };
}

interface RawPlan {
	id?: unknown;
	locations?: unknown;
	memoryMb?: unknown;
	name?: unknown;
	recommendedFor?: unknown;
	sellable?: unknown;
	vcpu?: unknown;
	zonePrices?: Record<string, { priceMonthlyCents?: unknown } | undefined>;
}

const listOf = (value: unknown): unknown[] =>
	Array.isArray(value) ? value : [];

const isCount = (value: unknown): value is number =>
	typeof value === "number" && Number.isFinite(value) && value > 0;

function toSize(plan: RawPlan): ShopSize | null {
	const sold =
		plan.sellable === true && listOf(plan.recommendedFor).includes(GAME);
	if (!(sold && typeof plan.id === "string" && isCount(plan.memoryMb))) {
		return null;
	}
	return {
		id: plan.id,
		memoryMb: plan.memoryMb,
		name: typeof plan.name === "string" ? plan.name : plan.id,
		vcpu: isCount(plan.vcpu) ? plan.vcpu : 0,
	};
}

function toPlace(raw: unknown): ShopPlace | null {
	const { city, country, id } = (raw ?? {}) as Record<string, unknown>;
	return typeof id === "string" &&
		typeof city === "string" &&
		typeof country === "string"
		? { city, country, id }
		: null;
}

/** The open places of the catalog. */
function openPlaces(catalog: RawCatalog): ShopPlace[] {
	const open = catalog.openLocations;
	return listOf(catalog.locations)
		.map(toPlace)
		.filter(
			(place): place is ShopPlace =>
				place !== null && (!Array.isArray(open) || open.includes(place.id))
		);
}

/** Sizes Alchemy does not sell in a price zone for now, as "size zone". */
function pausedPairs(catalog: RawCatalog): Set<string> {
	return new Set(
		listOf(catalog.salePauses?.plans).map((raw) => {
			const { planId, zone } = (raw ?? {}) as Record<string, unknown>;
			return `${planId} ${zone}`;
		})
	);
}

/** What one size costs in each place that sells it. */
function pricesOf(
	plan: RawPlan,
	sizeId: string,
	places: ShopPlace[],
	catalog: RawCatalog
): ShopPrice[] {
	const paused = pausedPairs(catalog);
	const prices: ShopPrice[] = [];
	for (const { id: placeId } of places) {
		const zone = catalog.locationPriceZones?.[placeId];
		if (typeof zone !== "string" || paused.has(`${sizeId} ${zone}`)) {
			continue;
		}
		const monthlyCents = plan.zonePrices?.[zone]?.priceMonthlyCents;
		if (listOf(plan.locations).includes(placeId) && isCount(monthlyCents)) {
			prices.push({ monthlyCents: Math.round(monthlyCents), placeId, sizeId });
		}
	}
	return prices;
}

/** What the catalog sells for TF2: only sizes and places that have a price. */
export function pickShop(raw: unknown): Shop {
	const catalog = (raw ?? {}) as RawCatalog;
	const places = openPlaces(catalog);
	const offers = listOf(catalog.plans)
		.flatMap((rawPlan) => {
			const plan = (rawPlan ?? {}) as RawPlan;
			const size = toSize(plan);
			const prices = size ? pricesOf(plan, size.id, places, catalog) : [];
			return size && prices.length > 0
				? [
						{
							from: Math.min(...prices.map((price) => price.monthlyCents)),
							prices,
							size,
						},
					]
				: [];
		})
		.sort((a, b) => a.from - b.from);
	const prices = offers.flatMap((offer) => offer.prices);
	const sold = new Set(prices.map((price) => price.placeId));
	return {
		places: places.filter((place) => sold.has(place.id)),
		prices,
		sizes: offers.map((offer) => offer.size),
	};
}

/** The sizes, places and monthly prices a player can choose from now. */
export async function shopCatalog(): Promise<Shop> {
	return pickShop(await alchemyCatalog());
}
