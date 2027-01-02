// What an account export leaves out of the rows it reads, and where it reads
// fewer rows than an account deletion takes. Whole collections that stay out
// are in ./policy.ts (EXPORT_SKIP).

/**
 * Collections where an export reads only the rows found by these user ids. In
 * a private conversation the other player's side says when they read it, and a
 * message between two others may mention the player (#249).
 */
export const EXPORT_OWN_ROWS: Record<string, string[]> = {
	group_chat_invites: ["userId"],
	group_chat_members: ["userId"],
	group_chat_messages: ["senderId"],
	group_chat_reads: ["userId"],
	group_chats: ["ownerId"],
	// Nobody is told that somebody blocked them (#4366).
	social_blocks: ["blockerId"],
	social_conversations: ["userId"],
	social_messages: ["senderId", "recipientId"],
};

/**
 * What the site shows of a copy in gift wrap to who did not wrap it, and where
 * it is while a game, a gift or a parcel holds it.
 */
const PRESENT_FIELDS = new Set([
	"_id",
	"createdAt",
	"deleted",
	"depositedAt",
	"favourite",
	"inventoryItemId",
	"locked",
	"lockRef",
	"quantity",
	"sourceInventoryItemId",
	"steamId",
	"updatedAt",
	"userId",
	"withdrawnAt",
	"wrap",
]);

/** Each row is one copy. */
const COPY_ROWS = new Set(["bank", "store_inventory"]);
/** The copies are in `items`; a birthday gift's own `wrap` is its paper. */
const PARCEL_ROWS = new Set(["birthday_gifts", "secret_santa_parcels"]);

type Row = Record<string, unknown>;

/** The copy as its present, when somebody else than the player wrapped it. */
function asPresent(copy: Row, userId: string): Row {
	const wrap = copy.wrap as { by?: unknown } | null | undefined;
	return wrap && String(wrap.by) !== userId
		? Object.fromEntries(
				Object.entries(copy).filter(([field]) => PRESENT_FIELDS.has(field))
			)
		: copy;
}

/**
 * A present that the player did not unwrap yet, without what is inside: the
 * site keeps that a surprise, so the file does too (#6448). Every other row
 * as it is. Rows that only name such a copy are in ./export-presents.ts.
 */
export function withoutSurprise(
	collection: string,
	row: Row,
	userId: string
): Row {
	if (COPY_ROWS.has(collection)) {
		return asPresent(row, userId);
	}
	if (!(PARCEL_ROWS.has(collection) && Array.isArray(row.items))) {
		return row;
	}
	const { items, ...rest } = row;
	const waits =
		collection === "birthday_gifts" &&
		row.state === "wrapped" &&
		String(row.receiverId) === userId;
	return waits
		? rest
		: {
				...rest,
				items: (items as Row[]).map((copy) => asPresent(copy, userId)),
			};
}

/** Staff's own triage of a support record, whatever its kind. */
const CASE_TRIAGE = ["assigneeId", "bug", "github", "priority", "tags"];

/**
 * Fields of the player's own rows that the site never shows them (#4366):
 * what staff wrote for each other, what would tell a cheater how they were
 * found, and what would give away a game that still runs.
 */
export const EXPORT_HIDDEN: Record<string, readonly string[]> = {
	application_threads: CASE_TRIAGE,
	ban_appeals: ["decisionNote", "notes"],
	// What staff wrote when they sent a wrapped gift back.
	birthday_gifts: ["returnedNote"],
	bug_reports: CASE_TRIAGE,
	// What staff wrote when they looked an order up on Steam, with their name.
	exchange_orders: ["tradeLookup"],
	// The coins under each crate of a raid that is not over.
	fortune_boards: ["pending.crates"],
	// What the two sides' items looked like, for the trade's own check.
	live_trades: ["looks"],
	map_request_threads: CASE_TRIAGE,
	// Only the staff queue names who decided; the reason stays.
	player_contracts: ["review.reviewerId", "review.reviewerName"],
	player_reports: CASE_TRIAGE,
	// How the timing of a round looked to the cheat check.
	rhythm_rounds: ["spread", "tooExact"],
	role_levels: ["reason"],
	// That the other player said no to being friends, and who of the followers
	// hears about new posts.
	social_follows: ["friendDeclinedAt", "postBellAt", "postToldAt"],
	sponsor_order_threads: CASE_TRIAGE,
	// Why staff gave the server to a sponsor, and who agreed it.
	sponsored_servers: ["note"],
	sponsorship_threads: CASE_TRIAGE,
	strikes: [
		"confirmReason",
		"evidence",
		"incidentKey",
		"pendingBan",
		"removeReason",
		"reviewId",
	],
	support_tickets: CASE_TRIAGE,
	titanium_requests: CASE_TRIAGE,
	// Only the staff page of a player says why they are out of the seasons.
	user: ["seasonExcludedReason"],
};
