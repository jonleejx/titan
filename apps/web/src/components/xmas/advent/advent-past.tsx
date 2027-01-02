import type { AdventPast } from "@hype/contracts/advent";
import { ADVENT_DOORS } from "@hype/contracts/advent-rules";
import Link from "next/link";

import { Num } from "@/components/core/num";

import { utcDayRange } from "../shared/season";

function Result({ label, value }: { label: string; value: number }) {
	return (
		<div className="rounded-2xl bg-muted/60 p-4">
			<dd className="font-display font-extrabold text-3xl leading-none">
				<Num value={value} />
			</dd>
			<dt className="mt-2 text-muted-foreground text-sm">{label}</dt>
		</div>
	);
}

/** What the viewer did; null when signed out. */
function ownLine({ viewerOpened }: AdventPast): string | null {
	if (viewerOpened === null) {
		return null;
	}
	return viewerOpened === 0
		? "You did not open a door that year."
		: `You opened ${viewerOpened} of ${ADVENT_DOORS} doors. Everything they gave you stays yours.`;
}

/** `/advent` between two Christmases: when the last calendar ran and its results. */
export function AdventPastCard({ past }: { past: AdventPast }) {
	const own = ownLine(past);
	return (
		<section
			aria-labelledby="advent-past"
			className="space-y-5 rounded-3xl bg-card p-5 sm:p-8"
		>
			<div className="space-y-2">
				<h2
					className="font-display font-extrabold text-3xl uppercase leading-none"
					id="advent-past"
				>
					Advent {past.year} is over
				</h2>
				<p className="max-w-prose text-[15px] text-muted-foreground">
					It ran from {utcDayRange(past.firstDate, past.lastDate)} {past.year}.
					The next calendar opens on 1 December.
				</p>
			</div>
			<dl className="grid gap-3 sm:grid-cols-3">
				<Result label="players opened a door" value={past.players} />
				<Result label="doors opened" value={past.doorsOpened} />
				<Result
					label={`players opened all ${ADVENT_DOORS}`}
					value={past.finished}
				/>
			</dl>
			{own ? (
				<p className="text-[15px]">
					{own}{" "}
					{past.viewerOpened ? (
						<Link
							className="rounded-sm font-semibold text-brand-text outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
							href="/inventory"
						>
							Your inventory
						</Link>
					) : null}
				</p>
			) : null}
		</section>
	);
}
