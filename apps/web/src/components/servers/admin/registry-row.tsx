"use client";

import { adminServerAnchor } from "@hype/contracts/admin-search";
import { Badge } from "@hype/ui/components/badge";
import { Button } from "@hype/ui/components/button";
import { TableRow } from "@hype/ui/components/table";
import {
	KeyRoundIcon,
	PencilIcon,
	ShieldOffIcon,
	SlidersHorizontalIcon,
	TerminalIcon,
	Trash2Icon,
} from "lucide-react";
import Link from "next/link";

import { StackCell } from "@/components/admin/kit/stack-table";
import { ConfirmButton } from "@/components/core/confirm-button";
import { RelativeTime } from "@/components/site/relative-time";

import { consoleHref } from "./console/console-queries";
import type { RegistryServer } from "./registry-list";
import { serverHref } from "./server-links";
import { ServerPlaceName } from "./server-place-name";
import { SponsorActions, SponsorCell } from "./sponsor-dialog";

interface RegistryRowProps {
	onDelete: () => void;
	onEdit: () => void;
	/** A new plugin token; `revoke` stops the old one at once. */
	onToken: (revoke: boolean) => void;
	removing: boolean;
	/** Root also sets the sponsor, opens the sponsor's page and deletes. */
	root: boolean;
	rotating: boolean;
	server: RegistryServer;
}

/** One server of the registry, with its buttons at the end. */
export function RegistryRow(props: RegistryRowProps) {
	const { server } = props;
	return (
		<TableRow id={adminServerAnchor(server.id)}>
			<StackCell className="font-mono text-xs lg:pl-4" label="Number">
				{server.label}
			</StackCell>
			<StackCell className="max-w-72 text-sm" lead>
				<Link
					className="block rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
					href={serverHref(server.id)}
				>
					<ServerPlaceName place={server.place} />
				</Link>
			</StackCell>
			<StackCell className="text-xs" label="Region">
				{server.place.region}
			</StackCell>
			{/* A cell with nothing in it goes away below lg, with its label. */}
			<StackCell label="Tags">
				{hasTags(server) ? <ServerTags server={server} /> : null}
			</StackCell>
			<StackCell label="Sponsor">
				<SponsorCell sponsor={server.sponsor} />
			</StackCell>
			<StackCell className="text-muted-foreground text-xs" label="Heartbeat">
				{server.lastHeartbeatAt ? (
					<RelativeTime date={server.lastHeartbeatAt} />
				) : (
					"Never"
				)}
			</StackCell>
			<StackCell className="max-lg:ml-auto max-sm:basis-full lg:pr-4">
				<RowActions {...props} />
			</StackCell>
		</TableRow>
	);
}

const hasTags = ({ enabled, featured, hasToken, tags }: RegistryServer) =>
	!(enabled && hasToken) || featured || tags.length > 0;

/** What sets the server apart, in words: a hidden one is not greyed out. */
function ServerTags({ server }: { server: RegistryServer }) {
	return (
		<div className="flex flex-wrap gap-1">
			{server.enabled ? null : <Badge variant="secondary">hidden</Badge>}
			{server.featured ? <Badge variant="secondary">featured</Badge> : null}
			{server.tags.map((t) => (
				<Badge key={t} variant="outline">
					{t}
				</Badge>
			))}
			{server.hasToken ? null : <Badge variant="destructive">no token</Badge>}
		</div>
	);
}

/** What deleting the server does to its sponsor; nothing without one. */
function sponsorOnDelete(
	sponsor: RegistryServer["sponsor"]
): string | undefined {
	if (!sponsor) {
		return;
	}
	const name = sponsor.ownerName || sponsor.ownerSteamId || "A player";
	return sponsor.source === "order"
		? `${name} sponsors this server with a paid order. Deleting the server does not end that order.`
		: `${name} sponsors this server. The sponsorship ends with it.`;
}

/**
 * The icon buttons of a row. Each name and question says which server it is
 * for: without the row in sight, "Delete" alone could be any of them. On a
 * phone they stand on one line, from edge to edge: the eight of a sponsored
 * server just fit, and shrink a little where the phone is narrower.
 */
function RowActions({
	onDelete,
	onEdit,
	onToken,
	removing,
	root,
	rotating,
	server,
}: RegistryRowProps) {
	const name = `${server.label} ${server.place.name}`;
	return (
		<div className="flex justify-end gap-1 lg:pointer-coarse:flex-wrap max-sm:-mx-3.5 max-sm:justify-start max-sm:gap-0 max-sm:*:min-w-0 max-sm:*:shrink">
			<Button
				aria-label={`Live console of ${name}`}
				className="pointer-coarse:size-11 max-sm:size-11"
				nativeButton={false}
				render={<Link href={consoleHref(server)} />}
				size="icon-xs"
				variant="ghost"
			>
				<TerminalIcon />
			</Button>
			<Button
				aria-label={`Edit ${name}`}
				className="pointer-coarse:size-11 max-sm:size-11"
				onClick={onEdit}
				size="icon-xs"
				variant="ghost"
			>
				<PencilIcon />
			</Button>
			<ConfirmButton
				busy={rotating}
				className="pointer-coarse:size-11 max-sm:size-11"
				description="The old token keeps working for 15 minutes, so the server can be redeployed without errors."
				label={`Rotate the plugin token of ${name}`}
				onConfirm={() => onToken(false)}
				size="icon-xs"
				title={`Issue a new plugin token for ${name}?`}
				variant="ghost"
			>
				<KeyRoundIcon />
			</ConfirmButton>
			<ConfirmButton
				busy={rotating}
				className="pointer-coarse:size-11 max-sm:size-11"
				confirmLabel="Revoke"
				description="Token compromised: the old token stops working immediately, and the server is offline until it runs with the new one."
				destructive
				label={`Revoke the plugin token of ${name} now`}
				onConfirm={() => onToken(true)}
				size="icon-xs"
				title={`Revoke the plugin token of ${name} now?`}
				variant="ghost"
			>
				<ShieldOffIcon />
			</ConfirmButton>
			{root ? (
				<>
					{server.sponsor && server.enabled ? (
						<Button
							aria-label={`Management page of ${name}`}
							className="pointer-coarse:size-11 max-sm:size-11"
							nativeButton={false}
							render={<Link href={`/servers/sponsored/manage/${server.id}`} />}
							size="icon-xs"
							variant="ghost"
						>
							<SlidersHorizontalIcon />
						</Button>
					) : null}
					<SponsorActions name={name} server={server} />
					<ConfirmButton
						busy={removing}
						className="pointer-coarse:size-11 max-sm:size-11"
						confirmLabel="Delete"
						description={sponsorOnDelete(server.sponsor)}
						destructive
						label={`Delete ${name}`}
						onConfirm={onDelete}
						size="icon-xs"
						title={`Delete ${server.address}?`}
						variant="ghost"
					>
						<Trash2Icon />
					</ConfirmButton>
				</>
			) : null}
		</div>
	);
}
