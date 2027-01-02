"use client";

import { Button } from "@hype/ui/components/button";
import { Input } from "@hype/ui/components/input";
import { useId } from "react";

import { useZonePlace } from "@/hooks/use-viewer-zone";

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** A day from the address; "" when it is none. */
export const dayOf = (value: string): string =>
	DAY_RE.test(value) ? value : "";

/** Two day fields of a filter bar ("" is open), on the viewer's clock. */
export function DayRange({
	from,
	label,
	onChange,
	to,
}: {
	from: string;
	/** Before the first field: "Written from". */
	label: string;
	onChange: (patch: { from?: string; to?: string }) => void;
	to: string;
}) {
	const id = useId();
	const place = useZonePlace();
	return (
		<>
			<label
				className="flex items-center gap-2 text-muted-foreground text-sm max-sm:flex-1 max-sm:basis-32 max-sm:flex-col max-sm:items-start max-sm:gap-1"
				htmlFor={`from-${id}`}
			>
				{label}
				<Input
					className="h-9 w-40 text-foreground tabular-nums max-sm:w-full"
					id={`from-${id}`}
					max={to || undefined}
					onChange={(e) => onChange({ from: e.target.value })}
					type="date"
					value={from}
				/>
			</label>
			<label
				className="flex items-center gap-2 text-muted-foreground text-sm max-sm:flex-1 max-sm:basis-32 max-sm:flex-col max-sm:items-start max-sm:gap-1"
				htmlFor={`to-${id}`}
			>
				to
				<Input
					className="h-9 w-40 text-foreground tabular-nums max-sm:w-full"
					id={`to-${id}`}
					min={from || undefined}
					onChange={(e) => onChange({ to: e.target.value })}
					type="date"
					value={to}
				/>
			</label>
			<span className="text-muted-foreground text-xs">Days in {place}</span>
			{from || to ? (
				<Button
					onClick={() => onChange({ from: "", to: "" })}
					size="sm"
					variant="ghost"
				>
					Clear dates
				</Button>
			) : null}
		</>
	);
}
