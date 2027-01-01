// The card and a page that scrolls (#1459). Tiles pass under a mouse that lies
// still, and the card jumped to every one of them: nine layouts of the whole
// page in two seconds, which a weak PC showed as seven pictures a second. So a
// tile that comes to the mouse by scrolling waits until the page stands still.

/** No scroll for this long: the page stands still. */
export const STILL_MS = 150;

/** What scrolls at this moment, and the tile the mouse met on the way. */
let moving: Node | null = null;
let waiting: Element | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

function stopped() {
	const tile = waiting;
	moving = null;
	waiting = null;
	// The mouse is still on it: it arrives again, and the card opens after its
	// usual delay. Not `handle.open`, which is for a finger or the keyboard.
	if (tile?.matches(":hover")) {
		tile.dispatchEvent(new Event("mouseenter"));
	}
}

function onScroll(event: Event) {
	moving = event.target as Node;
	clearTimeout(timer);
	timer = setTimeout(stopped, STILL_MS);
}

/** Listens to every scroll on `page`. Returns the clean-up. */
export function watchScroll(page: EventTarget): () => void {
	const options = { capture: true, passive: true };
	page.addEventListener("scroll", onScroll, options);
	return () => {
		page.removeEventListener("scroll", onScroll, options);
		clearTimeout(timer);
		moving = null;
		waiting = null;
	};
}

/**
 * Whether this change waits for the scroll to end: the mouse opens the card of
 * a tile that is itself being scrolled. A list that scrolls elsewhere (a chat
 * that follows its last line) holds nothing up.
 */
export function waitsForScroll(
	open: boolean,
	reason: string,
	tile: Element | undefined
): boolean {
	if (!(open && reason === "trigger-hover" && tile && moving?.contains(tile))) {
		return false;
	}
	waiting = tile;
	return true;
}
