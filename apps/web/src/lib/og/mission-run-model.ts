/**
 * The share card of one finished MvM run (#1893): its map's picture, the
 * mission, the time and the team, and in words what the page of the run says
 * too: x1000 or the extended upgrades, its modifiers, and why it has no rank.
 * Pure; load-mission-run.ts reads the data.
 */
import type { MissionRunDetail } from "@hype/contracts/mission-runs";

import { modeCover } from "@/components/servers/modes";
import { prettyMap } from "@/components/servers/rotation-model";
import {
	modeLabel,
	timeLabel,
	unrankedText,
} from "@/components/stats/mission-runs";
import {
	missionTime,
	modsText,
	teamLabel,
} from "@/components/stats/mission-times";

import type { DetailCardModel } from "./detail-card";
import { formatCount } from "./text";

export function missionRunCard(
	run: MissionRunDetail,
	thumbnailUrl?: string | null
): DetailCardModel {
	const { exact, mission, mode, seconds, teamSize, waves } = run;
	const map = prettyMap(mission.map);
	return {
		alt: `A finished run of ${mission.name}, a Mann vs. Machine mission on ${map}, on Titan.`,
		art: { kind: "cover", src: thumbnailUrl || modeCover("mvm") },
		facts: [
			...(seconds === null
				? []
				: [{ label: timeLabel(run), value: missionTime(seconds, exact) }]),
			{ label: "Team", value: teamLabel(teamSize) },
			...(waves
				? [
						{
							label: waves === 1 ? "Wave" : "Waves",
							value: formatCount(waves),
						},
					]
				: []),
		],
		kind: "MvM run",
		text: [
			map,
			mode === "normal" ? null : modeLabel(mode),
			modsText(run),
			unrankedText(run),
		]
			.filter(Boolean)
			.join(". "),
		title: mission.name,
	};
}
