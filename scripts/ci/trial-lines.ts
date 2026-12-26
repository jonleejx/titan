// The line of each job of a trial run (try.yml, #966): a JSON object such as
// {"types-web":4,"tests-3":14} for `side-<n>`, the lines only trials use (list in
// ci.yml). Every job gets the line with the least work in it, counted from the
// jobs of the other trials: with fixed lines by odd and even run numbers one half
// waited two hours while the other half waited one. Job names end in their line
// ("Tests (3), side-14"), which is how a later run finds the work in each.
import { appendFileSync } from "node:fs";

/** Lines of trials alone. One more is one machine less for the pushes to main. */
export const LINES = [3, 4, 5, 6, 12, 13, 14];

/** Usual minutes of a job, by the start of its name. */
const MINUTES: [string, number][] = [
	["Tests", 6],
	["Build", 5],
	["Type check", 4],
	["Game plugins", 4],
	["Lint", 3],
];
const LINE = /, side-(\d+)$/;

export interface TrialJob {
	name: string;
	status: string;
}

const minutesOf = (name: string): number =>
	MINUTES.find(([start]) => name.startsWith(start))?.[1] ?? 0;

/** Minutes of work in each line: all of a waiting job, half of a running one. */
export function workInLines(jobs: TrialJob[]): Map<number, number> {
	const work = new Map(LINES.map((line) => [line, 0]));
	for (const { name, status } of jobs) {
		const line = Number(LINE.exec(name)?.[1]);
		const before = work.get(line);
		if (before !== undefined && status !== "completed") {
			const share = status === "in_progress" ? 0.5 : 1;
			work.set(line, before + minutesOf(name) * share);
		}
	}
	return work;
}

/** The jobs of a run: the key in try.yml and the start of the job's name. */
export function trialJobs(parts: string, groups: number[]): [string, string][] {
	const jobs: [string, string][] = [];
	if (parts.includes("tests")) {
		jobs.push(
			...groups.map((group): [string, string] => [`tests-${group}`, "Tests"])
		);
	}
	if (parts.includes("build")) {
		jobs.push(["build", "Build"]);
	}
	if (parts.includes("types")) {
		jobs.push(["types-packages", "Type check"], ["types-web", "Type check"]);
	}
	if (parts.includes("plugins")) {
		jobs.push(["plugins", "Game plugins"]);
	}
	if (parts.includes("lint")) {
		jobs.push(["lint", "Lint"]);
	}
	return jobs;
}

/**
 * Longest jobs first, each into the line with the least work. `turn` (the run
 * number) picks the first of equal lines, so that runs sent together, which do
 * not see each other yet, do not all start in the same one.
 */
export function chooseLines(
	jobs: [string, string][],
	work: Map<number, number>,
	turn: number
): Record<string, number> {
	const left = new Map(work);
	const order = LINES.map(
		(_, i) => LINES[(i + turn) % LINES.length] ?? LINES[0]
	) as number[];
	const chosen: Record<string, number> = {};
	for (const [key, name] of jobs) {
		let best = order[0] as number;
		for (const line of order) {
			if ((left.get(line) ?? 0) < (left.get(best) ?? 0)) {
				best = line;
			}
		}
		left.set(best, (left.get(best) ?? 0) + minutesOf(name));
		chosen[key] = best;
	}
	return chosen;
}

async function api<T>(path: string): Promise<T> {
	const { GH_TOKEN, GITHUB_REPOSITORY } = process.env;
	const answer = await fetch(
		`https://api.github.com/repos/${GITHUB_REPOSITORY}/actions/${path}`,
		{
			headers: {
				Accept: "application/vnd.github+json",
				Authorization: `Bearer ${GH_TOKEN}`,
			},
			signal: AbortSignal.timeout(20_000),
		}
	);
	if (!answer.ok) {
		throw new Error(`GitHub answered ${answer.status} to ${path}`);
	}
	return (await answer.json()) as T;
}

/** The jobs of the other trials that have not ended. */
async function openJobs(own: string): Promise<TrialJob[]> {
	const { workflow_runs } = await api<{
		workflow_runs: { id: number; status: string }[];
	}>("workflows/try.yml/runs?per_page=100");
	const open = workflow_runs.filter(
		({ id, status }) => status !== "completed" && String(id) !== own
	);
	const lists = await Promise.all(
		open.map(({ id }) =>
			api<{ jobs: TrialJob[] }>(`runs/${id}/jobs?per_page=100`)
		)
	);
	return lists.flatMap(({ jobs }) => jobs);
}

if (import.meta.main) {
	const {
		GITHUB_OUTPUT,
		GITHUB_RUN_ID,
		GITHUB_RUN_NUMBER,
		PARTS,
		TEST_GROUPS,
	} = process.env;
	let jobs: TrialJob[] = [];
	try {
		jobs = await openJobs(GITHUB_RUN_ID ?? "");
	} catch (error) {
		console.error(`::warning::lines chosen without the other trials: ${error}`);
	}
	const work = workInLines(jobs);
	// Runs sent before 27 December 2026 have no lines in their names: they share the
	// six lines of then. Remove this once they have ended.
	for (const { name, status } of jobs) {
		if (status !== "completed" && !LINE.test(name)) {
			for (const line of LINES.slice(0, 6)) {
				work.set(line, (work.get(line) ?? 0) + minutesOf(name) / 6);
			}
		}
	}
	console.log("minutes of work in each line:", Object.fromEntries(work));
	const lines = JSON.stringify(
		chooseLines(
			trialJobs(PARTS ?? "", JSON.parse(TEST_GROUPS || "[]") as number[]),
			work,
			Number(GITHUB_RUN_NUMBER ?? 0)
		)
	);
	console.log(lines);
	if (GITHUB_OUTPUT) {
		appendFileSync(GITHUB_OUTPUT, `lines=${lines}\n`);
	}
}
