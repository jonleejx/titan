// The bot's web session for one other program on the same host: session.json
// and state.json in SESSION_SHARE_DIR (off unless it is set). The folder must
// be in memory and closed to everybody but the bot and the folder's group.
//
// session.json is there only while the bot is signed in: it goes at every
// start, sign-in, disconnect and stop. state.json says every 30 s that the bot
// is alive, so a session that a killed bot left behind is known to be old.
// No log line or alert here has a cookie, a path or an error object in it.
import {
	chmodSync,
	renameSync,
	rmSync,
	statfsSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";

import type { Logger } from "pino";
import type SteamUser from "steam-user";

import type { HealthStatus } from "./health";

export const SESSION_FILE = "session.json";
export const STATE_FILE = "state.json";
const STATE_INTERVAL_MS = 30_000;
/** The file system type of a tmpfs (TMPFS_MAGIC, Linux). */
const TMPFS = 0x01_02_19_94;
/** The bot writes, the folder's group reads, nobody else. */
const FILE_MODE = 0o640;

interface SessionShareDeps {
	alert: (event: string, fields: Record<string, unknown>) => void;
	client: SteamUser;
	dir: string | undefined;
	log: Logger;
	status: Pick<HealthStatus, "loggedOn">;
}

const codeOf = (error: unknown): string =>
	String((error as NodeJS.ErrnoException | null)?.code ?? "unknown");

/** Why the folder must not hold a session; null: it may. */
function folderProblem(dir: string): string | null {
	try {
		if (statfsSync(dir).type !== TMPFS) {
			return "not-in-memory";
		}
		return statSync(dir).mode % 0o10 === 0 ? null : "open-to-other-users";
	} catch (error) {
		return `unreadable-${codeOf(error)}`;
	}
}

export class SessionShare {
	private readonly alert: SessionShareDeps["alert"];
	private readonly client: SteamUser;
	/** null: nothing is shared. */
	private readonly dir: string | null;
	private readonly log: Logger;
	private readonly status: SessionShareDeps["status"];
	/** The last sign-in of any kind; null while offline. */
	private signedInAt: number | null = null;
	private stopped = false;
	private timer: ReturnType<typeof setInterval> | null = null;
	/** One log line until a write works again. */
	private writeFailed = false;

	constructor(deps: SessionShareDeps) {
		this.alert = deps.alert;
		this.client = deps.client;
		this.log = deps.log;
		this.status = deps.status;
		this.dir = deps.dir ? this.open(deps.dir) : null;
		this.saveState();
		this.client.on("disconnected", () => this.offline());
		this.client.on("error", () => this.offline());
	}

	/** What a killed bot left goes first, whatever the folder is. */
	private open(dir: string): string | null {
		const cleared = [SESSION_FILE, STATE_FILE].map((name) =>
			this.remove(dir, name)
		);
		const problem = cleared.includes(false)
			? "old-file-left"
			: folderProblem(dir);
		if (problem) {
			this.alert("session_share.folder_refused", { reason: problem });
			return null;
		}
		return dir;
	}

	/** From now on state.json shows that the bot is alive. */
	start(): void {
		if (!this.dir || this.stopped || this.timer) {
			return;
		}
		this.timer = setInterval(() => this.saveState(), STATE_INTERVAL_MS);
	}

	/** Signed in to the right account; steam-user's own reconnects count too. */
	online(): void {
		if (this.stopped) {
			return;
		}
		this.drop(); // it belongs to an earlier sign-in
		this.signedInAt = Date.now();
		this.saveState();
	}

	offline(): void {
		if (this.stopped) {
			return;
		}
		this.signedInAt = null;
		this.drop();
		this.saveState();
	}

	/** For good: a session that comes later is not written. */
	stop(): void {
		if (this.timer) {
			clearInterval(this.timer);
			this.timer = null;
		}
		this.offline();
		this.stopped = true;
	}

	/** The session works (setCookies succeeded); `madeAt`: when Steam gave it. */
	save(cookies: string[], madeAt: number): void {
		const now = this.signIn();
		if (this.stopped || !now || madeAt < now.at) {
			return;
		}
		this.write(SESSION_FILE, {
			steamId: now.steamId,
			madeAt: new Date(madeAt).toISOString(),
			lastSignInAt: new Date(now.at).toISOString(),
			cookies,
		});
	}

	/** No session to share at the moment. */
	drop(): void {
		if (this.dir) {
			this.remove(this.dir, SESSION_FILE);
		}
	}

	private signIn(): { at: number; steamId: string } | null {
		const steamId = this.client.steamID?.getSteamID64();
		return this.signedInAt !== null && this.status.loggedOn && steamId
			? { at: this.signedInAt, steamId }
			: null;
	}

	private saveState(): void {
		const now = this.signIn();
		this.write(STATE_FILE, {
			steamId: now?.steamId ?? null,
			online: now !== null,
			lastSignInAt: now ? new Date(now.at).toISOString() : null,
			now: new Date().toISOString(),
		});
	}

	/** Never throws. A file that cannot be replaced goes: none is better than an old one. */
	private write(name: string, content: Record<string, unknown>): void {
		if (!this.dir) {
			return;
		}
		const file = join(this.dir, name);
		const tmp = `${file}.tmp`;
		try {
			writeFileSync(tmp, JSON.stringify(content), { mode: FILE_MODE });
			chmodSync(tmp, FILE_MODE); // whatever the umask is
			renameSync(tmp, file);
			this.writeFailed = false;
		} catch (error) {
			if (!this.writeFailed) {
				this.writeFailed = true;
				this.log.error(
					{ code: codeOf(error), file: name },
					"could not write to the shared session folder"
				);
			}
			this.remove(this.dir, name);
		}
	}

	/** Never throws. False: something may still be there. */
	private remove(dir: string, name: string): boolean {
		let gone = true;
		for (const file of [name, `${name}.tmp`]) {
			try {
				rmSync(join(dir, file), { force: true, recursive: true });
			} catch (error) {
				gone = false;
				this.alert("session_share.file_left", {
					file,
					reason: codeOf(error),
				});
			}
		}
		return gone;
	}
}
