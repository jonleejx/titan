type ShowBeside = (value: string | null) => void;

/** In its own file: every page with tabs loads this, only a phone the rest. */
const roots = new WeakMap<Element, ShowBeside>();

/** `Tabs` say how the panel beside the open one is drawn (tab-slide.ts). */
export const offerPanels = (root: Element, show: ShowBeside) => {
	roots.set(root, show);
};

export const showerOf = (root: Element) => roots.get(root);
