import { plainText } from "@hype/contracts/colour-codes";

/** The most letters of a name, and of one word of it, at the big size. */
const BIG_NAME = 18;
const BIG_WORD = 9;

/**
 * "Name Tag: Esquire" is "Esquire" on a card whose next line says "Name Tag".
 * What says more than the type stays: "Disco Fever: ..." on a Taunt Reaction.
 */
export function revealName(name: string, typeName: string): string {
	const colon = name.indexOf(": ");
	if (colon < 1) {
		return name;
	}
	const typeWords = typeName.split(" ");
	const saysType = name
		.slice(0, colon)
		.split(" ")
		.some((word) => typeWords.includes(word));
	return saysType ? name.slice(colon + 2) : name;
}

/** Does the name need the smaller letters (`.ir-name[data-long]`) to fit? */
export function isLongRevealName(name: string): boolean {
	const plain = plainText(name);
	return (
		plain.length > BIG_NAME ||
		plain.split(" ").some((word) => word.length > BIG_WORD)
	);
}
