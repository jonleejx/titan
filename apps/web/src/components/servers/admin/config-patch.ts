/**
 * What staff typed, less what a save stored. A field that was typed in again
 * while the save ran keeps its text.
 */
export function withoutSaved<K extends string>(
	typed: Partial<Record<K, string>>,
	sent: Partial<Record<K, string>>
): Partial<Record<K, string>> {
	const left: Partial<Record<K, string>> = {};
	for (const key of Object.keys(typed) as K[]) {
		if (typed[key] !== sent[key]) {
			left[key] = typed[key];
		}
	}
	return left;
}

/** The same for one field or switch: undefined when it follows the stored value again. */
export const unlessSaved = <T>(typed: T | undefined, sent: T): T | undefined =>
	typed === sent ? undefined : typed;
