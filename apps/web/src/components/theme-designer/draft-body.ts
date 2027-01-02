// What of the design on the page is sent, and what the page starts with when
// a draft was left on this device.
import type { ThemeDesign, ThemeDesigns } from "@hype/contracts/theme-designs";
import type { ThemeLook } from "@hype/contracts/theme-look";

import { sameLook } from "./design-model";
import type { DraftBody } from "./draft-keeper";
import type { LocalDraft } from "./local-draft";

export const bodyOf = ({ look, name }: DraftBody): DraftBody => ({
	look,
	name,
});

/** What is still to be kept of the page after `design` was saved or reverted. */
export const restOf = (
	page: DraftBody & { saved: ThemeLook | null },
	design: Pick<ThemeDesign, "name">
): DraftBody | null =>
	page.saved &&
	sameLook(page.look, page.saved) &&
	page.name.trim() === design.name
		? null
		: bodyOf(page);

/** The draft left on this device, as the design it belongs to. */
export function resumed(
	local: LocalDraft | null,
	list: ThemeDesigns | undefined
) {
	if (!local) {
		return null;
	}
	const known = list?.designs.find(({ id }) => id === local.id);
	if (list?.plus && !known && list.designs.length >= list.limit) {
		return null;
	}
	return {
		id: known?.id ?? null,
		look: local.look,
		name: local.name,
		saved: known?.look ?? null,
	};
}
