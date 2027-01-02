"use client";

import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@hype/ui/components/table";
import type { ReactNode } from "react";

import { Num } from "@/components/core/num";

import { Panel } from "../kit/surface";
import { Section } from "../shared";
import { type Basis, type ComparisonLine, comparisonLines } from "./comparison";
import { Money } from "./table";
import { missingText, SOURCE_LABELS } from "./totals";

const percent = new Intl.NumberFormat("en-US", {
	maximumFractionDigits: 2,
	style: "percent",
});

/** A result, or why there is none, and the days it rests on. */
function Result<T>({
	basis,
	children,
	missing,
}: {
	basis: Basis<T>;
	children: (value: T) => ReactNode;
	missing: string;
}) {
	if (basis.value === null) {
		return <span className="text-muted-foreground">{missing}</span>;
	}
	return (
		<>
			{children(basis.value)}
			{basis.days < basis.of ? (
				<span className="block text-muted-foreground text-xs">
					From {basis.days} of {basis.of} days
				</span>
			) : null}
		</>
	);
}

const COLUMNS: {
	draw: (line: ComparisonLine) => ReactNode;
	label: string;
}[] = [
	{
		draw: ({ requests, source }) =>
			requests === null ? (
				<span className="text-muted-foreground">
					{missingText(source, "requests")}
				</span>
			) : (
				<Num value={requests} />
			),
		label: "Asked for",
	},
	{
		draw: ({ filled, source }) => (
			<Result basis={filled} missing={missingText(source, "requests")}>
				{(value) => percent.format(value)}
			</Result>
		),
		label: "Filled",
	},
	{
		draw: ({ earnedPerRequests, source }) => (
			<Result
				basis={earnedPerRequests}
				missing={missingText(source, "requests")}
			>
				{(value) => <Money value={value} />}
			</Result>
		),
		label: "Per 1,000 asked",
	},
	{
		draw: ({ earnedPerShown }) => (
			<Result basis={earnedPerShown} missing="Not known">
				{(value) => <Money value={value} />}
			</Result>
		),
		label: "Per 1,000 shown",
	},
	{
		draw: ({ openedShare, source }) => (
			<Result basis={openedShare} missing={missingText(source, "opened")}>
				{(value) => percent.format(value)}
			</Result>
		),
		label: "Opened",
	},
];

interface LinesProps {
	lines: readonly ComparisonLine[];
	placeName: (place: string) => string;
}

function Rows({ lines, placeName }: LinesProps) {
	return (
		<Table>
			<TableHeader>
				<TableRow>
					<TableHead>Source</TableHead>
					<TableHead>Place</TableHead>
					<TableHead>Network</TableHead>
					{COLUMNS.map(({ label }) => (
						<TableHead className="text-right" key={label}>
							{label}
						</TableHead>
					))}
				</TableRow>
			</TableHeader>
			<TableBody>
				{lines.map((line) => (
					<TableRow key={line.key}>
						<TableCell>{SOURCE_LABELS[line.source]}</TableCell>
						<TableCell className="max-w-56 truncate">
							{placeName(line.place)}
						</TableCell>
						<TableCell>{line.payer}</TableCell>
						{COLUMNS.map(({ draw, label }) => (
							<TableCell className="text-right tabular-nums" key={label}>
								{draw(line)}
							</TableCell>
						))}
					</TableRow>
				))}
			</TableBody>
		</Table>
	);
}

function Cards({ lines, placeName }: LinesProps) {
	return (
		<ul className="grid gap-2 p-2">
			{lines.map((line) => (
				<li className="space-y-2 rounded-lg bg-tint p-3" key={line.key}>
					<div className="text-sm">
						<p className="font-medium">{SOURCE_LABELS[line.source]}</p>
						<p className="break-words text-muted-foreground text-xs">
							{[placeName(line.place), line.payer].filter(Boolean).join(", ")}
						</p>
					</div>
					<dl className="grid grid-cols-2 gap-2 text-sm tabular-nums">
						{COLUMNS.map(({ draw, label }) => (
							<div key={label}>
								<dt className="text-muted-foreground text-xs">{label}</dt>
								<dd>{draw(line)}</dd>
							</div>
						))}
					</dl>
				</li>
			))}
		</ul>
	);
}

/**
 * Which source or network brings in the most for the same work
 * (titantf/titan#953): a table where the page is wide enough, else cards.
 */
export function SourceComparison({
	placeName,
	rows,
}: {
	placeName: (place: string) => string;
	rows: Parameters<typeof comparisonLines>[0];
}) {
	const lines = comparisonLines(rows);
	if (lines.length === 0) {
		return null;
	}
	return (
		<Section
			description="What each source earned for every 1,000 times it was asked for an ad and every 1,000 times it showed one. For a network, only days with both numbers count."
			title="Sources compared"
		>
			<Panel className="@container" flush>
				<div className="@4xl:block hidden">
					<Rows lines={lines} placeName={placeName} />
				</div>
				<div className="@4xl:hidden">
					<Cards lines={lines} placeName={placeName} />
				</div>
			</Panel>
		</Section>
	);
}
