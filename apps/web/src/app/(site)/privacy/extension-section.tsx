import type { LegalDocSection } from "@/components/core/legal-document";

/**
 * What the browser extension does with data. The Chrome Web Store and Firefox
 * Add-ons link to this page, and Chrome asks for the Limited Use sentence on a
 * site of the extension (apps/extension/store/LISTING.md).
 */
export const EXTENSION_SECTION: LegalDocSection = {
	body: (
		<>
			<p>
				The Titan browser extension talks to titan.tf and to no other site. When
				you open it, it asks for the server list, the number of players online
				and the oldest version of the extension that still works. When you are
				signed in to titan.tf in the same browser, it also gets your name, your
				balances and the number of unread notifications. It asks for these three
				again every minute, or every 15 minutes while you are signed out.
			</p>
			<p>
				Its requests carry your titan.tf sign-in cookie and the extension's
				version, and appear in the web access log with your IP address, like a
				visit to the site. The extension saves none of this in your browser, and
				it does not see the other pages you open.
			</p>
			<p>
				When the extension fails, it sends an error report to titan.tf, without
				your account. In Firefox it does so only if you allow it, when you
				install the extension or later in its settings.
			</p>
			<p>
				We use what the extension receives only to show you the above, and error
				reports only to fix the extension. We do not sell it or use it for
				advertising. Our use of it follows the Chrome Web Store User Data
				Policy, including the Limited Use requirements.
			</p>
		</>
	),
	id: "extension",
	title: "The browser extension",
};
