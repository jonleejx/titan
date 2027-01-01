"use client";

// The bars of a pet's stats for the parts that are on nearly every page, such as
// the hover card of an item: the code comes with the first pet that is shown, so
// a page without one does not load it.
import dynamic from "next/dynamic";
import type { ComponentProps } from "react";

import type { PetStatBars } from "./pet-stat-bars";

const Bars = dynamic(
	() => import("./pet-stat-bars").then((m) => m.PetStatBars),
	// As high as the four small bars, so nothing below them moves.
	{ loading: () => <span aria-hidden="true" className="block h-[61px]" /> }
);

/** PetStatBars, small. Nothing for an item that is not a pet. */
export function LazyPetStatBars({
	stats,
	...props
}: Omit<ComponentProps<typeof PetStatBars>, "compact">) {
	return stats ? <Bars {...props} compact stats={stats} /> : null;
}
