// The place of the 3D figure on show (worn-look-3d.tsx). A figure that changes
// its look is drawn anew on a canvas of its own; the one before it stays here
// until the new one is drawn. Every figure that leaves is dropped once, so its
// WebGL context goes back to the GPU.

/** Takes a figure away: its viewer, its canvas and its listeners. */
export type DropFigure = () => void;

export interface FigurePlace {
	/** Drops the figure on show. */
	clear: () => void;
	/** Whether a figure is on show. */
	filled: () => boolean;
	/**
	 * This figure is not wanted any more. On show it can stay until the next
	 * one is drawn (`stays`); one that was never on show is always dropped.
	 */
	leave: (drop: DropFigure, stays: boolean) => void;
	/** This figure is drawn: it goes on show and the one before it is dropped. */
	show: (drop: DropFigure) => void;
}

export function createFigurePlace(): FigurePlace {
	let shown: DropFigure | null = null;
	const replace = (next: DropFigure | null) => {
		const before = shown;
		shown = next;
		before?.();
	};
	return {
		clear: () => replace(null),
		filled: () => shown !== null,
		leave: (drop, stays) => {
			if (shown !== drop) {
				drop();
			} else if (!stays) {
				replace(null);
			}
		},
		show: (drop) => {
			if (shown !== drop) {
				replace(drop);
			}
		},
	};
}
