// Browser-only stand-in for the sponsor lines (#953): `?mock=sponsor` has one
// on Home and one in the sidebar, without it no line is booked. With `no-ads`
// too the viewer is one who sees no ads (Titan+, under 18).
import type { SponsorLine, SponsorSlots } from "@hype/contracts/sponsor-lines";

import type { SiteAnswer, SiteCall } from "./answer";
import { json, mocked } from "./mock-base";

const line = (id: string): SponsorLine => ({
	href: "https://example.com/titan",
	id: id.repeat(24),
	sponsor: "Example",
	text: "Example text of a sponsor.",
});

const slots = (): SponsorSlots =>
	mocked("sponsor")
		? { home: line("a"), play: null, sidebar: line("b") }
		: { home: null, play: null, sidebar: null };

export function mockSponsor(request: SiteCall, url: URL): SiteAnswer | null {
	if (url.pathname === "/api/chat/sponsor/slots") {
		return json(200, slots());
	}
	return url.pathname === "/api/chat/sponsor/count" && request.method === "POST"
		? json(200, { counted: true })
		: null;
}
