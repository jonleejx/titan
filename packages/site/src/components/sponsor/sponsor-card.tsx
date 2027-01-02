"use client";

import type { AdCountKind } from "@hype/contracts/ad-earnings";
import type { SponsorLine } from "@hype/contracts/sponsor-lines";
import { Button } from "@hype/ui/components/button";
import { cn } from "@hype/ui/lib/utils";
import { XIcon } from "lucide-react";
import { useCallback, useRef } from "react";

import { useSeen } from "./use-seen";

/** Where the card is: over the chat's message box, in a page or a sidebar. */
export type SponsorLook = "chat" | "page" | "sidebar";

const BOX: Record<SponsorLook, string> = {
	chat: "mx-4 flex h-14 items-center gap-3 bg-tint pr-1 pl-3 md:mx-6",
	page: "flex min-h-14 items-center gap-3 bg-card py-1 pr-1 pl-4",
	sidebar: "grid grid-cols-[1fr_auto] items-center bg-tint pb-3 pl-3",
};

const LINK: Record<SponsorLook, string> = {
	chat: "line-clamp-2",
	page: "break-words py-1",
	// Under the label and the button, over the whole width.
	sidebar: "order-last col-span-2 break-words pr-3",
};

/**
 * One labelled ad line of a sponsor (titantf/titan#99, #953). Without a
 * sponsor it is not there at all.
 */
export function SponsorCard({
	line,
	look,
	onClose,
	onCount,
}: {
	line: SponsorLine | null;
	look: SponsorLook;
	onClose: () => void;
	/** The line was seen, or its link was opened (#953). */
	onCount: (kind: AdCountKind) => void;
}) {
	const box = useRef<HTMLElement>(null);
	const seen = useCallback(() => onCount("shown"), [onCount]);
	useSeen(box, line?.id, seen);
	if (!line) {
		return null;
	}
	return (
		<aside
			aria-label="Sponsor"
			className={cn("shrink-0 rounded-2xl", BOX[look])}
			data-testid={`sponsor-${look}`}
			ref={box}
		>
			<span className="shrink-0 justify-self-start rounded-full border px-2 py-0.5 font-medium text-muted-foreground text-xs">
				Sponsor
			</span>
			<a
				className={cn(
					"min-w-0 flex-1 text-sm leading-5 underline-offset-2 hover:underline",
					LINK[look]
				)}
				href={line.href}
				onAuxClick={(e) => {
					// The middle button opens a new tab too.
					if (e.button === 1) {
						onCount("opened");
					}
				}}
				onClick={() => onCount("opened")}
				rel="sponsored noopener noreferrer"
				target="_blank"
			>
				<span className="font-bold">{line.sponsor}</span> {line.text}
				<span className="sr-only"> (opens in a new tab)</span>
			</a>
			<Button
				aria-label={`Hide the sponsor line of ${line.sponsor}`}
				className="size-11 shrink-0 rounded-full"
				onClick={onClose}
				size="icon"
				variant="ghost"
			>
				<XIcon />
			</Button>
		</aside>
	);
}
