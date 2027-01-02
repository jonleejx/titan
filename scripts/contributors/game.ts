// titan-players/credits_data.sp, made from the list in
// packages/contracts/src/contributors.ts: the people of `!credits` in game.
// TF2 shows at most 512 bytes of a menu, so the work is cut into pages here.
import {
	CONTRIBUTORS,
	makersByWork,
} from "../../packages/contracts/src/contributors";

/** Visible characters of a line (HELP_LINE_WIDTH) and bytes of a page's text. */
const WIDTH = 44;
const PAGE_BYTES = 380;
const MAKERS_NAME = "Art, maps and sounds";

interface Person {
	areas: string[];
	name: string;
	/** Each line of work below its heading. */
	work: { heading: string; what: string }[];
}

const PEOPLE: Person[] = [
	...CONTRIBUTORS.map(({ name, work }) => ({
		areas: [...new Set(work.map(({ area }) => area))],
		name,
		work: work.map(({ area, what }) => ({ heading: area, what })),
	})),
	{
		areas: makersByWork().flatMap(({ makers }) => makers.map((m) => m.name)),
		name: MAKERS_NAME,
		work: makersByWork().map(({ makers, what }) => ({
			heading: what,
			what: makers.map(({ name }) => name).join(", "),
		})),
	},
];

/** `text` in lines of at most WIDTH characters; the first one starts with `first`. */
function wrap(text: string, first = ""): string[] {
	const lines: string[] = [];
	let line = first;
	for (const word of text.split(" ")) {
		const next =
			line === "" || line === first ? `${line}${word}` : `${line} ${word}`;
		if (next.length > WIDTH && line !== "") {
			lines.push(line);
			line = word;
		} else {
			line = next;
		}
	}
	return [...lines, line];
}

/** The pages of a person. A heading stands once above its lines, and again on a new page. */
export function creditPages({ work }: Person): string[] {
	const pages: string[] = [];
	let page = "";
	let last = "";
	for (const { heading, what } of work) {
		const lines = wrap(what, "- ").join("\n");
		const head = wrap(`${heading}:`).join("\n");
		const more =
			last === heading ? `${page}\n${lines}` : `${page}\n${head}\n${lines}`;
		if (page !== "" && Buffer.byteLength(more) > PAGE_BYTES) {
			pages.push(page);
			page = `${head}\n${lines}`;
		} else {
			page = page === "" ? `${head}\n${lines}` : more;
		}
		last = heading;
	}
	return [...pages, page];
}

const quoted = (text: string) => `\t${JSON.stringify(text)}`;
const table = (declaration: string, rows: string[]) =>
	`${declaration} =\n{\n${rows.join(",\n")}\n};\n`;

export function creditsData(): string {
	const pages = PEOPLE.flatMap((person, index) =>
		creditPages(person).map((text) => ({ index, text }))
	);
	return [
		"// titan-players: the people of !credits (credits.sp, #6998). Written by\n// `bun scripts/contributors/write.ts` from packages/contracts/src/contributors.ts:\n// change that list, not this file.\n",
		table(
			"const char g_sCreditNames[][]",
			PEOPLE.map(({ name }) => quoted(name))
		),
		"/** What each of them worked on, for the server console. */",
		table(
			"const char g_sCreditAreas[][]",
			PEOPLE.map(({ areas }) => quoted(areas.join(", ")))
		),
		"/** Whose page each of g_sCreditPages is. */",
		table(
			"const int g_iCreditPageOf[]",
			pages.map(({ index }) => `\t${index}`)
		),
		table(
			"const char g_sCreditPages[][]",
			pages.map(({ text }) => quoted(text))
		),
	]
		.join("\n")
		.replaceAll("*/\n\n", "*/\n");
}
