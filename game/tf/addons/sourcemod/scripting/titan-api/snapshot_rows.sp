// titan-api: the rows of `snapshot_values` (one per flat path of a player's
// snapshot). Only rows that really changed are written: a section used to be
// deleted and inserted again on every fetch, which made up most of the pages a
// WAL checkpoint had to copy, about 1 ms each: a freeze of up to a second (#2587).
//
// The contracts (`challenges`) are not stored at all: they are a list by place,
// so one that is done, or another map, moves all behind it. That was 1000 rows
// and more in one frame, and 8 of 10 changed pages of a player. Nothing counts
// on a stored contract anyway, its rule comes only with the live answer.
// Needs Store_Prepare and Store_Exec (store.sp).

/**
 * The statement that writes one flat value (null when SQLite is unusable). A row
 * that is already so stays untouched. A changed one is updated where it is:
 * INSERT OR REPLACE moved it to a new page and wrote its index page too.
 */
DBStatement SnapRows_PrepareInsert()
{
	return Store_Prepare("INSERT INTO snapshot_values (steamid, path, value) VALUES (?, ?, ?) ON CONFLICT(steamid, path) DO UPDATE SET value = excluded.value WHERE snapshot_values.value <> excluded.value");
}

void SnapRows_Insert(DBStatement ins, const char[] steamid, const char[] path, const char[] value)
{
	if (!SnapRows_IsStored(path))
	{
		return;
	}
	SQL_BindParamString(ins, 0, steamid, false);
	SQL_BindParamString(ins, 1, path, false);
	SQL_BindParamString(ins, 2, value, false);
	Store_Exec(ins);
}

/** Is this section, or the section of this path, kept in the file? */
bool SnapRows_IsStored(const char[] path)
{
	return strncmp(path, "challenges", 10) != 0 || (path[10] != '.' && path[10] != '\0');
}

/** Deletes the contracts that an older version stored ('/' is the sign after '.'). Writes nothing when there are none. */
static void SnapRows_ForgetContracts(const char[] steamid)
{
	DBStatement del = Store_Prepare("DELETE FROM snapshot_values WHERE path >= 'challenges.' AND path < 'challenges/' AND steamid = ?");
	if (del != null)
	{
		SQL_BindParamString(del, 0, steamid, false);
		Store_Exec(del);
		delete del;
	}
}

/**
 * Deletes the stored contracts of every player among the next `count` rows after
 * row `after`, and moves `after` behind them. A player's own fetch deletes them
 * too, but then with players on: that was half of the changed pages of HK MvM.
 * Returns the number of deleted rows, -1 when there is no row left to look at.
 */
int SnapRows_PurgeContracts(int &after, int count)
{
	DBStatement stmt = Store_Prepare("SELECT MAX(r), COUNT(*) FROM (SELECT rowid AS r FROM snapshot_values WHERE rowid > ? ORDER BY rowid LIMIT ?)");
	if (stmt == null)
	{
		return -1;
	}
	SQL_BindParamInt(stmt, 0, after);
	SQL_BindParamInt(stmt, 1, count);
	int last = Store_Exec(stmt) && SQL_FetchRow(stmt) && SQL_FetchInt(stmt, 1) > 0 ? SQL_FetchInt(stmt, 0) : 0;
	delete stmt;
	if (last <= after)
	{
		return -1;
	}
	stmt = Store_Prepare("DELETE FROM snapshot_values WHERE rowid > ? AND rowid <= ? AND path >= 'challenges.' AND path < 'challenges/'");
	if (stmt == null)
	{
		return -1;
	}
	SQL_BindParamInt(stmt, 0, after);
	SQL_BindParamInt(stmt, 1, last);
	int deleted = Store_Exec(stmt) ? SQL_GetAffectedRows(stmt) : -1;
	delete stmt;
	after = last;
	return deleted;
}

/** Make the rows of `section` equal to `want` (path -> value). Call it inside a transaction. */
void SnapRows_Replace(const char[] steamid, const char[] section, StringMap want)
{
	if (!SnapRows_IsStored(section))
	{
		SnapRows_ForgetContracts(steamid);
		return;
	}
	ArrayList gone = SnapRows_Compare(steamid, section, want);
	char path[PATH_LEN], value[VALUE_LEN];
	if (gone.Length > 0)
	{
		DBStatement del = Store_Prepare("DELETE FROM snapshot_values WHERE steamid = ? AND path = ?");
		for (int i = 0; del != null && i < gone.Length; i++)
		{
			gone.GetString(i, path, sizeof(path));
			SQL_BindParamString(del, 0, steamid, false);
			SQL_BindParamString(del, 1, path, false);
			Store_Exec(del);
		}
		delete del;
	}
	delete gone;
	if (want.Size == 0)
	{
		return;
	}
	DBStatement ins = SnapRows_PrepareInsert();
	StringMapSnapshot changed = want.Snapshot();
	for (int i = 0; ins != null && i < changed.Length; i++)
	{
		changed.GetKey(i, path, sizeof(path));
		want.GetString(path, value, sizeof(value));
		SnapRows_Insert(ins, steamid, path, value);
	}
	delete changed;
	delete ins;
}

/** Takes the rows that are already right out of `want`; returns the paths that `section` no longer has. */
static ArrayList SnapRows_Compare(const char[] steamid, const char[] section, StringMap want)
{
	ArrayList gone = new ArrayList(ByteCountToCells(PATH_LEN));
	DBStatement stmt = Store_Prepare("SELECT path, value FROM snapshot_values WHERE steamid = ? AND substr(path, 1, length(?) + 1) = ? || '.'");
	if (stmt == null)
	{
		return gone;
	}
	SQL_BindParamString(stmt, 0, steamid, false);
	SQL_BindParamString(stmt, 1, section, false);
	SQL_BindParamString(stmt, 2, section, false);
	if (Store_Exec(stmt))
	{
		char path[PATH_LEN], value[VALUE_LEN], now[VALUE_LEN];
		while (SQL_FetchRow(stmt))
		{
			SQL_FetchString(stmt, 0, path, sizeof(path));
			SQL_FetchString(stmt, 1, value, sizeof(value));
			if (!want.GetString(path, now, sizeof(now)))
			{
				gone.PushString(path);
			}
			else if (StrEqual(value, now))
			{
				want.Remove(path);
			}
		}
	}
	delete stmt;
	return gone;
}
