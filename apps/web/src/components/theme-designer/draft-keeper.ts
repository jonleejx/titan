// Keeps a member's draft on the server while they work (#1783): one request at
// a time, the newest look last, tried again while the server cannot be
// reached. Plain code with its requests handed in, so it can be tested.
//
// A design has one keeper for as long as something of it is not kept, also
// after another design took its place on the page (draft-outbox.ts, #6941).
// Two of them could send an older look after a newer one.
import { newIdempotencyKey } from "@hype/contracts/idempotency";
import type { ThemeLook } from "@hype/contracts/theme-look";

export interface DraftBody {
	look: ThemeLook;
	name: string;
}

/** What the member reads next to the name. */
export type DraftState = "failed" | "kept" | "refused" | "waiting";

export interface DraftPort<Design extends { id: string }> {
	/**
	 * The first request of a new design. `last`: the page is closing. `key`
	 * stays the same while it is tried again, so it makes one design.
	 */
	create: (body: DraftBody, last: boolean, key: string) => Promise<Design>;
	keep: (id: string, body: DraftBody, last: boolean) => Promise<Design>;
	/** A design that left the page was tried LEFT_TRIES times; it stops. */
	onGivenUp?: (body: DraftBody) => void;
	/** The server's answer, after each request. */
	onKept: (design: Design) => void;
	/** The server says no: it is not sent again until the next change. */
	onRefused: (error: unknown, body: DraftBody) => void;
	onState: (state: DraftState) => void;
	/** Whether trying again can help. */
	retry: (error: unknown) => boolean;
}

export const KEEP_AFTER_MS = 1000;
/** The wait after a first failure; it doubles with each further one. */
export const RETRY_AFTER_MS = 4000;
export const RETRY_MOST_MS = 60_000;
/** Tries for a design that left the page: about eight minutes. */
export const LEFT_TRIES = 12;

export class DraftKeeper<Design extends { id: string }> {
	/** What a save, a revert or a delete may still have to give back. */
	private aside: DraftBody | null = null;
	private closed = false;
	private dropped = false;
	private failures = 0;
	/** What a new design was first sent as, until the server answers. */
	private first: { body: DraftBody; key: string } | null = null;
	/** Another request is under way for this design: nothing is sent. */
	private held = false;
	private id: string | null;
	private left = false;
	private next: DraftBody | null = null;
	private port: DraftPort<Design>;
	private sending: Promise<void> | null = null;
	private timer: ReturnType<typeof setTimeout> | undefined;
	/** The body of the request under way. */
	private under: DraftBody | null = null;

	constructor(id: string | null, port: DraftPort<Design>) {
		this.id = id;
		this.port = port;
	}

	/** Null until the server answered the first request of a new design. */
	get designId(): string | null {
		return this.id;
	}

	/** The last request failed and what it carried is still not kept. */
	get failing(): boolean {
		return this.failures > 0 && this.unsent !== null;
	}

	/** The newest look that the server has not confirmed, if there is one. */
	get unsent(): DraftBody | null {
		return this.next ?? this.aside ?? this.under;
	}

	/** The member changed something. */
	change(body: DraftBody): void {
		if (this.dropped) {
			return;
		}
		// A page brought back from the browser's memory is open again.
		this.closed = false;
		this.next = body;
		this.port.onState("waiting");
		this.arm(KEEP_AFTER_MS);
	}

	/** Sends what is left at once: the page is being closed. */
	close(): void {
		this.closed = true;
		clearTimeout(this.timer);
		this.run();
	}

	/**
	 * The design leaves the page: what is left is sent at once, and tried again
	 * for a while. `port` hears about it from now on.
	 */
	leave(port: DraftPort<Design>): void {
		this.port = port;
		this.left = true;
		this.again();
	}

	/** The design is back on the page, with what was still to be sent. */
	reopen(port: DraftPort<Design>): void {
		this.port = port;
		this.left = false;
		this.failures = 0;
		if (this.unsent) {
			port.onState("waiting");
		}
		if (this.next) {
			this.arm(KEEP_AFTER_MS);
		}
	}

	/** Sends what is left now, without the rest of the wait. */
	again(): void {
		this.failures = 0;
		clearTimeout(this.timer);
		this.run();
	}

	/**
	 * Stops keeping and waits for the request under way, for a request that
	 * settles the whole design itself. Answers the design's id, null while it
	 * has none. `finish`, `giveBack` or `drop` has to follow. `body` is what is
	 * kept after all when that request fails; otherwise it is what was left.
	 */
	async settle(body: DraftBody | null = this.unsent): Promise<string | null> {
		clearTimeout(this.timer);
		this.held = true;
		this.aside = body;
		this.next = null;
		await this.sending;
		return this.id;
	}

	/**
	 * The request `settle` made room for is done. What was changed meanwhile is
	 * sent; `next` takes its place, null when nothing is left to keep.
	 */
	finish(next: DraftBody | null = this.next): void {
		this.failures = 0;
		this.release(next);
		if (!(next || this.dropped)) {
			this.port.onState("kept");
		}
	}

	/** That request failed: what it set aside is kept after all. */
	giveBack(): void {
		this.release(this.next ?? this.aside);
	}

	/** The design is deleted: nothing of it is sent or told any more. */
	drop(): void {
		clearTimeout(this.timer);
		this.dropped = true;
		this.aside = null;
		this.next = null;
		this.under = null;
	}

	/** The design got its id from another request. */
	named(id: string): void {
		this.id = id;
	}

	/**
	 * Makes the design. When the answer got lost, the server may have made it:
	 * the next try sends the same first body with the same key again, which the
	 * server answers with that design. Another one would make a second design.
	 */
	async make(body: DraftBody, last = false): Promise<Design> {
		const first = this.first ?? { body, key: newIdempotencyKey() };
		this.first = first;
		try {
			const design = await this.port.create(first.body, last, first.key);
			this.first = null;
			this.id = design.id;
			return design;
		} catch (error) {
			if (!this.port.retry(error)) {
				this.first = null;
			}
			throw error;
		}
	}

	private release(next: DraftBody | null): void {
		clearTimeout(this.timer);
		this.held = false;
		this.aside = null;
		if (this.dropped) {
			return;
		}
		this.next = next;
		if (next) {
			this.port.onState("waiting");
			this.arm(this.left ? 0 : KEEP_AFTER_MS);
		}
	}

	private arm(ms: number): void {
		clearTimeout(this.timer);
		this.timer = setTimeout(() => this.run(), ms);
	}

	private run(): void {
		if (this.sending || this.held || !this.next) {
			return;
		}
		const body = this.next;
		this.next = null;
		this.under = body;
		this.sending = this.send(body).then((wait) => {
			this.sending = null;
			if (!this.next || wait === null) {
				return;
			}
			if (wait === 0) {
				this.run();
			} else {
				this.arm(wait);
			}
		});
	}

	/** One request. Answers the wait before the next one, null for none. */
	private async send(body: DraftBody): Promise<number | null> {
		const last = this.closed;
		try {
			const before = this.first;
			const design = this.id
				? await this.port.keep(this.id, body, last)
				: await this.make(body, last);
			return this.sent(design, body, !before || before.body === body);
		} catch (error) {
			return this.failed(error, body);
		}
	}

	/** `whole`: the server has `body` now, not the first look of the design. */
	private sent(design: Design, body: DraftBody, whole: boolean): number | null {
		if (this.dropped) {
			return null;
		}
		this.under = null;
		this.failures = 0;
		if (whole && this.aside === body) {
			this.aside = null;
		}
		if (!(whole || this.held)) {
			// The newest look follows.
			this.next ??= body;
		}
		this.port.onKept(design);
		this.port.onState(this.unsent ? "waiting" : "kept");
		return this.closed || this.left ? 0 : KEEP_AFTER_MS;
	}

	private failed(error: unknown, body: DraftBody): number | null {
		if (this.dropped) {
			return null;
		}
		this.under = null;
		// A page that is still here after it was closed goes on as before.
		this.closed = false;
		if (!this.port.retry(error)) {
			if (this.aside === body) {
				this.aside = null;
			}
			this.port.onState("refused");
			this.port.onRefused(error, body);
			return RETRY_AFTER_MS;
		}
		this.failures += 1;
		if (!this.held) {
			this.next ??= body;
		}
		this.port.onState("failed");
		if (this.left && this.failures >= LEFT_TRIES) {
			this.port.onGivenUp?.(body);
			return null;
		}
		return Math.min(RETRY_AFTER_MS * 2 ** (this.failures - 1), RETRY_MOST_MS);
	}
}
