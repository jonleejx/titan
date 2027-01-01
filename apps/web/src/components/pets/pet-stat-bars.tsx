// A pet's Attack, Defence and Health as bars (#6861), and its Strength, which is
// the three together. One component for every place that shows them, so a bar
// means the same everywhere: its end is the most any pet can have.
//
// Spans only: it also stands in a button and in the text of a confirmation.
import { petPower } from "@hype/contracts/pets/battle";
import {
	PET_STAT_BEST,
	type PetStats,
} from "@hype/contracts/pets/battle-scale";
import { cn } from "@hype/ui/lib/utils";
import {
	DumbbellIcon,
	HeartPulseIcon,
	type LucideIcon,
	ShieldIcon,
	SwordIcon,
} from "lucide-react";

/** What is known of a pet's stats. One that is not known has no bar. */
export type KnownStats = Partial<PetStats> | null | undefined;

/** The pets a pet is compared with. */
export interface StatRivals {
	pets: readonly KnownStats[];
	/** Who has the best of theirs: "the other pet", "the strongest guard". */
	who: string;
}

const STATS: readonly {
	Icon: LucideIcon;
	key: keyof PetStats;
	label: string;
	tone: string;
}[] = [
	{
		Icon: DumbbellIcon,
		key: "strength",
		label: "Strength",
		tone: "text-warning",
	},
	{ Icon: SwordIcon, key: "attack", label: "Attack", tone: "text-destructive" },
	{
		Icon: ShieldIcon,
		key: "defence",
		label: "Defence",
		tone: "text-brand-text",
	},
	{
		Icon: HeartPulseIcon,
		key: "health",
		label: "Health",
		tone: "text-success",
	},
];

/** One of its stats, or null when it is not known: never a made-up 0. */
function statOf(stats: KnownStats, key: keyof PetStats): number | null {
	const { attack, defence, health } = stats ?? {};
	const known = stats?.[key];
	if (typeof known === "number") {
		return known;
	}
	return key === "strength" &&
		attack !== undefined &&
		defence !== undefined &&
		health !== undefined
		? petPower({ attack, defence, health })
		: null;
}

/** The highest the others have, or null when none of them has it. */
function bestOf(
	rivals: StatRivals | undefined,
	key: keyof PetStats
): number | null {
	const theirs = (rivals?.pets ?? []).flatMap(
		(stats) => statOf(stats, key) ?? []
	);
	return theirs.length > 0 ? Math.max(...theirs) : null;
}

const widthOf = (value: number, key: keyof PetStats): string =>
	`${Math.min(100, (Math.max(0, value) / PET_STAT_BEST[key]) * 100)}%`;

/** ", 12 more than the other pet", for a screen reader. */
function differenceText(by: number, who: string): string {
	if (by === 0) {
		return `, the same as ${who}`;
	}
	return `, ${Math.abs(by)} ${by > 0 ? "more" : "less"} than ${who}`;
}

/** Which way, by its shape; how much, where there is room for it. */
function Difference({ by }: { by: number }) {
	if (by === 0) {
		return <span className="text-muted-foreground">=</span>;
	}
	return (
		<span className={by > 0 ? "text-success" : "text-muted-foreground"}>
			{by > 0 ? "▲" : "▼"}
			<span className="hidden @[11rem]:inline">{Math.abs(by)}</span>
		</span>
	);
}

/**
 * The bars of one pet. Nothing at all for a pet whose stats are not known.
 * Where it is narrow the icon stands for the name, which is still read out.
 */
export function PetStatBars({
	against,
	className,
	compact = false,
	stats,
}: {
	/** Each bar gets a line where the best of these is, and the difference. */
	against?: StatRivals;
	className?: string;
	/** Small text and thin bars, for a tile, a card or a row. */
	compact?: boolean;
	stats: KnownStats;
}) {
	const rows = STATS.flatMap((stat) => {
		const value = statOf(stats, stat.key);
		return value === null
			? []
			: [{ ...stat, best: bestOf(against, stat.key), value }];
	});
	if (rows.length === 0) {
		return null;
	}
	const compared = rows.some(({ best }) => best !== null);
	return (
		<span
			className={cn(
				"@container relative grid w-full items-center text-left tabular-nums",
				compact
					? "gap-x-1 gap-y-0.5 text-[11px] leading-tight"
					: "gap-x-2 gap-y-1.5 text-sm",
				compared
					? "grid-cols-[auto_minmax(0,1fr)_auto_auto]"
					: "grid-cols-[auto_minmax(0,1fr)_auto]",
				className
			)}
			data-slot="pet-stat-bars"
		>
			{rows.map(({ best, Icon, key, label, tone, value }) => (
				<span className="contents" key={key}>
					{/* Text and not a meter: inside a button only text is read. */}
					<span className="sr-only">
						{`${label} ${value} of ${PET_STAT_BEST[key]}`}
						{best === null || !against
							? ""
							: differenceText(value - best, against.who)}
						{". "}
					</span>
					<span aria-hidden="true" className="contents">
						<span className="flex items-center gap-1" title={label}>
							<Icon
								className={cn("shrink-0", tone, compact ? "size-3" : "size-4")}
							/>
							<span className="hidden text-muted-foreground @[11rem]:inline">
								{label}
							</span>
						</span>
						<span
							className={cn(
								"relative block rounded-full bg-current/20",
								tone,
								compact ? "h-1" : "h-2"
							)}
						>
							<span
								className="block h-full rounded-full bg-current"
								style={{ width: widthOf(value, key) }}
							/>
							{best === null ? null : (
								<span
									className="absolute -inset-y-0.5 w-0.5 -translate-x-1/2 rounded-full bg-foreground"
									style={{ left: widthOf(best, key) }}
								/>
							)}
						</span>
						<span className="min-w-[3ch] text-right font-semibold text-foreground">
							{value}
						</span>
						{compared ? (
							<span>
								{best === null ? null : <Difference by={value - best} />}
							</span>
						) : null}
					</span>
				</span>
			))}
		</span>
	);
}

/** What the signs of a comparison mean, once for all the pets in it. */
export function PetStatLegend({
	className,
	who,
}: {
	className?: string;
	who: string;
}) {
	return (
		// A screen reader hears the difference in every bar.
		<span
			aria-hidden="true"
			className={cn("block text-muted-foreground text-xs", className)}
		>
			▲ more and ▼ less than {who}, which is the line on each bar.
		</span>
	);
}
