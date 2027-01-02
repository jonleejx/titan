import type { Me } from "@/lib/types";

/**
 * Whether the site may show `viewer` an ad or a sponsor (titantf/titan#953).
 * Everything unknown is a no: a visitor who is signed out has no age or
 * Titan+ status, and an older API sends no `showAds`.
 */
export const seesAds = (
	viewer: Pick<Me, "ban" | "showAds"> | null | undefined
): boolean => viewer?.showAds === true && !viewer.ban;
