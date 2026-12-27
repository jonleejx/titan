// A job for one Machine Attacks episode never asks for more robots than its
// missions send in one run (#3297: 60 robots in a mission with five).
// `bun run game:test`.
import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import {
	GUILD_JOBS,
	POOL_JOBS,
} from "../../apps/server/src/services/game/challenges-contracts/job-pool/index";

const MISSIONS = join(
	import.meta.dir,
	"..",
	"..",
	"game/custom/mvm/population"
);
const TOTAL_COUNT = /^[^/\n]*\bTotalCount"?\s+"?(\d+)/gimu;
const ONE_EPISODE = /^(mvm_ma_ep\w+_)\*$/u;

/** Robots each mission of an episode sends in one run. */
const robotsOf = (episode: string): number[] =>
	readdirSync(MISSIONS)
		.filter((file) => file.startsWith(episode) && file.endsWith(".pop"))
		.map((file) =>
			[
				...readFileSync(join(MISSIONS, file), "utf8").matchAll(TOTAL_COUNT),
			].reduce((sum, [, count]) => sum + Number(count), 0)
		);

test("every episode's missions have the robots its jobs ask for", () => {
	const checked: string[] = [];
	const short: string[] = [];
	for (const { name, tasks } of [...POOL_JOBS, ...GUILD_JOBS]) {
		for (const { description, goal, map, module } of tasks) {
			const episode = ONE_EPISODE.exec(map ?? "")?.[1];
			const robots = episode && module === "kill" ? robotsOf(episode) : [];
			if (robots.length > 0) {
				checked.push(description);
			}
			if (robots.some((count) => count < goal)) {
				short.push(`${name}: ${description}: ${Math.min(...robots)} come`);
			}
		}
	}
	expect(short).toEqual([]);
	expect(checked.length).toBeGreaterThanOrEqual(10);
});
