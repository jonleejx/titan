// Response shapes of the endpoints the popup and background worker read.
// Keep in sync with the server (switch to @hype/contracts/{core,servers}
// types once those modules land on main).

export interface PlayerCount {
	ingame: number;
	servers: number;
	total: number;
	web: number;
}

/** `GET /api/servers`, the part the popup reads. */
export interface ServerList {
	servers: ServerView[];
	/** False: the status check stopped, so "no live server" means unknown. */
	statusKnown?: boolean;
}

export interface ServerView {
	address: string;
	alias: string;
	connectUrl: string;
	live: boolean;
	region: string;
	serverId: string;
	state: {
		hostname: string;
		/** Joining asks for a password. */
		locked: boolean;
		map: string;
		mapName: string;
		players: number;
		slots: number;
	} | null;
}
