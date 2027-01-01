// Liveness + safety loop, every HEARTBEAT_INTERVAL:
//  - inventory watchdog: count the bot's keys; above the soft cap → alert
//    (sweep to cold storage), above the hard cap → pause intake (health 503,
//    the backend stops taking new orders) until swept;
//  - heartbeat to the backend: renews the single-instance lease and tells
//    the server whether the Keys flow may take new orders. Without an answer
//    it is sent again in the same round: the server only sets the bot's own
//    row, so it may come twice. Only the server's LEASE_HELD stops the bot.
import { randomBytes } from "node:crypto";

import type { Logger } from "pino";

import { BackendError, type LeaseBackend } from "./backend";
import { retry } from "./backoff";
import type { HealthStatus } from "./health";

/** All tries of one round end before the next one starts (every 30 s). */
const ROUND_MS = 25_000;
/** A server that is gone costs no more than this before the next try. */
const FIRST_TRY_MS = 5000;
/** A slow server still gets this long to answer. */
const NEXT_TRY_MS = 15_000;
/** At least half of the first is waited, and no more than the second. */
const WAIT = { baseMs: 2500, maxMs: 4000 };

export class LeaseHeldError extends Error {
	constructor(
		message = "another trade bot instance holds the backend lease",
		options: { cause?: unknown } = {}
	) {
		super(message, options);
		this.name = "LeaseHeldError";
	}
}

export interface MonitorOptions {
	alert: (event: string, fields: Record<string, unknown>) => unknown;
	backend: LeaseBackend;
	/** Keys in the bot's TF2 inventory (throws when Steam is unavailable). */
	countKeys: () => Promise<number>;
	hardCap: number;
	healthy: () => boolean;
	instanceId?: string;
	logger: Logger;
	/** The lease was taken by another instance while running: stop. */
	onLeaseLost: () => void;
	/** The bot sends the trade offers for orders itself. */
	orderOffers?: boolean;
	sleep?: (ms: number) => Promise<void>;
	softCap: number;
	status: HealthStatus;
}

const isLeaseHeld = (error: unknown): boolean =>
	error instanceof BackendError && error.code === "LEASE_HELD";

/** No answer at all: refused, timed out or cut off. */
const isUnanswered = (error: unknown): boolean =>
	error instanceof BackendError && error.status === 0;

export class BotMonitor {
	readonly instanceId: string;
	private readonly options: MonitorOptions;
	private inventoryKeys: number | null = null;
	private released = false;

	constructor(options: MonitorOptions) {
		this.options = options;
		this.instanceId = options.instanceId ?? randomBytes(16).toString("hex");
	}

	private payload() {
		return {
			healthy: this.options.healthy(),
			instanceId: this.instanceId,
			inventoryKeys: this.inventoryKeys,
			orderOffers: this.options.orderOffers ?? false,
			paused: this.options.status.inventoryPaused,
		};
	}

	/** Take the lease before logging into Steam. Throws LeaseHeldError when another bot runs. */
	async acquire(): Promise<void> {
		try {
			await this.options.backend.heartbeat({
				...this.payload(),
				healthy: false,
			});
		} catch (error) {
			if (isLeaseHeld(error)) {
				throw new LeaseHeldError(undefined, { cause: error });
			}
			throw error;
		}
	}

	/** One heartbeat, sent again while nobody answers and the round lasts. */
	private async beat(): Promise<void> {
		const { backend, logger, sleep } = this.options;
		const started = performance.now();
		const left = () => Math.ceil(ROUND_MS - (performance.now() - started));
		let tries = 0;
		await retry(
			async () => {
				// A late one would take the lease back from the next bot.
				if (this.released) {
					return;
				}
				tries += 1;
				await backend.heartbeat(
					this.payload(),
					tries === 1 ? FIRST_TRY_MS : Math.min(NEXT_TRY_MS, left())
				);
			},
			{
				...WAIT,
				attempts: 12,
				shouldRetry: (error) =>
					isUnanswered(error) && left() > WAIT.maxMs + FIRST_TRY_MS,
				...(sleep ? { sleep } : {}),
			}
		);
		if (tries > 1 && !this.released) {
			logger.info({ tries }, "heartbeat answered after more than one try");
		}
	}

	/** Inventory check + heartbeat. Never throws. */
	async tick(): Promise<void> {
		const { logger, status, softCap, hardCap } = this.options;
		try {
			this.inventoryKeys = await this.options.countKeys();
			const paused = this.inventoryKeys >= hardCap;
			if (paused) {
				this.options.alert("inventory.hard_cap", {
					hardCap,
					keys: this.inventoryKeys,
				});
			} else if (this.inventoryKeys >= softCap) {
				this.options.alert("inventory.soft_cap", {
					keys: this.inventoryKeys,
					softCap,
				});
			}
			if (paused !== status.inventoryPaused) {
				logger.warn(
					{ keys: this.inventoryKeys, paused },
					paused ? "intake paused: sweep keys" : "intake resumed"
				);
			}
			status.inventoryPaused = paused;
		} catch (error) {
			logger.warn({ err: error }, "inventory check failed");
		}
		try {
			await this.beat();
		} catch (error) {
			if (isLeaseHeld(error)) {
				this.options.alert("bot.lease_lost", { instanceId: this.instanceId });
				this.options.onLeaseLost();
				return;
			}
			logger.warn({ err: error }, "heartbeat failed");
		}
	}

	async release(): Promise<void> {
		this.released = true;
		await this.options.backend.releaseLease(this.instanceId);
	}
}
