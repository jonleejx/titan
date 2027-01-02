// Recordings of matches as staff see them (titantf/titan#259).

/** A recording and its row are deleted after this long. */
export const DEMO_KEEP_DAYS = 30;
/** The largest file a game server may send, compressed. */
export const DEMO_MAX_BYTES = 256 * 1024 * 1024;
/** How long a download link works. */
export const DEMO_DOWNLOAD_MINUTES = 5;

/** One row of `GET /api/servers/admin/demos`. */
export interface ServerDemoRow {
	endedAt: string;
	file: string;
	id: string;
	/** In small letters. */
	map: string;
	/** Null once the server was removed; `label` is its number. */
	server: { id: string; label: string; name: string } | null;
	sizeBytes: number;
	startedAt: string;
}
