// Text a player has written but not posted yet, kept on the phone so it is
// still there after the app closed. One draft per account and box.
// Platform-free (bun-tested); `hooks/use-draft.ts` wires AsyncStorage.

const PREFIX = "hype.draft.v1:";

/** The fields of a draft: texts and lists of ids. */
export type DraftFields = Record<string, string | string[]>;

export interface DraftStorage {
	getItem: (key: string) => Promise<string | null>;
	removeItem: (key: string) => Promise<void>;
	setItem: (key: string, value: string) => Promise<void>;
}

export const draftKey = (userId: string, box: string): string =>
	`${PREFIX}${userId}:${box}`;

const isBlank = (draft: DraftFields): boolean =>
	Object.values(draft).every((value) =>
		typeof value === "string" ? value.trim() === "" : value.length === 0
	);

const isTextList = (value: unknown): value is string[] =>
	Array.isArray(value) && value.every((entry) => typeof entry === "string");

/** The saved draft with the fields of `empty`, or null when there is none. */
export async function loadDraft<T extends DraftFields>(
	storage: DraftStorage,
	key: string,
	empty: T
): Promise<T | null> {
	try {
		const raw: unknown = JSON.parse((await storage.getItem(key)) ?? "null");
		if (typeof raw !== "object" || raw === null) {
			return null;
		}
		const saved = raw as Record<string, unknown>;
		const fields = Object.entries(empty).map(([name, blank]) => {
			const value = saved[name];
			const fits =
				typeof blank === "string"
					? typeof value === "string"
					: isTextList(value);
			return [name, fits ? value : blank];
		});
		const draft = Object.fromEntries(fields) as T;
		return isBlank(draft) ? null : draft;
	} catch {
		return null;
	}
}

/** Keep the draft; one with nothing in it is removed. */
export async function saveDraft(
	storage: DraftStorage,
	key: string,
	draft: DraftFields
): Promise<void> {
	try {
		await (isBlank(draft)
			? storage.removeItem(key)
			: storage.setItem(key, JSON.stringify(draft)));
	} catch {
		// Not saved: the text is still on the screen.
	}
}

/** Forget every draft on this phone (sign-out, another account). */
export async function clearDrafts(storage: {
	getAllKeys: () => Promise<readonly string[]>;
	multiRemove: (keys: string[]) => Promise<void>;
}): Promise<void> {
	const keys = await storage.getAllKeys();
	const drafts = keys.filter((key) => key.startsWith(PREFIX));
	if (drafts.length > 0) {
		await storage.multiRemove(drafts);
	}
}
