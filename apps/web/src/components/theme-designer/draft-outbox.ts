// The designs that left the designer's page before the server had all of them
// (#6941). Their keepers go on here, also while the member reads another page
// of the site, until the server has the changes or refuses them. A design that
// is opened again takes its own keeper back, so its newest look is never
// behind, and no older one is sent after it.
import type { ThemeDesign } from "@hype/contracts/theme-designs";

import type { DraftBody, DraftKeeper, DraftPort } from "./draft-keeper";

/** A design that is not on the page and not kept yet. */
export interface LeftDraft<Design extends { id: string }> {
	body: DraftBody;
	/** Null while the server does not know the design. */
	id: string | null;
	keeper: DraftKeeper<Design>;
	/** The account it belongs to. */
	owner: string | null;
}

export class DraftOutbox<Design extends { id: string }> {
	private readonly keepers = new Map<DraftKeeper<Design>, string | null>();
	private readonly watchers = new Set<() => void>();
	private drafts: readonly LeftDraft<Design>[] = [];

	/** All of them, the one that left last at the end. */
	readonly all = (): readonly LeftDraft<Design>[] => this.drafts;

	readonly watch = (watcher: () => void): (() => void) => {
		this.watchers.add(watcher);
		return () => this.watchers.delete(watcher);
	};

	/** Takes over what `keeper` still has to send; nothing when that is none. */
	put(
		owner: string | null,
		keeper: DraftKeeper<Design>,
		port: DraftPort<Design>
	): void {
		if (keeper.unsent) {
			this.keepers.delete(keeper);
			this.keepers.set(keeper, owner);
			keeper.leave({
				...port,
				onState: (state) => {
					port.onState(state);
					this.update();
				},
			});
		}
		this.update();
	}

	find(owner: string | null, id: string): DraftKeeper<Design> | null {
		return (
			this.drafts.find((draft) => draft.id === id && draft.owner === owner)
				?.keeper ?? null
		);
	}

	/** The design is on the page again, or deleted. */
	take(keeper: DraftKeeper<Design>): void {
		if (this.keepers.delete(keeper)) {
			this.update();
		}
	}

	/** Tries one again that was given up, unless it is on the page by now. */
	readonly again = (keeper: DraftKeeper<Design>): void => {
		if (this.keepers.has(keeper)) {
			keeper.again();
		}
	};

	private update(): void {
		const drafts: LeftDraft<Design>[] = [];
		for (const [keeper, owner] of this.keepers) {
			const body = keeper.unsent;
			if (body) {
				drafts.push({ body, id: keeper.designId, keeper, owner });
			} else {
				this.keepers.delete(keeper);
			}
		}
		this.drafts = drafts;
		this.listen(drafts.length > 0);
		for (const watcher of this.watchers) {
			watcher();
		}
	}

	private listen(on: boolean): void {
		if (typeof window === "undefined") {
			return;
		}
		for (const [name, listener] of [
			["beforeunload", this.ask],
			["online", this.sendAll],
			["pagehide", this.closeAll],
		] as const) {
			// The same listener twice counts once.
			if (on) {
				window.addEventListener(name, listener);
			} else {
				window.removeEventListener(name, listener);
			}
		}
	}

	/** The browser asks before the page closes on changes nobody has. */
	private readonly ask = (event: Event): void => {
		if (this.drafts.some(({ keeper }) => keeper.failing)) {
			event.preventDefault();
		}
	};

	private readonly sendAll = (): void => {
		for (const { keeper } of this.drafts) {
			keeper.again();
		}
	};

	private readonly closeAll = (): void => {
		for (const { keeper } of this.drafts) {
			keeper.close();
		}
	};
}

/** The member's designs, with the changes that are still on their way. */
export function withLeft(
	designs: readonly ThemeDesign[],
	left: readonly LeftDraft<ThemeDesign>[]
): ThemeDesign[] {
	return designs.map((design) => {
		const body = left.find(({ id }) => id === design.id)?.body;
		return body ? { ...design, draft: body.look, name: body.name } : design;
	});
}
