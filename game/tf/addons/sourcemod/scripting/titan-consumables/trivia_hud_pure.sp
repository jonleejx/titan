// titan-consumables: which HUD texts stand where the question of a Trivia Blitz does (titantf/titan#6912).
// No entities and no game state: tests/test-titan-consumables-modes.sp.

#define TRIVIA_HUD_LINES_Y 0.11 // three lines of HUD text (docs/game/HUD.md)
#define TRIVIA_HUD_SLACK 0.5    // a text that is drawn again every second may come a little late

/** A centred text at `x`, `y` that shares lines with three lines at TITAN_HUD_TOP_Y. */
stock bool Trivia_HudCovers(float x, float y)
{
	return x == -1.0 && y > TITAN_HUD_TOP_Y - TRIVIA_HUD_LINES_Y && y < TITAN_HUD_NEWS_Y - 0.005;
}

/** The height of the question for a player whose place at the top is taken until `taken`. */
stock float Trivia_HudY(float taken, float now)
{
	return now < taken ? TITAN_HUD_NEWS_Y : TITAN_HUD_TOP_Y;
}
