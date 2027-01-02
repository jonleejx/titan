// Presentational pieces shared by the workshop + votes pages (server-safe).
import { stripColourCodes } from "@hype/contracts/colour-codes";
import { Badge } from "@hype/ui/components/badge";
import { cn } from "@hype/ui/lib/utils";
import { BugIcon, LightbulbIcon } from "lucide-react";
import type { ReactNode } from "react";
import { PlayerPicture } from "@/components/player/player-picture";
import { ReadFlairName } from "@/components/player/read-flair-name";
import { PlayerBadges } from "@/components/player/row-badges";
import { PlayerLink } from "@/components/social/profile-hover";
import type { Author, ReviewResult, VoteCategory } from "./types";

export function AuthorChip({
	author,
	size = "sm",
	subtitle,
}: {
	author: Author;
	size?: "sm" | "default";
	subtitle?: ReactNode;
}) {
	const inner = (
		<span className="flex min-w-0 items-center gap-2">
			<PlayerPicture
				className={size === "sm" ? "size-6" : "size-8"}
				player={author}
			/>
			<span className="min-w-0">
				<span className="flex items-center gap-1.5">
					<ReadFlairName
						className="truncate font-medium text-sm"
						nameColor={author.nameColor}
						steamId={author.steamId}
					>
						{author.name}
					</ReadFlairName>
					<PlayerBadges
						level={author.level}
						rebirths={author.rebirths}
						steamId={author.steamId}
					/>
				</span>
				{subtitle ? (
					<span className="block text-muted-foreground text-xs">
						{subtitle}
					</span>
				) : null}
			</span>
		</span>
	);
	return author.steamId ? (
		<PlayerLink className="min-w-0 hover:opacity-80" steamId={author.steamId}>
			{inner}
		</PlayerLink>
	) : (
		inner
	);
}

const STATUS: Record<ReviewResult, { label: string; className: string }> = {
	accepted: {
		className: "bg-success/10 text-success",
		label: "Accepted",
	},
	changes: {
		className: "bg-warning/10 text-warning",
		label: "Needs changes",
	},
	closed: { className: "text-muted-foreground", label: "Closed" },
	closed_mod: {
		className: "bg-destructive/10 text-destructive",
		label: "Closed by mod",
	},
	pending: { className: "text-muted-foreground", label: "Pending" },
};

/**
 * Solid surface for a badge laid over a thumbnail: outline/tinted badges are
 * transparent and unreadable on busy images.
 */
export const ON_MEDIA_BADGE = "bg-background/90 backdrop-blur-sm";

export function StatusBadge({
	result,
	onMedia = false,
}: {
	result: ReviewResult;
	/** Rendered over an image (thumbnail overlay). */
	onMedia?: boolean;
}) {
	const s = STATUS[result] ?? STATUS.pending;
	return (
		<Badge
			className={cn(s.className, onMedia && ON_MEDIA_BADGE)}
			variant="outline"
		>
			{s.label}
		</Badge>
	);
}

/** What a vote can be about (#399), in the order the vote form offers it. */
export const VOTE_CATEGORIES: { label: string; value: VoteCategory }[] = [
	{ label: "None", value: "none" },
	{ label: "Bug", value: "bug" },
	{ label: "Suggestion", value: "suggestion" },
];

/** "Bug" or "Suggestion" on a vote; nothing for a vote about neither. */
export function VoteCategoryBadge({ category }: { category: VoteCategory }) {
	if (category === "none") {
		return null;
	}
	return category === "bug" ? (
		<Badge variant="destructive">
			<BugIcon />
			Bug
		</Badge>
	) : (
		<Badge variant="secondary">
			<LightbulbIcon />
			Suggestion
		</Badge>
	);
}

/**
 * A vote's state in words. "pending" only means nobody reviewed the vote yet,
 * so an open vote reads "In progress" and one whose time ran out "Ended".
 * The vote card, the vote page and My Votes all use this.
 */
export function voteStatusLabel(
	result: ReviewResult,
	expired: boolean
): string {
	if (result !== "pending") {
		return (STATUS[result] ?? STATUS.pending).label;
	}
	return expired ? "Ended" : "In progress";
}

export function VoteStatusBadge({
	result,
	expired,
}: {
	result: ReviewResult;
	expired: boolean;
}) {
	if (result !== "pending") {
		return <StatusBadge result={result} />;
	}
	return (
		<Badge
			className={expired ? "text-muted-foreground" : undefined}
			variant="outline"
		>
			{expired ? null : (
				<span
					aria-hidden
					className="size-1.5 rounded-full bg-success motion-safe:animate-pulse"
				/>
			)}
			{voteStatusLabel(result, expired)}
		</Badge>
	);
}

export function TagList({ tags }: { tags: string[] }) {
	if (tags.length === 0) {
		return null;
	}
	return (
		<div className="flex flex-wrap gap-1">
			{tags.map((tag) => (
				<Badge
					className="wrap-anywhere h-auto max-w-full whitespace-normal"
					key={tag}
					variant="secondary"
				>
					{tag}
				</Badge>
			))}
		</div>
	);
}

export function StatChip({
	label,
	value,
	icon,
}: {
	label: string;
	value: ReactNode;
	icon?: ReactNode;
}) {
	return (
		<div className="flex min-w-24 flex-col gap-0.5 rounded-lg bg-tint px-3 py-2">
			<span className="flex items-center gap-1 text-muted-foreground text-xs">
				{icon}
				{label}
			</span>
			<span className="font-medium text-sm tabular-nums">{value}</span>
		</div>
	);
}

/**
 * Section of a form with a numbered title. It counts itself (the sections of a
 * form are siblings): which ones show depends on what is being sent.
 */
export function FormSection({
	title,
	description,
	children,
}: {
	title: string;
	description?: string;
	children: ReactNode;
}) {
	return (
		<section className="grid gap-4 border-b py-6 [counter-increment:form-step] last:border-b-0 md:grid-cols-[220px_1fr]">
			<div className="space-y-1">
				<h2 className="font-medium text-sm before:mr-2 before:text-muted-foreground before:tabular-nums before:content-[counter(form-step,decimal-leading-zero)]">
					{title}
				</h2>
				{description ? (
					<p className="text-muted-foreground text-xs">{description}</p>
				) : null}
			</div>
			<div className="grid gap-4">{children}</div>
		</section>
	);
}

/**
 * Strip legacy "#RRGGBB" colour codes from item names. (Quality colours are
 * the site's `QUALITY_RGB`, @/lib/items; a tag's coloured runs come from
 * `decodeTagText`, @hype/contracts/workshop-tags.)
 */
export const stripColorCodes = (name: string): string => stripColourCodes(name);
