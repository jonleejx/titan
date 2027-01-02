"use client";

import { Button } from "@hype/ui/components/button";
import { cn } from "@hype/ui/lib/utils";
import { ChevronDownIcon } from "lucide-react";
import { Fragment, type ReactNode, useId, useState } from "react";

/** Maps drawn at once; "Show more" and a search bring the rest. */
const MAPS_STEP = 40;
/** With this many maps or fewer they are open from the start. */
const OPEN_UP_TO = 5;

export interface MapFoldState {
	onToggle: () => void;
	open: boolean;
}

/** One map: a line that opens and closes what is below it. */
export function MissionMapFold({
	children,
	lead,
	line,
	map,
	onToggle,
	open,
	warn,
}: MapFoldState & {
	/** Drawn while it is open. */
	children: ReactNode;
	/** In front of the name, outside the button. */
	lead?: ReactNode;
	/** Below the name. */
	line: ReactNode;
	map: string;
	/** The line needs a look. */
	warn: boolean;
}) {
	const panelId = useId();
	return (
		<li className="rounded-lg">
			<div className="flex min-h-12 items-center gap-3 rounded-lg px-3 hover:bg-tint">
				{lead}
				<button
					aria-controls={panelId}
					aria-expanded={open}
					className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
					onClick={onToggle}
					type="button"
				>
					<span className="min-w-0 flex-1">
						<span className="block break-all font-medium text-sm">{map}</span>
						<span
							className={cn(
								"block text-xs tabular-nums",
								warn ? "text-warning" : "text-muted-foreground"
							)}
						>
							{line}
						</span>
					</span>
					<ChevronDownIcon
						aria-hidden
						className={cn(
							"size-4 shrink-0 text-muted-foreground transition-transform",
							open && "rotate-180"
						)}
					/>
				</button>
			</div>
			<div hidden={!open} id={panelId}>
				{open ? children : null}
			</div>
		</li>
	);
}

/** Missions by map in a list that scrolls. `renderMap` draws a `MissionMapFold`. */
export function MissionMapList<G extends { map: string }>({
	groups,
	renderMap,
}: {
	groups: readonly G[];
	renderMap: (group: G, fold: MapFoldState) => ReactNode;
}) {
	/** Maps staff opened or closed; the others follow OPEN_UP_TO. */
	const [opened, setOpened] = useState<Record<string, boolean>>({});
	const [mapsShown, setMapsShown] = useState(MAPS_STEP);
	// Here, not in the caller: a search that finds nothing keeps what is open.
	if (groups.length === 0) {
		return null;
	}
	return (
		<div
			className="-mx-2 max-h-[65dvh] overflow-y-auto overscroll-contain md:max-h-[48rem]"
			data-row-scroll=""
		>
			<ul aria-label="Missions by map">
				{groups.slice(0, mapsShown).map((group) => {
					const open = opened[group.map] ?? groups.length <= OPEN_UP_TO;
					return (
						<Fragment key={group.map}>
							{renderMap(group, {
								onToggle: () =>
									setOpened((old) => ({ ...old, [group.map]: !open })),
								open,
							})}
						</Fragment>
					);
				})}
			</ul>
			{groups.length > mapsShown ? (
				<div className="p-3">
					<Button
						onClick={() => setMapsShown(mapsShown + MAPS_STEP)}
						size="sm"
						variant="outline"
					>
						Show more maps ({groups.length - mapsShown} left)
					</Button>
				</div>
			) : null}
		</div>
	);
}
