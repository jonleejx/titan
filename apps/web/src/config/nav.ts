import { ACCOUNT_MENU_ROWS } from "./account-menu";
import { MAIN_TAB_HREFS } from "./main-tabs";
import { navGroups } from "./nav-groups";
import type { NavChild, NavEntry, NavGroup, NavItem } from "./nav-types";

export { navGroups } from "./nav-groups";
export {
	internalItems,
	isActivePath,
	isChildOpen,
	isInSection,
	isNavVisible,
	isOpenHref,
} from "./nav-rules";
export type {
	ExternalNavItem,
	NavChild,
	NavEntry,
	NavGroup,
	NavItem,
	NavLink,
} from "./nav-types";

/**
 * The server list. It has no row of its own: the rail's blue Play button and
 * the phone's lightning button lead there and light up on it, so its pages
 * do not open or mark "More" either. While no game server is registered the
 * section is held off (the `servers` switch): both buttons are gone and the
 * palette drops its entries.
 */
export const PLAY_HREF = "/servers";

/**
 * The rail's first level after the main tabs (#742, revised 18 Dec): one
 * short list, most used first, with no section names or dividers. The
 * Outpost comes right after the Market, and the Loadout and the Bank between
 * the Inventory and the Shop (#1635). Petdex and Weapondex are subitems of the
 * Inventory (INVENTORY_DEX, #6860). Guilds only shows while the API serves guilds. Home,
 * Search and the main tabs (Community, Chat and Market: main-tabs.ts; Stats,
 * Maps and Events sit under Community) come first. The bell sits beside the
 * account button (rail-account.tsx, the phone bar), Studio in the account
 * menu, and every other page there too ("Explore" signed out), so "More" is
 * empty and gone. Each href is an item of `navGroups`. No "/servers": the
 * rail's blue Play button and the phone's lightning button open the server
 * list (rail-play.tsx, bottom-tabs.tsx). The player can hide and move each
 * row and subitem (Customise), also into the account menu
 * (config/nav-places.ts).
 */
export const PRIMARY_NAV_HREFS: readonly string[] = [
	"/outpost",
	"/guilds",
	"/arcade",
	"/arcade/giveaways",
	"/contracts",
	"/battlepass",
	"/inventory",
	"/loadout",
	"/bank",
	"/shop",
	"/plus",
	"/workshop",
	"/downloads",
];

/**
 * Petdex and Weapondex: the first subitems of the Inventory (#6860), sections
 * with an address and tabs of their own. A visitor does not see the Inventory,
 * so they stand in its place (VISITOR_RULES in nav-places.ts).
 */
export const INVENTORY_DEX: readonly string[] = ["/pets", "/weapons"];
export const INVENTORY_HREF = "/inventory";

/**
 * Home, then Search, have their own place at the top of the rail and the
 * drawer, and the main tabs right under them (nav-list.tsx).
 */
const isPrimary = (item: NavEntry) =>
	PRIMARY_NAV_HREFS.includes(item.href) ||
	INVENTORY_DEX.includes(item.href) ||
	MAIN_TAB_HREFS.has(item.href) ||
	item.href === "/search" ||
	item.href === "/";

/** The catalog items at these addresses, in this order. */
const catalogItems = (hrefs: readonly string[]): NavItem[] =>
	hrefs.flatMap((href) =>
		navGroups.flatMap((group) =>
			group.items.filter(
				(item): item is NavItem => !item.external && item.href === href
			)
		)
	);

/** Petdex and Weapondex as the catalog has them, with their pages. */
export const dexNav: NavItem[] = catalogItems(INVENTORY_DEX);

/** An item as a subitem of another one, its pages under it. */
const asChild = ({ children, external: _, ...item }: NavItem): NavChild => ({
	...item,
	pages: children,
});

/** Rail entries of the first level, in `PRIMARY_NAV_HREFS` order. */
export const primaryNav: NavItem[] = catalogItems(PRIMARY_NAV_HREFS).map(
	(item) =>
		item.href === INVENTORY_HREF
			? {
					...item,
					children: [...dexNav.map(asChild), ...(item.children ?? [])],
				}
			: item
);

/** "More" names a few catalog groups for what is left of them in the rail. */
const MORE_TITLES: Record<string, string> = {
	Home: "Discover",
};

/**
 * Pages kept off the rail but not moved anywhere: they are reached from the
 * cards and tasks that lead to them, and the command palette still finds them.
 */
const RAIL_HIDDEN = new Set<string>(["/dailies", "/rebirth"]);

/** Notifications has its own button: the bell beside the account (#742). */
const BELL_HREF = "/notifications";

/**
 * The groups of the "More" section: every entry that is not first level,
 * except the server list (Play leads there; its Random join is a button on
 * that page), the main tabs and their pages, the pages of the account menu ("Explore" signed
 * out), the bell, Dailies and Rebirth. Today that leaves nothing, so the rail shows no "More";
 * a new catalog page lands here until it gets a place. The command palette
 * still lists them all.
 */
export const moreNavGroups: NavGroup[] = navGroups
	.map((group) => ({
		items: group.items.filter(
			(item) =>
				!(
					isPrimary(item) ||
					item.href === PLAY_HREF ||
					item.href === BELL_HREF ||
					ACCOUNT_MENU_ROWS.has(item.href) ||
					RAIL_HIDDEN.has(item.href)
				)
		),
		title: MORE_TITLES[group.title] ?? group.title,
	}))
	.filter((group) => group.items.length > 0);
