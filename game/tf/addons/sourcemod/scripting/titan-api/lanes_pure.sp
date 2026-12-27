// titan-api: which queued rows may leave in which lane (§4.3). SQL text only, no state (tests/test-titan-api-lanes.sp).
//
// MAIN takes everything, one batch in flight. PRESS is a second request next to it for what a player just did (a
// reroll, an opened crate): it does not wait for the counters and the chat of the others (#3468). It is used only
// with an API that says so (`config.pressLane`). A chain is in at most one lane at a time (Lanes_ChainBusy).

#define LANE_MAIN 0
#define LANE_PRESS 1
#define LANES 2

/** Enough for any text of Lanes_Where. */
#define LANES_WHERE_LEN 768

// A chain is ready when its backoff passed. A NEVER-SENT immediate row skips the
// backoff once (after the send it is a normal row), so Retry-After and backoff hold
// for every chain that keeps retrying. Both lookups are index-only (outbox_chain_ready).
static const char READY_WHERE[] = "(c.next_try_at IS NULL OR c.next_try_at <= ? OR EXISTS (SELECT 1 FROM outbox i WHERE i.chain = o.chain AND i.immediate = 1 AND i.attempts = 0))";

// The chain of a player with an action that is given up after a while (somebody waits for it). A chain that still has
// its session.start stays in MAIN: the server's own rows there name players who must have joined.
static const char PRESS_WHERE[] = "(o.steamid != '' AND EXISTS (SELECT 1 FROM outbox p WHERE p.chain = o.chain AND p.immediate = 1 AND p.deadline_at > 0) AND NOT EXISTS (SELECT 1 FROM outbox s WHERE s.chain = o.chain AND s.type = 'session.start'))";

/**
 * WHERE of the rows of `outbox o LEFT JOIN player_chain c` that may leave in `lane` now. Bind one value: the time.
 * `pressLane`: the press lane is in use. `pressBusy`: and has a request in flight: MAIN then keeps the server's own
 * rows back, because they count on what the players did before them.
 */
void Lanes_Where(int lane, bool pressLane, bool pressBusy, char[] out, int maxlen)
{
	if (lane == LANE_PRESS)
	{
		Format(out, maxlen, "%s AND %s", READY_WHERE, PRESS_WHERE);
		return;
	}
	Format(out, maxlen, "%s%s%s%s", READY_WHERE, pressLane ? " AND NOT " : "", pressLane ? PRESS_WHERE : "",
		pressBusy ? " AND o.steamid != ''" : "");
}
