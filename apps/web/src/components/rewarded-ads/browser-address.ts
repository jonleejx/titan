/** The live site. Its `www.` address leads to the same page (a 301). */
const SITE_HOST = "titan.tf";

/**
 * A page's address for a link in Titan Desktop that must open in the system
 * browser. The launcher keeps links of the site's own origin in its window and
 * hands every other origin to the browser, so the link goes by `www.titan.tf`.
 */
export function browserAddress(origin: string, path: string): string {
	const url = new URL(path, origin);
	if (url.hostname === SITE_HOST) {
		url.hostname = `www.${SITE_HOST}`;
	}
	return url.toString();
}
