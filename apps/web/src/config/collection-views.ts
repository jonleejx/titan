import { PETDEX_PATH } from "@hype/contracts/pets/picture";

/** The two looks at a collection: the slotted book, and what is owned now. */
export type CollectionView = "book" | "checklist";

const baseHref = (owner?: string): string =>
	owner ? `/collection/${encodeURIComponent(owner)}` : "/collection";

/**
 * Where one view of a collection lives (#1637): the book at the collection
 * itself, the checklist on a page below it. `owner` is a player's id; without
 * one it is the viewer's own.
 */
export function collectionHref(view: CollectionView, owner?: string): string {
	const base = baseHref(owner);
	return view === "checklist" ? `${base}/checklist` : base;
}

/** The pet book (#2592) of `owner`; the viewer's own is the Petdex (#3608). */
export const petBookHref = (owner?: string): string =>
	owner ? `${baseHref(owner)}/pets` : PETDEX_PATH;
