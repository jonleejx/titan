// Build-time manifest inputs, kept free of `browser.*` / WXT globals so
// wxt.config.ts and the unit tests share them.

/** Used by `wxt` (dev) when WXT_PUBLIC_SITE_URL is unset. */
export const DEV_SITE_URL = "http://localhost:3001";

/**
 * Firefox add-on id: keeps every AMO upload on one listing (and lets
 * `storage.sync` etc. survive updates). Override with WXT_FIREFOX_ID.
 */
export const DEFAULT_FIREFOX_ID = "extension@titan.tf";

/**
 * The manifest description, which is also the summary on the Chrome Web Store
 * (132 characters at most).
 */
export const STORE_SUMMARY =
	"Live Titan servers for Team Fortress 2, your titan.tf balances and your unread notifications, in the toolbar.";

/**
 * Firefox's name for crash reports. It can only be optional: the player
 * switches it on or off (lib/client-errors.ts asks before it sends one).
 */
export const CRASH_DATA = "technicalAndInteraction";

/**
 * Origin the extension talks to. A production build (`wxt build` / `wxt zip`,
 * mode "production") must name an https origin explicitly: the old silent
 * fallback shipped store packages pointing at http://localhost:3001.
 * `wxt prepare` (the postinstall type generation) also runs as a production
 * "build" but packages nothing, so it falls back to the dev origin.
 */
export function resolveSiteOrigin(
	value: string | undefined,
	env: { command: string; mode: string; prepare?: boolean }
): string {
	const raw = value?.trim();
	const release =
		env.command === "build" && env.mode === "production" && !env.prepare;
	if (!raw) {
		if (release) {
			throw new Error(
				"WXT_PUBLIC_SITE_URL is required for production builds (e.g. WXT_PUBLIC_SITE_URL=https://titan.tf bun run build); use --mode development for a local build."
			);
		}
		return new URL(DEV_SITE_URL).origin;
	}
	const url = new URL(raw);
	if (release && url.protocol !== "https:") {
		throw new Error(
			`WXT_PUBLIC_SITE_URL must be https for production builds (got ${url.origin}); use --mode development for a local build.`
		);
	}
	return url.origin;
}

/** Firefox-only manifest keys (AMO). */
export function geckoSettings(id: string | undefined) {
	return {
		gecko: {
			// Built-in data consent (required for new AMO listings). Mozilla
			// counts everything sent out of the browser, to our own site too:
			// each request carries the titan.tf sign-in cookie, and a crash of
			// the popup sends a report. Keep store/LISTING.md the same.
			data_collection_permissions: {
				optional: [CRASH_DATA],
				required: ["authenticationInfo"],
			},
			id: id?.trim() || DEFAULT_FIREFOX_ID,
			// The first Firefox that shows these at install and lets the player
			// refuse.
			strict_min_version: "140.0",
		},
	};
}
