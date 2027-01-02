// Everybody from outside the team whose work is on titan.tf (#6998). One list
// for CONTRIBUTORS.md, the Contributors page and `!credits` in game.
//
// Rules: public names and links only, and every line has a source. Show a
// GitHub name and a Steam account together only when that person linked them
// publicly. After a change run `bun scripts/contributors/write.ts`.

/** `titan#3444`, `titan@0b46bbb2` (a commit) or a full address. */
export type Source = string;

/** An update on titan.tf/updates that has the work in it. Its slug never changes. */
export interface ContributorUpdate {
	slug: string;
	title: string;
}

export interface ContributorWork {
	/** The game mode or the part of titan.tf. */
	area: string;
	sources: Source[];
	/** The updates that brought it, which then name the person. */
	updates?: ContributorUpdate[];
	what: string;
}

/** Somebody with work in one of our repositories. */
export interface Contributor {
	/** GitHub name. */
	github: string;
	/** GitHub's number for the account: it stays when the name changes. */
	id: number;
	name: string;
	work: ContributorWork[];
}

/** Somebody whose art, map or sound titan.tf uses, without an account here. */
export interface Maker {
	/** Their own page, where the credits name one. */
	href?: string;
	name: string;
	source: Source;
	what: string;
}

const from = (repo: string, numbers: number[]): Source[] =>
	numbers.map((number) => `${repo}#${number}`);

const SUBTITLES: ContributorUpdate = {
	slug: "patch-2-1-65-machine-attacks-subtitles-2020-03-06",
	title: "Patch 2.1.65: Machine Attacks Subtitles",
};
const PETDEX: ContributorUpdate = {
	slug: "update-of-27-december-2026-12-27",
	title: "Pet expeditions and the Petdex",
};
const NEW_YEAR: ContributorUpdate = {
	slug: "update-of-1-january-2027-01-01",
	title: "Reactions on posts, and guild-only events and trades",
};

export const CONTRIBUTORS: readonly Contributor[] = [
	{
		github: "jonleejx",
		id: 374_247_695,
		name: "Sike",
		work: [
			{
				area: "Freak Fortress",
				sources: ["titan#3444", "titan@0b46bbb2"],
				what: "First balance of the x10 weapons, after a playtest",
			},
			{
				area: "Freak Fortress",
				sources: ["titan#3637", "titan@b8f2a188", "titan@150ef420"],
				what: "Second round of weapon balance",
			},
			{
				area: "Freak Fortress",
				sources: ["titan#4449", "titan#4687", "titan#4710", "titan@baaeba5d"],
				what: "Ullapool Caber, a stronger Epic Scout, and more weapons and bosses after a playtest",
			},
			{
				area: "Freak Fortress",
				sources: ["titan#5091", "titan#5319", "titan@826c8224"],
				what: "Health and rage of the bosses, Saxton Hale's damage and twelve weapons",
			},
			{
				area: "Freak Fortress",
				sources: ["titan#6333", "titan#6857", "titan@901ff65d"],
				what: "Market Gardener, Conniver's Kunai, Sticky Jumper and more weapons and bosses",
			},
			{
				area: "Freak Fortress",
				sources: ["titan#6298", "titan@d45d8087", "titan@ccaf2b9e"],
				updates: [NEW_YEAR],
				what: "Ideas that were built: sniper rifles outline the boss, the Disciplinary Action gives crits, a stab with the Kunai gives health",
			},
		],
	},
	{
		github: "jun01px2021-study",
		id: 267_192_596,
		name: "Jun",
		work: [
			{
				area: "Game servers",
				sources: ["titan#1590", "titan@3d18431f"],
				updates: [
					{
						slug: "easier-menus-and-commands-in-game-2026-12-24",
						title: "Easier menus and commands in game",
					},
				],
				what: "The !help menu with seven pages",
			},
			{
				area: "Game servers",
				sources: ["titan#1673", "titan@f9883b26"],
				what: "Instant achievements and strange farming on the idle server",
			},
			{
				area: "Game servers",
				sources: ["titan#1228", "titan@70bfc5a5"],
				what: "The list of x1000 server commands",
			},
			{
				area: "Game servers",
				sources: ["titan#3197", "titan#3198", "titan@b44e95d3"],
				what: "Three more maps and room for Bowling on the idle server",
			},
			{
				area: "Freak Fortress",
				sources: ["titan#2591", "titan@6ea9d9b5"],
				what: "Weapon values for the Spy, the Medic and the Soldier",
			},
			{
				area: "Bowling",
				sources: ["Bowling#8", "titan@b3450eea"],
				what: "Easier strikes",
			},
			{
				area: "Weapon Multipliers",
				sources: [
					"https://github.com/titantf/Weapon-Multipliers/commits?author=jun01px2021-study",
				],
				what: "Started the list of weapon suggestions",
			},
			{
				area: "Game servers",
				sources: from(
					"titan",
					[
						1098, 1099, 1162, 1163, 1259, 1260, 1295, 1387, 1965, 2075, 3578,
						5186,
					]
				),
				updates: [PETDEX],
				what: "Found faults that are fixed now: loot nobody could pick up, Legends that could not attack, models that made players invisible and more",
			},
			{
				area: "Website",
				sources: from("titan", [646, 1140, 1166, 5076, 5445]),
				what: "Found faults that are fixed now: missing items in the shop, tags, countries and guild progress",
			},
			{
				area: "Ideas",
				sources: from("titan", [794, 1141, 1225, 1385, 1386, 1664, 3577, 5446]),
				updates: [
					{
						slug: "send-your-screenshots-to-we-are-titan-2026-12-25",
						title: "Send your screenshots to We Are Titan",
					},
					{
						slug: "send-videos-to-the-we-are-titan-wall-2026-12-25",
						title: "Send videos to the We Are Titan wall",
					},
					{
						slug: "the-outpost-has-its-own-place-with-item-prices-2026-12-26",
						title: "The Outpost has its own place, with item prices",
					},
					PETDEX,
				],
				what: "Ideas that were built: more room on the Photo Wall, Donor and Backer medals, more for the idle server and guild quests",
			},
		],
	},
	{
		github: "Lecubon1",
		id: 104_142_790,
		name: "Lecubon",
		work: [
			{
				area: "Weapon Multipliers",
				sources: [
					"https://github.com/titantf/Weapon-Multipliers/commits?author=Lecubon1",
				],
				what: "The weapon strength list, and weapon suggestions",
			},
			{
				area: "Multi-Mod",
				sources: ["titan#6320"],
				updates: [NEW_YEAR],
				what: "Asked for a test of every mode on every map, which found faults that are fixed now",
			},
			{
				area: "Mann vs. Machine",
				sources: ["titan#714"],
				what: "Found that the voted next map was not played",
			},
		],
	},
	{
		github: "davidturner122",
		id: 86_281_396,
		name: "davidturner122",
		work: [
			{
				area: "Weapon Multipliers",
				sources: [
					"https://github.com/titantf/Weapon-Multipliers/commits?author=davidturner122",
				],
				what: "Weapon suggestions, the Amputator among them",
			},
		],
	},
	{
		github: "RoonMoonlight",
		id: 25_527_589,
		name: "Roon",
		work: [
			{
				area: "Machine Attacks",
				sources: from("Machine-Attacks-Subtitles", [17, 24, 25, 26]),
				updates: [SUBTITLES],
				what: "Better English for the whole story",
			},
			{
				area: "Game servers",
				sources: ["Saysounds#1"],
				what: "More chat sounds",
			},
		],
	},
	{
		github: "fk456",
		id: 56_162_813,
		name: "fk456",
		work: [
			{
				area: "Machine Attacks",
				sources: from("Machine-Attacks-Subtitles", [1, 18, 19, 20, 21, 22, 23]),
				updates: [SUBTITLES],
				what: "Better English for Episodes 7, 11, 12, 12b, 13, 16 and 16b",
			},
		],
	},
	{
		github: "Realswitzer",
		id: 39_711_351,
		name: "Realswitzer",
		work: [
			{
				area: "Machine Attacks",
				sources: from("Machine-Attacks-Subtitles", [27, 29]),
				what: "A fix for the text of Episode 2",
			},
		],
	},
	{
		github: "maxijabase",
		id: 20_617_661,
		name: "maxijabase",
		work: [
			{
				area: "Server Refresh",
				sources: [
					"Server-Refresh#1",
					"https://github.com/titantf/Server-Refresh/releases/tag/v1.0.3",
				],
				what: "A wait between restarts, and a list of the planned ones",
			},
		],
	},
	{
		github: "Kenzzer",
		id: 14_257_866,
		name: "Kenzzer",
		work: [
			{
				area: "Class Warfare",
				sources: ["ClassWarfare-Arena#1"],
				what: "Cleaned up the code of Class Warfare Arena",
			},
		],
	},
	{
		github: "Blueberryy",
		id: 36_592_509,
		name: "Blueberryy",
		work: [
			{
				area: "Bowling",
				sources: ["Bowling#6"],
				what: "Asked for translations, which are in now",
			},
		],
	},
	{
		github: "TariQMah",
		id: 21_140_774,
		name: "TariQMah",
		work: [
			{
				area: "Website",
				sources: ["titan#587"],
				what: "Dates of news that move along. The same change had reached the site first",
			},
		],
	},
	{
		github: "leeroytm",
		id: 51_069_447,
		name: "leeroytm",
		work: [
			{
				area: "Game servers",
				sources: from("Issue-Tracking", [21, 27, 62, 79]),
				what: "Found faults in !call, mystery boxes and Machine Attacks, and asked for a rule on votes",
			},
		],
	},
	{
		github: "thispirateship",
		id: 12_025_456,
		name: "thispirateship",
		work: [
			{
				area: "Machine Attacks",
				sources: ["Issue-Tracking#85"],
				what: "Found that the Hitman's Heatmaker crashed the server",
			},
		],
	},
	{
		github: "XioanAskari",
		id: 32_355_511,
		name: "XioanAskari",
		work: [
			{
				area: "Ideas",
				sources: ["Issue-Tracking#95"],
				what: "Asked for the Upgrade Station's music as a dispenser theme",
			},
		],
	},
];

const CARDS = "titan:apps/web/public/art/cards/series4/CREDITS.md";
const SCREAMS = "titan:game/custom/reversed-death-cry/CREDITS.md";

export const MAKERS: readonly Maker[] = [
	{
		name: "AstralFaif",
		source: CARDS,
		what: "The Source Filmmaker scenes of the Titan EX cards, the jigsaws and the Main Menu Backgrounds",
	},
	{
		name: "myst",
		source: CARDS,
		what: "Brought the Main Menu Backgrounds into TF2",
	},
	{
		href: "https://gamebanana.com/members/1192845",
		name: "redmyclan",
		source: "https://github.com/titantf/Machine-Attacks-Subtitles#credits",
		what: "Machine Attacks",
	},
	{
		href: "https://gamebanana.com/members/1567028",
		name: "hamn",
		source: "https://github.com/titantf/Machine-Attacks-Subtitles#credits",
		what: "The New Version of every Machine Attacks map",
	},
	{
		name: "Sretzo and Brad",
		source: "https://github.com/titantf/Bowling#credits",
		what: "The bowling alley map",
	},
	...[
		[
			"JohnsonBrandEditing",
			"freesound.org/people/JohnsonBrandEditing/sounds/243382/",
		],
		["insanity54", "freesound.org/people/insanity54/sounds/203594/"],
		["Hoggington", "freesound.org/people/Hoggington/sounds/536719/"],
		["joseppujol", "freesound.org/people/joseppujol/sounds/221544/"],
		["Exewin", "opengameart.org/content/death-sounds-0"],
		["Blankened", "freesound.org/people/Blankened/sounds/554443/"],
		["Artmasterrich", "freesound.org/people/Artmasterrich/sounds/345456/"],
		["starkvind", "freesound.org/people/starkvind/sounds/559975/"],
		["csaszi", "freesound.org/people/csaszi/sounds/492764/"],
	].map(([name = "", page]) => ({
		href: `https://${page}`,
		name,
		source: SCREAMS,
		what: "The screams of the Reversed Death Cry",
	})),
];

const REF = /^([\w.-]+)([#@:])(.+)$/;
const SHORT_SHA = 8;

/** A source as a link: its address and a short label. */
export function sourceLink(source: Source): { href: string; label: string } {
	if (source.startsWith("https://")) {
		return {
			href: source,
			label: source.includes("/commits?") ? "commits" : "source",
		};
	}
	const [, repo = "", kind, rest = ""] = REF.exec(source) ?? [];
	const base = `https://github.com/titantf/${repo}`;
	const prefix = repo === "titan" ? "" : `${repo.replaceAll("-", " ")} `;
	if (kind === "#") {
		return { href: `${base}/issues/${rest}`, label: `${prefix}#${rest}` };
	}
	if (kind === "@") {
		return {
			href: `${base}/commit/${rest}`,
			label: `${prefix}${rest.slice(0, SHORT_SHA)}`,
		};
	}
	return { href: `${base}/blob/main/${rest}`, label: "credits" };
}

/** All sources of a line. The repository is named once, on its first link. */
export function sourceLinks(sources: readonly Source[]) {
	let last = "";
	return sources.map((source) => {
		const { href, label } = sourceLink(source);
		const [repo = "", number] = label.split(" #");
		const short = number !== undefined && repo === last;
		last = number === undefined ? "" : repo;
		return { href, label: short ? `#${number}` : label };
	});
}

/** Everybody whose work is in an update. */
export const contributorsOfUpdate = (slug: string): Contributor[] =>
	CONTRIBUTORS.filter(({ work }) =>
		work.some(({ updates }) => updates?.some((item) => item.slug === slug))
	);

/** One row for each thing, with everybody who made it. */
export function makersByWork() {
	const rows = new Map<string, Maker[]>();
	for (const maker of MAKERS) {
		rows.set(maker.what, [...(rows.get(maker.what) ?? []), maker]);
	}
	return [...rows].map(([what, makers]) => ({
		makers,
		sources: [...new Set(makers.map(({ source }) => source))],
		what,
	}));
}

export const githubProfile = ({ github }: Pick<Contributor, "github">) =>
	`https://github.com/${github}`;
