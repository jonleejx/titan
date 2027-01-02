// The bar of a stat with a real maximum (#6861): a pet's Attack, how good a
// roll of a weapon is. Its end is the most there can be, so never draw one for
// a number without an end.
//
// Only the drawing, in the colour of its text: the place that shows it also
// says the name and the number, and hides this from a screen reader. Spans
// only, because it also stands in a button.
import { cn } from "@hype/ui/lib/utils";

const shareOf = (value: number, max: number): string =>
	`${Math.min(100, (Math.max(0, value) / max) * 100)}%`;

export function StatBar({
	className,
	compact = false,
	mark = null,
	max,
	value,
}: {
	className?: string;
	/** A thin bar, for small text. */
	compact?: boolean;
	/** A line on the bar at this value, to compare with. */
	mark?: number | null;
	/** The most this stat can be. */
	max: number;
	value: number;
}) {
	return (
		<span
			className={cn(
				"relative block rounded-full bg-current/20",
				className,
				compact ? "h-1" : "h-2"
			)}
		>
			<span
				className="block h-full rounded-full bg-current"
				style={{ width: shareOf(value, max) }}
			/>
			{mark === null ? null : (
				<span
					className="absolute -inset-y-0.5 w-0.5 -translate-x-1/2 rounded-full bg-foreground"
					style={{ left: shareOf(mark, max) }}
				/>
			)}
		</span>
	);
}
