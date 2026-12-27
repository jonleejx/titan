// titan-mvm: the pure part of MvM cash (cash.sp, cash-keep.sp), no game state: sums that stay in 32 bits and
// what fits. Also included by tests/test-titan-mvm-carry.sp. Needs <sourcemod>.

#define CASH_INT_MAX 2147483647
#define KEEP_MOST 2000000000 // TF2 adds what the team collected to it, in 32 bits

/** a + b for two amounts of cash, kept at the 32-bit limit: a refund on top of a huge balance never turns negative (#900). */
int Cash_Sum(int a, int b)
{
	return b > 0 && a > CASH_INT_MAX - b ? CASH_INT_MAX : a + b;
}

/**
 * cash + amount, between 0 and max (0 = the int limit), without overflow. `due`: more cash comes in a moment
 * (Fast mode's bonus), so cash that is below 0 until then stays below 0.
 */
int Cash_Add(int cash, int amount, int max, bool due = false)
{
	int limit = max > 0 ? max : CASH_INT_MAX;
	int total = Cash_Sum(cash, amount);
	if (total < 0)
	{
		return due && cash < 0 ? total : 0;
	}
	// Never take away cash a player already holds above the cap (set by a plugin).
	if (total > limit)
	{
		return cash > limit ? cash : limit;
	}
	return total;
}

/** How much of `amount` can be given to (or, below 0, taken from) `cash`: never to below 0 or above KEEP_MOST. */
int Cash_Fits(int cash, int amount)
{
	if (amount < 0)
	{
		if (cash <= 0)
		{
			return 0;
		}
		return amount < -cash ? -cash : amount;
	}
	if (cash >= KEEP_MOST)
	{
		return 0;
	}
	int room = cash > 0 ? KEEP_MOST - cash : KEEP_MOST;
	return amount > room ? room : amount;
}
