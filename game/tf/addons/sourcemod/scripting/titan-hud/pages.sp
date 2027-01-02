// titan-hud: the pages of the right side panel (#1413), pure logic with no
// game state. Included after pure.sp by titan-hud.sp and by
// tests/test-titan-hud.sp. Needs <titan/common/utf8>.
//
// A key hint holds 254 bytes, less than contracts, jobs and tracked items can
// ask for. The owners' lines become blocks, and a block is never cut:
// - Show all at once (default, and always on Auto, #6868): the whole blocks that
//   fit, the first one before all, then "+2 more". Time alone never changes it.
// - Rotate (Manual only): pages of as many whole blocks as fit, one at a time,
//   with "1/3" at the bottom. A tracked block that makes progress brings its
//   page up.
// A running Team Contract is a block like any other: its name shows above its own
// text and nowhere else. Only the "stuck" hint is on top of every page.

#define PANEL_ROOM        254     // bytes of a KeyHintText before the end mark
#define PANEL_COUNT_ROOM  6       // kept free for "1/3"
#define PANEL_MORE_ROOM   8       // kept free for "+2 more"
#define PANEL_PAGE_ROOM   (PANEL_ROOM - PANEL_COUNT_ROOM)
#define PANEL_BLOCK_ROOM  (PANEL_ROOM - PANEL_MORE_ROOM) // the largest block: it fits above either of the two
#define PANEL_MAX_PAGE    512
#define PANEL_MAX_KEY     96

#define PANEL_MODE_ROTATE 0
#define PANEL_MODE_ALL    1

#define PANEL_STUCK       "If you cannot join your team (stuck),\ntype !stuck in chat.\n \n"
#define PANEL_STUCK_SHORT "Stuck? Type !stuck in chat.\n \n"

/** Something that is drawn whole: a contract, one challenge, the spectators. */
enum struct PanelBlock
{
	char key[PANEL_MAX_KEY];  // the same from one second to the next
	int order;
	int part;                 // 1, or 2 and up for the rest of a text too long for one page
	int size;                 // Panel_Measure of `text`
	char text[PANEL_ROOM + 2];
}

/** Blocks `first` to `last`. */
enum struct PanelPage
{
	int first;
	int last;
	bool stuck;               // the "stuck" hint is on top
	bool brief;               // in its short form
}

bool Panel_IsDigit(int c)
{
	return c >= '0' && c <= '9';
}

/**
 * Bytes of `text`, with a number of one digit counted as two: a timer going
 * from 10 to 9 must not let another block in and push it out again.
 */
int Panel_Measure(const char[] text)
{
	int size = 0;
	for (int i = 0; text[i] != '\0'; i++)
	{
		size++;
		if (Panel_IsDigit(text[i]) && !Panel_IsDigit(text[i + 1]) && (i == 0 || !Panel_IsDigit(text[i - 1])))
		{
			size++;
		}
	}
	return size;
}

int Panel_BlockIndex(ArrayList blocks, const char[] key)
{
	PanelBlock block;
	for (int i = 0; i < blocks.Length; i++)
	{
		blocks.GetArray(i, block, sizeof(block));
		if (StrEqual(block.key, key))
		{
			return i;
		}
	}
	return -1;
}

/**
 * Add `text` as one block. Only a text that no page could hold is split, after
 * a paragraph, else after a line, else after a whole character.
 */
static void Panel_AddBlock(ArrayList blocks, const char[] key, int order, const char[] text)
{
	PanelBlock block;
	block.order = order;
	int at = 0;
	for (int part = 1; text[at] != '\0'; part++)
	{
		strcopy(block.text, sizeof(block.text), text[at]);
		int length = strlen(block.text);
		int extra = Panel_Measure(block.text) - length;
		if (length + extra > PANEL_BLOCK_ROOM)
		{
			Panel_Clip(block.text, PANEL_BLOCK_ROOM + 1 - extra);
			length = strlen(block.text);
		}
		if (length == 0)
		{
			return;
		}
		at += length;
		if (part == 1)
		{
			strcopy(block.key, sizeof(block.key), key);
		}
		else
		{
			Format(block.key, sizeof(block.key), "%d:%s", part, key);
		}
		// Two challenges can have one name.
		while (Panel_BlockIndex(blocks, block.key) != -1 && strlen(block.key) < sizeof(block.key) - 1)
		{
			StrCat(block.key, sizeof(block.key), "+");
		}
		block.part = part;
		block.size = Panel_Measure(block.text);
		blocks.PushArray(block, sizeof(block));
	}
}

/** Position after the first blank " \n" line of `text` from `start`, -1 without one. */
static int Panel_BlockEnd(const char[] text, int start)
{
	for (int i = start; text[i] != '\0'; i++)
	{
		if (text[i] == '\n' && text[i + 1] == ' ' && text[i + 2] == '\n')
		{
			return i + 3;
		}
	}
	return -1;
}

/** titan-challenges sends all its challenges as one line: each is a block, a cut one at the end is left out. */
static void Panel_AddChallenges(ArrayList blocks, int order, const char[] text)
{
	char one[PANEL_MAX_TEXT], key[PANEL_MAX_KEY - 16];
	int at = 0;
	while (text[at] != '\0')
	{
		int end = Panel_BlockEnd(text, at);
		if (end == -1)
		{
			if (at == 0)
			{
				Panel_AddBlock(blocks, "challenges", order, text);
			}
			return;
		}
		strcopy(one, end - at + 1 < sizeof(one) ? end - at + 1 : sizeof(one), text[at]);
		strcopy(key, sizeof(key), one);
		int line = FindCharInString(key, '\n');
		if (line != -1)
		{
			key[line] = '\0';
		}
		Panel_AddBlock(blocks, key, order, one);
		at = end;
	}
}

/**
 * One line of an owner as a block (titan-challenges' as one per challenge), made
 * safe for a key hint first, so sizes are final.
 */
void Panel_AddLine(ArrayList blocks, const char[] key, const char[] owner, int order, const char[] text)
{
	char safe[PANEL_MAX_TEXT + 64];
	strcopy(safe, sizeof(safe), text);
	Titan_HintSafe(safe, sizeof(safe));
	if (StrEqual(owner, "challenges"))
	{
		Panel_AddChallenges(blocks, order, safe);
		return;
	}
	Panel_AddBlock(blocks, key, order, safe);
}

/**
 * The owners' lines as blocks, ordered by (order, owner), with the spectators
 * before the first line ordered after ORDER_SPECTATORS (or last). `lines` may
 * be null.
 */
void Panel_BuildBlocks(ArrayList lines, const char[] spectators, ArrayList blocks)
{
	char key[PANEL_MAX_OWNER + 16];
	bool spectatorsDone = false;
	ArrayList sorted = lines != null ? lines.Clone() : new ArrayList(sizeof(PanelLine));
	sorted.SortCustom(Panel_Compare);
	PanelLine line;
	for (int i = 0; i <= sorted.Length; i++)
	{
		bool end = i == sorted.Length;
		if (!end)
		{
			sorted.GetArray(i, line, sizeof(line));
		}
		if (!spectatorsDone && (end || line.order > ORDER_SPECTATORS))
		{
			spectatorsDone = true;
			Panel_AddLine(blocks, "spectators", "spectators", ORDER_SPECTATORS, spectators);
		}
		if (end || line.text[0] == '\0')
		{
			continue;
		}
		FormatEx(key, sizeof(key), "%s:%d", line.owner, line.order);
		Panel_AddLine(blocks, key, line.owner, line.order, line.text);
	}
	delete sorted;
}

/** Bytes of everything on one page. */
int Panel_TotalSize(ArrayList blocks, bool stuck)
{
	int total = stuck ? strlen(PANEL_STUCK) : 0;
	PanelBlock block;
	for (int i = 0; i < blocks.Length; i++)
	{
		blocks.GetArray(i, block, sizeof(block));
		total += block.size;
	}
	return total;
}

/** Divide the blocks into pages (PanelPage). One page when everything fits, none when there is nothing. */
void Panel_Layout(ArrayList blocks, bool stuck, ArrayList pages)
{
	pages.Clear();
	int total = Panel_TotalSize(blocks, stuck);
	if (total == 0)
	{
		return;
	}
	PanelPage page;
	page.first = 0;
	page.last = blocks.Length - 1;
	page.stuck = stuck;
	if (total <= PANEL_ROOM)
	{
		pages.PushArray(page, sizeof(page));
		return;
	}

	page.brief = true;
	int stuckSize = stuck ? strlen(PANEL_STUCK_SHORT) : 0;
	int used = -1;
	PanelBlock block;
	for (int i = 0; i < blocks.Length; i++)
	{
		blocks.GetArray(i, block, sizeof(block));
		if (used != -1 && used + block.size <= PANEL_PAGE_ROOM)
		{
			page.last = i;
			used += block.size;
			continue;
		}
		if (used != -1)
		{
			pages.PushArray(page, sizeof(page));
		}
		page.first = page.last = i;
		// A block that fills a page by itself is shown whole, without the hint.
		page.stuck = stuck && stuckSize + block.size <= PANEL_PAGE_ROOM;
		used = block.size + (page.stuck ? stuckSize : 0);
	}
	if (used != -1)
	{
		pages.PushArray(page, sizeof(page));
	}
}

/** The text of page `index`, with "1/3" at the bottom when there are more. */
void Panel_PageText(ArrayList blocks, ArrayList pages, int index, char[] out, int maxlen)
{
	PanelPage page;
	pages.GetArray(index, page, sizeof(page));
	strcopy(out, maxlen, !page.stuck ? "" : (page.brief ? PANEL_STUCK_SHORT : PANEL_STUCK));
	PanelBlock block;
	for (int i = page.first; i <= page.last; i++)
	{
		blocks.GetArray(i, block, sizeof(block));
		StrCat(out, maxlen, block.text);
	}
	if (pages.Length > 1)
	{
		Format(out, maxlen, "%s%d/%d", out, index + 1, pages.Length);
	}
}

/**
 * Everything that fits, in order, then "+N more" for what does not. The first
 * block matters most, so it always shows: the "stuck" hint makes room for it.
 */
void Panel_ShowAll(ArrayList blocks, bool stuck, char[] out, int maxlen)
{
	PanelBlock block;
	int room = PANEL_ROOM;
	strcopy(out, maxlen, stuck ? PANEL_STUCK : "");
	if (Panel_TotalSize(blocks, stuck) > room)
	{
		room -= PANEL_MORE_ROOM;
		blocks.GetArray(0, block, sizeof(block));
		bool hint = stuck && strlen(PANEL_STUCK_SHORT) + block.size <= room;
		strcopy(out, maxlen, hint ? PANEL_STUCK_SHORT : "");
	}
	int used = strlen(out);
	int left = 0;
	bool skipped = false;
	for (int i = 0; i < blocks.Length; i++)
	{
		blocks.GetArray(i, block, sizeof(block));
		bool rest = block.part > 1 && skipped; // its first part is left out
		skipped = rest || used + block.size > room;
		if (skipped)
		{
			left += rest ? 0 : 1;
			continue;
		}
		StrCat(out, maxlen, block.text);
		used += block.size;
	}
	if (left > 0)
	{
		Format(out, maxlen, "%s+%d more", out, left);
	}
}
