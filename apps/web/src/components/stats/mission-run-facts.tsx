import type { MissionRunDetail } from "@hype/contracts/mission-runs";
import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { serverHref } from "@/components/servers/utils";
import { RelativeTime } from "@/components/site/relative-time";
import { countLabel, formatNumber } from "@/lib/format";

import { modeLabel, timeLabel } from "./mission-runs";
import { Stars } from "./mission-team";
import { missionTime, teamLabel } from "./mission-times";

function Fact({ children, label }: { children: ReactNode; label: string }) {
	return (
		<div className="min-w-0 px-4 py-3">
			<dt className="text-muted-foreground text-xs">{label}</dt>
			<dd className="break-words font-semibold tabular-nums">{children}</dd>
		</div>
	);
}

/** The run in short. What was not saved with it has no field. */
export function RunFacts({ run }: { run: MissionRunDetail }) {
	const { creditGrade, lostTries, rank, seconds, server, stars, tries, waves } =
		run;
	return (
		<dl className="grid grid-cols-2 rounded-xl bg-card sm:grid-cols-4">
			{seconds === null ? null : (
				<Fact label={timeLabel(run)}>{missionTime(seconds, run.exact)}</Fact>
			)}
			{rank === undefined ? null : (
				<Fact label="Rank">#{formatNumber(rank)}</Fact>
			)}
			<Fact label="Finished">
				<RelativeTime date={run.completedAt} withTitle />
			</Fact>
			{server ? (
				<Fact label="Server">
					{server.id ? (
						<Link
							className="underline underline-offset-2"
							href={serverHref({ serverId: server.id }) as Route}
						>
							{server.name}
						</Link>
					) : (
						server.name
					)}
				</Fact>
			) : null}
			<Fact label="Mode">{modeLabel(run.mode)}</Fact>
			<Fact label="Team">{teamLabel(run.teamSize)}</Fact>
			{waves === undefined ? null : (
				<Fact label="Waves">{countLabel(waves, "wave")}</Fact>
			)}
			{tries.length > 0 ? <Fact label="Lost tries">{lostTries}</Fact> : null}
			{stars === undefined ? null : (
				<Fact label="Stars">
					<Stars stars={stars} />
				</Fact>
			)}
			{creditGrade === undefined ? null : (
				<Fact label="Credits">{creditGrade}</Fact>
			)}
		</dl>
	);
}
