/**
 * The boss packs of Slender Fortress on the Game modes page (titantf/titan#2740): which bosses can come with each pack of the vote,
 * read from the profiles the server loads (game/tf/addons/sourcemod/configs/sf2). scripts/game/docs-gen.ts writes and drift-checks
 * the table with the other generated docs.
 *
 * As sf2.smx does it: a boss is picked at random unless its profile says `enable_random_selection` 0, and it brings the bosses of
 * its `companions`. A pack with `autoload` is there on every map, so its bosses are named once, above the table.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { ROOT } from "./plugin-deps";

const SF2 = join(ROOT, "game/tf/addons/sourcemod/configs/sf2");
const PAGE = "apps/fumadocs/content/docs/servers/game-modes.mdx";
export const BOSSES_START =
	"{/* generated:slender-bosses:start — bun run docs:gen (scripts/game/docs-gen-slender.ts); do not edit by hand */}";
export const BOSSES_END = "{/* generated:slender-bosses:end */}";

/** A comment, a quoted word or a brace of a KeyValues file. */
const TOKEN = /\/\/[^\n]*|"([^"]*)"|([{}])/g;
const PACK_WORD = / Pack$/;

/** One block of a KeyValues file, keys in lower case. The first of two equal keys counts, as in SourceMod. */
type Block = Map<string, string | Block>;

export function keyValues(source: string): Block {
	const root: Block = new Map();
	const open = [root];
	let key: string | null = null;
	for (const [token, word, brace] of source.matchAll(TOKEN)) {
		if (token.startsWith("//")) {
			continue;
		}
		const block = open.at(-1) ?? root;
		if (brace === "}") {
			open.pop();
		} else if (key === null) {
			key = (word ?? "").toLowerCase();
		} else {
			const value = brace ? new Map() : (word ?? "");
			if (!block.has(key)) {
				block.set(key, value);
			}
			if (typeof value !== "string") {
				open.push(value);
			}
			key = null;
		}
	}
	return root;
}

const words = (block: Block, key: string) => {
	const value = block.get(key);
	return typeof value === "string" ? value : "";
};
const blocks = (block: Block | string | undefined) =>
	block instanceof Map
		? [...block].filter(
				(entry): entry is [string, Block] => entry[1] instanceof Map
			)
		: [];

/** The bosses of a pack folder by their profile name. A file that is all comments is switched off. */
function bossesOf(folder: string): Map<string, Block> {
	const dir = join(SF2, "profiles", "packs", folder);
	return new Map(
		readdirSync(dir)
			.filter((file) => file.endsWith(".cfg"))
			.flatMap((file) =>
				blocks(keyValues(readFileSync(join(dir, file), "utf8")))
			)
	);
}

/** The profile names in the groups of `companions`; sf2.smx brings one group, picked at random. */
const companionsOf = (boss: Block) =>
	blocks(boss.get("companions"))
		.map(([, group]) => group.get("bosses"))
		.flatMap((bosses) => (bosses instanceof Map ? [...bosses.values()] : []))
		.filter((id) => typeof id === "string")
		.map((id) => id.toLowerCase());

/** The names of the bosses that can come: the ones picked at random, and those they bring. */
export function namesThatCome(
	pack: Map<string, Block>,
	always: Map<string, Block> = new Map()
): string[] {
	const names = new Set<string>();
	for (const boss of pack.values()) {
		if (words(boss, "enable_random_selection") === "0") {
			continue;
		}
		names.add(words(boss, "name"));
		for (const id of companionsOf(boss)) {
			const helper = pack.get(id) ?? always.get(id);
			if (helper) {
				names.add(words(helper, "name"));
			}
		}
	}
	return [...names].sort((a, b) => a.localeCompare(b, "en"));
}

export interface BossPack {
	bosses: string[];
	name: string;
}

/** The bosses of every map, and the packs of the vote in the order of profiles_packs.cfg. */
export function bossPacks(): { always: string[]; voted: BossPack[] } {
	const [, file] = blocks(
		keyValues(readFileSync(join(SF2, "profiles_packs.cfg"), "utf8"))
	)[0] ?? ["", new Map()];
	const packs = blocks(file.get("packs")).map(([, pack]) => pack);
	const core = new Map(
		packs
			.filter((pack) => words(pack, "autoload") === "1")
			.flatMap((pack) => [...bossesOf(words(pack, "file"))])
	);
	const always = namesThatCome(core);
	const voted = packs
		.filter(
			(pack) =>
				words(pack, "show_in_vote") !== "0" && words(pack, "autoload") !== "1"
		)
		.map((pack) => ({
			bosses: namesThatCome(bossesOf(words(pack, "file")), core).filter(
				(name) => !always.includes(name)
			),
			name: words(pack, "name").replace(PACK_WORD, ""),
		}));
	return { always, voted };
}

export function renderBossPacks(): string {
	const { always, voted } = bossPacks();
	const list = new Intl.ListFormat("en-GB", { type: "conjunction" });
	return [
		BOSSES_START,
		"",
		`${list.format(always)} can come with every pack. These packs are in the vote:`,
		"",
		"| Pack | Its bosses |",
		"| --- | --- |",
		...voted.map(({ bosses, name }) => `| ${name} | ${bosses.join(", ")} |`),
		"",
		BOSSES_END,
	].join("\n");
}

/** The Game modes page with today's packs, by repo-relative path. */
export function slenderPages(): [string, string][] {
	const page = readFileSync(join(ROOT, PAGE), "utf8");
	const start = page.indexOf(BOSSES_START);
	const end = page.indexOf(BOSSES_END);
	if (start === -1 || end < start) {
		throw new Error(
			`${PAGE}: the generated:slender-bosses markers are missing`
		);
	}
	return [
		[
			PAGE,
			page.slice(0, start) +
				renderBossPacks() +
				page.slice(end + BOSSES_END.length),
		],
	];
}
