"use client";

import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@hype/ui/components/dropdown-menu";
import { cn } from "@hype/ui/lib/utils";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";

import { NewBadge } from "./new-badge";

export interface MoreTab {
	active: boolean;
	href: string;
	onClick?: (event: MouseEvent) => void;
	/** It did not fit in the bar. */
	putAway: boolean;
	title: ReactNode;
}

/**
 * The "More" button at the end of a tab bar (#3638). On iPad and desktop it
 * holds the tabs that do not fit, and is not there when they all do. On a
 * phone, where the bar itself scrolls, it opens all of them as a drawer.
 */
export function SubNavMore({
	label,
	scroll,
	tabs,
}: {
	/** The name of the bar. */
	label: string;
	scroll: boolean;
	tabs: MoreTab[];
}) {
	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				className={cn(
					"group/button inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-2 text-muted-foreground -outline-offset-2 transition-colors hover:text-foreground focus-visible:outline-2 data-popup-open:text-foreground",
					!tabs.some(({ putAway }) => putAway) && "md:hidden"
				)}
				data-more-tabs=""
			>
				More
				<ChevronDownIcon aria-hidden="true" className="size-4" />
			</DropdownMenuTrigger>
			<DropdownMenuContent
				align="end"
				aria-label={`${label}: more tabs`}
				className="w-48"
			>
				{tabs.map(({ active, href, onClick, putAway, title }) => (
					<DropdownMenuItem
						className={cn(!putAway && "md:hidden")}
						key={href}
						onClick={onClick}
						render={
							<Link
								aria-current={active ? "page" : undefined}
								href={href as Route}
								prefetch={false}
								scroll={scroll}
							/>
						}
					>
						{title}
						<NewBadge href={href} />
						{active ? (
							<CheckIcon aria-hidden="true" className="ml-auto" />
						) : null}
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
