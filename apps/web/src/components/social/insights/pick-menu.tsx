"use client";

// A small "Label ▾" menu that picks one of a few values (insights filters,
// reply sort, activity sort). A dropdown on a computer, a drawer as high as
// its rows on a phone.
import { Button } from "@hype/ui/components/button";
import { cn } from "@hype/ui/lib/utils";
import { ChevronDownIcon } from "lucide-react";
import { lazy, type ReactNode } from "react";
import { preloadChunk } from "@/components/core/lazy-dialog";
import { LazyMenu } from "@/components/core/lazy-menu";
import { ROW_BUTTON, ROW_TEXT } from "@/components/social/action-row";
import { TAP_AREA } from "@/lib/tap-area";

/* The menu loads on the button's first press. */
const loadPopup = () => import("./pick-menu-popup");
const PickMenuPopup = lazy(() =>
	loadPopup().then((m) => ({ default: m.PickMenuPopup }))
);
const preloadPopup = preloadChunk(loadPopup);

export function PickMenu<T extends string>({
	title,
	value,
	labels,
	onChange,
	icon,
	className,
	align = "start",
	size = "xs",
}: {
	/** What is picked ("Sort replies"): the menu's heading and the button's name. */
	title: string;
	value: T;
	labels: Record<T, string>;
	onChange: (next: T) => void;
	icon?: ReactNode;
	className?: string;
	align?: "start" | "end";
	/** "row": as large as the buttons of a post's action row (#1415). */
	size?: "row" | "xs";
}) {
	const options = Object.keys(labels) as T[];
	const row = size === "row";
	const buttonProps = {
		"aria-label": `${title}: ${labels[value]}`,
		className: cn(
			row
				? cn(ROW_BUTTON, ROW_TEXT, "gap-1.5 px-2.5 text-foreground")
				: "gap-1 px-2 text-muted-foreground",
			TAP_AREA,
			className
		),
		size: row ? ("default" as const) : ("xs" as const),
		variant: "ghost" as const,
	};
	const face = (
		<>
			{icon}
			{labels[value]}
			<ChevronDownIcon className={row ? "size-4" : "size-3.5"} />
		</>
	);

	const trigger = <Button {...buttonProps}>{face}</Button>;
	return (
		<LazyMenu
			popup={
				<PickMenuPopup
					align={align}
					onChange={(next) => onChange(next as T)}
					options={options.map((option) => ({
						label: labels[option],
						value: option,
					}))}
					title={title}
					trigger={trigger}
					value={value}
				/>
			}
			preload={preloadPopup}
			trigger={trigger}
		/>
	);
}
