// CONTRIBUTORS.md, made from the list in packages/contracts/src/contributors.ts.
import {
	CONTRIBUTORS,
	githubProfile,
	MAKERS,
	type Maker,
	type Source,
	sourceLinks,
} from "../../packages/contracts/src/contributors";

const link = ({ href, label }: { href: string; label: string }) =>
	`[${label}](${href})`;
const links = (sources: Source[]) => sourceLinks(sources).map(link).join(", ");

/** One line for each thing, with everybody who made it. */
function makerLines(): string[] {
	const byWork = new Map<string, Maker[]>();
	for (const maker of MAKERS) {
		byWork.set(maker.what, [...(byWork.get(maker.what) ?? []), maker]);
	}
	return [...byWork].map(([what, makers]) => {
		const names = makers.map(({ href, name }) =>
			href ? link({ href, label: name }) : name
		);
		const sources = [...new Set(makers.map(({ source }) => source))];
		return `- ${names.join(", ")}: ${what} (${links(sources)})`;
	});
}

export function contributorsPage(): string {
	const people = CONTRIBUTORS.flatMap((person) => [
		`### ${link({ href: githubProfile(person), label: person.name })}`,
		"",
		...person.work.map(
			({ area, sources, what }) => `- **${area}:** ${what} (${links(sources)})`
		),
		"",
	]);
	return `${[
		"# Contributors",
		"",
		"Thank you to everybody who made titan.tf better. Each line links to the work. Some of it came in by hand in our own commits, so the history alone does not show who made it.",
		"",
		...people,
		"## Art, maps and sounds",
		"",
		...makerLines(),
		"",
		"## More credits",
		"",
		"- Bosses, abilities and music of Freak Fortress: [CREDITS.md](https://github.com/titantf/Freak-Fortress/blob/main/CREDITS.md)",
		"- Maps and plugins of Slender Fortress: [Slender Fortress](docs/game/SLENDER.md#credits)",
		"- Other people's plugins on the servers: [VENDOR.md](docs/game/VENDOR.md)",
		"- Pictures on the site: [ART-CREDITS.md](apps/web/ART-CREDITS.md)",
		"",
		"## Is somebody missing?",
		"",
		"[Open an issue](https://github.com/titantf/titan/issues/new/choose) with a link to the work. That also goes for a wrong name, or if you do not want to be listed. Who reported something in the game or on Discord is often not written down, so tell us if it was you.",
		"",
		"This page is made from [contributors.ts](packages/contracts/src/contributors.ts): change that file and run `bun scripts/contributors/write.ts`.",
	].join("\n")}\n`;
}
