// Sponsored server prices, read live from Alchemy's plan catalog
// (titantf/titan#672). Nothing is typed in here: the plan is the cheapest
// sellable Alchemy plan made for TF2 (Small today), a term costs the monthly
// price times its months (Alchemy has no term prices), and keys are the USD
// price over the site key price (#460), rounded up.
//
// A startup order asks for the Europe base price in every region. Servers bought
// on the site pay the price of their place (servers/sponsored/shop/catalog.ts,
// which also reads and keeps the catalog for this file).
import { STARTUP_PLANS, type StartupPlan } from "@hype/db";
import { getStock } from "../../commerce/exchange";
import {
	alchemyCatalog,
	pricesUnavailable,
} from "../../servers/sponsored/shop/catalog";
import { keysFor, STARTUP_PLAN_INFO } from "../constants";

const GAME = "tf2";

/** The Alchemy plan a sponsored server runs on, with its monthly USD price. */
export interface HostingPlan {
	id: string;
	memoryMb: number;
	monthlyCents: number;
	name: string;
	vcpu: number;
}

interface CatalogPlan {
	id?: unknown;
	memoryMb?: unknown;
	name?: unknown;
	priceMonthlyCents?: unknown;
	recommendedFor?: unknown;
	sellable?: unknown;
	vcpu?: unknown;
}

/** The last good plan, for a catalog that suddenly has none for TF2. */
let last: HostingPlan | null = null;
/** Set by tests only. */
let fixed: HostingPlan | null = null;

const isCount = (v: unknown): v is number =>
	typeof v === "number" && Number.isFinite(v) && v > 0;

function toPlan(p: CatalogPlan): HostingPlan | null {
	const made =
		Array.isArray(p.recommendedFor) && p.recommendedFor.includes(GAME);
	if (!(p.sellable === true && made && typeof p.id === "string")) {
		return null;
	}
	if (!(isCount(p.priceMonthlyCents) && isCount(p.memoryMb))) {
		return null;
	}
	return {
		id: p.id,
		memoryMb: p.memoryMb,
		monthlyCents: Math.round(p.priceMonthlyCents),
		name: typeof p.name === "string" ? p.name : p.id,
		vcpu: isCount(p.vcpu) ? p.vcpu : 0,
	};
}

/** The cheapest sellable plan made for TF2, or null when the catalog has none. */
export function pickHostingPlan(catalog: unknown): HostingPlan | null {
	const plans = (catalog as { plans?: unknown } | null)?.plans;
	if (!Array.isArray(plans)) {
		return null;
	}
	const usable = plans
		.map((p) => toPlan(p as CatalogPlan))
		.filter((p): p is HostingPlan => p !== null);
	usable.sort((a, b) => a.monthlyCents - b.monthlyCents);
	return usable[0] ?? null;
}

/**
 * The live hosting plan, from a catalog that is at most five minutes old. When
 * Alchemy cannot be reached the last good price stays; with none yet, ordering
 * waits (503).
 */
export async function hostingPlan(now = Date.now()): Promise<HostingPlan> {
	if (fixed) {
		return fixed;
	}
	const plan = pickHostingPlan(await alchemyCatalog(now)) ?? last;
	if (!plan) {
		throw pricesUnavailable(
			new Error("Alchemy catalog has no sellable TF2 plan")
		);
	}
	last = plan;
	return plan;
}

/** Tests: use this plan instead of asking Alchemy (null forgets it). */
export function rememberHostingPlan(plan: HostingPlan | null): void {
	fixed = plan;
	last = null;
}

/** USD price of a term: the monthly plan price times its months. */
export function termCents(plan: HostingPlan, term: StartupPlan): number {
	return plan.monthlyCents * STARTUP_PLAN_INFO[term].months;
}

/** The site key price in cents (#460), or null when none is set. */
export async function keyCents(): Promise<number | null> {
	const price = (await getStock()).key.priceCents;
	return price > 0 ? price : null;
}

/** Every term with its live USD price and key count, for /startups/meta. */
export async function startupPrices() {
	const [plan, key] = await Promise.all([hostingPlan(), keyCents()]);
	return {
		hosting: plan,
		keyCents: key,
		plans: STARTUP_PLANS.map((id) => {
			const cents = termCents(plan, id);
			return { cents, id, keys: keysFor(cents, key), ...STARTUP_PLAN_INFO[id] };
		}),
	};
}
