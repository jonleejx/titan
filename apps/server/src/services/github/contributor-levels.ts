// Contributor levels (#676): each linked GitHub account's merged pull
// requests and the issues they opened that were closed as completed, in the
// public repositories of the titantf organisation, all time. The level comes
// from the two counts (@hype/contracts/contributor-levels). A closed pull
// request with the label `landed` counts as merged: its change is on main in
// another commit (#3276).
//
// Part of the 6-hour GitHub sync (jobs/pkg-core.ts, after the Contributor
// badge, which follows the renamed logins of committers) and of the sync right
// after a player links GitHub (./contributors.ts). Every run counts all again,
// so the first run is the backfill of past work and a rerun changes nothing;
// src/scripts/backfill-contributor-levels.ts runs it by hand with a dry run.
//
// Read from GitHub's public search API, one request per hundred results, oldest
// first. A query ends at 1000 results, so a bigger account gets another query
// from the date the last one reached. Paced under the search rate limit (30 a
// minute with GITHUB_SYNC_TOKEN, 10 without). Items count only when GitHub's
// numeric user id matches the linked account, so a login taken over by someone
// else counts nothing. When the stored login finds nothing any more, GitHub is
// asked for the account's login of today by that id. A short fault is asked
// again (./ask.ts); a request that still fails stops the run before anything is
// written.
import {
	CONTRIBUTOR_EXCLUDED_LABELS,
	CONTRIBUTOR_LANDED_LABEL,
	type ContributorCounts,
	contributorLevelFor,
} from "@hype/contracts/contributor-levels";
import { CONTRIBUTOR_GITHUB_ORG } from "@hype/contracts/linked-accounts";
import { AccountModel, mongoose } from "@hype/db";

import { ENV } from "../../env.server";
import { type Answer, askGithub, limitNote, realWait, type Wait } from "./ask";
import { GithubApiError, type GithubFetch, headersFor } from "./contributors";

const API = "https://api.github.com";
/** GitHub's search answers at most 1000 results per query. */
const MAX_PAGES = 10;
/** Queries of 1000 for one account: 20,000 items before the count gives up. */
const MAX_QUERIES = 20;
const NEXT_LINK_RE = /<([^>]+)>;\s*rel="next"/;
const LOGIN_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
/** Gap between search requests: 30 a minute with a token, 10 without. */
export const SEARCH_GAP_MS = { anonymous: 6500, token: 2200 } as const;
export interface LevelSyncOptions {
	fetch?: GithubFetch;
	now?: Date;
	signal?: AbortSignal;
	/** GITHUB_SYNC_TOKEN by default; unset = unauthenticated. */
	token?: string;
	/** Only these players (the sync after a link). */
	userIds?: string[];
	/** Pacing and rate limit waits; tests pass a no-op. */
	wait?: Wait;
	/** false: count only and write nothing (the backfill's dry run). */
	write?: boolean;
}

interface SearchItem {
	createdAt: string;
	/** GitHub's id of the issue or pull request; null when it sent none. */
	id: number | null;
	labels: string[];
	merged: boolean;
	pr: boolean;
	repoUrl: string;
	stateReason: string | null;
	userId: string;
	userType: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null;

function searchItem(value: unknown): SearchItem | null {
	if (!(isRecord(value) && isRecord(value.user))) {
		return null;
	}
	const labels = Array.isArray(value.labels)
		? value.labels
				.map((l) => (isRecord(l) && typeof l.name === "string" ? l.name : ""))
				.filter(Boolean)
				.map((name) => name.toLowerCase())
		: [];
	const pr = isRecord(value.pull_request) ? value.pull_request : null;
	return {
		createdAt: typeof value.created_at === "string" ? value.created_at : "",
		id: typeof value.id === "number" ? value.id : null,
		labels,
		merged: typeof pr?.merged_at === "string",
		pr: pr !== null,
		repoUrl:
			typeof value.repository_url === "string" ? value.repository_url : "",
		stateReason:
			typeof value.state_reason === "string" ? value.state_reason : null,
		userId: typeof value.user.id === "number" ? String(value.user.id) : "",
		userType: typeof value.user.type === "string" ? value.user.type : "",
	};
}

const ORG_REPO_PREFIX = `${API}/repos/${CONTRIBUTOR_GITHUB_ORG}/`.toLowerCase();

/** What one account's closed items add up to. */
export function countItems(
	items: readonly SearchItem[],
	githubId: string
): ContributorCounts {
	const counts: ContributorCounts = { completedIssues: 0, mergedPrs: 0 };
	for (const item of items) {
		if (
			item.userId !== githubId ||
			item.userType === "Bot" ||
			!item.repoUrl.toLowerCase().startsWith(ORG_REPO_PREFIX) ||
			item.labels.some((l) => CONTRIBUTOR_EXCLUDED_LABELS.includes(l))
		) {
			continue;
		}
		if (item.pr) {
			const landed =
				item.merged || item.labels.includes(CONTRIBUTOR_LANDED_LABEL);
			counts.mergedPrs += landed ? 1 : 0;
		} else if (item.stateReason === null || item.stateReason === "completed") {
			// null: closed before GitHub recorded a reason, which was "completed".
			counts.completedIssues += 1;
		}
	}
	return counts;
}

/**
 * The first search page of a login's closed issues and pull requests, oldest
 * first; `from` (GitHub's `created_at`) leaves out what was opened before it.
 */
export function searchUrl(login: string, from?: string): string {
	const since = from ? ` created:>=${from}` : "";
	const q = `org:${CONTRIBUTOR_GITHUB_ORG} is:public is:closed author:${login}${since}`;
	return `${API}/search/issues?${new URLSearchParams({ order: "asc", per_page: "100", q, sort: "created" })}`;
}

/** A search that ran out of time may have left items out. */
async function ranOutOfTime(res: Answer): Promise<boolean> {
	const body: unknown = await res.json();
	return isRecord(body) && body.incomplete_results === true;
}

/** Requests spaced under the search rate limit, waiting out a spent one. */
function searcher(options: LevelSyncOptions) {
	const token = options.token ?? ENV.GITHUB_SYNC_TOKEN;
	const gap = token ? SEARCH_GAP_MS.token : SEARCH_GAP_MS.anonymous;
	const wait = options.wait ?? realWait;
	const fetcher = options.fetch ?? fetch;
	let last = 0;
	const send = async (url: string) => {
		await wait(Math.max(0, last + gap - Date.now()), options.signal);
		last = Date.now();
		return fetcher(url, { headers: headersFor(token), signal: options.signal });
	};
	return (url: string): Promise<Response> =>
		askGithub(() => send(url), {
			signal: options.signal,
			unfinished: ranOutOfTime,
			wait,
		});
}

type Search = ReturnType<typeof searcher>;

interface QueryResult {
	items: SearchItem[];
	/** GitHub matched more than the 1000 it hands out. */
	more: boolean;
}

/** One query's results, at most 1000, or null when the login is unknown. */
async function runQuery(
	search: Search,
	first: string,
	signal?: AbortSignal
): Promise<QueryResult | null> {
	const items: SearchItem[] = [];
	let handedOut = 0;
	let total = 0;
	let url: string | null = first;
	for (let page = 0; url && page < MAX_PAGES; page += 1) {
		signal?.throwIfAborted();
		// biome-ignore lint/performance/noAwaitInLoops: each page names the next, paced
		const res: Response = await search(url);
		if (res.status === 422 && page === 0) {
			return null;
		}
		if (!res.ok) {
			throw new GithubApiError(res.status, url, limitNote(res));
		}
		const body: unknown = await res.json();
		if (!(isRecord(body) && Array.isArray(body.items))) {
			throw new GithubApiError(res.status, url, "expected search results");
		}
		// Still not complete after the tries of ./ask.ts: the next run counts.
		if (body.incomplete_results === true) {
			throw new GithubApiError(res.status, url, "incomplete results");
		}
		handedOut += body.items.length;
		total = typeof body.total_count === "number" ? body.total_count : handedOut;
		items.push(...body.items.flatMap((raw) => searchItem(raw) ?? []));
		const next = res.headers.get("link")?.match(NEXT_LINK_RE)?.[1];
		// The token goes to the next page too: only ever to GitHub's API host.
		url = next?.startsWith(`${API}/`) ? next : null;
	}
	return { items, more: total > handedOut };
}

/**
 * One login's counts, or null when GitHub cannot search that login (422:
 * renamed or deleted).
 */
async function countAccount(
	search: Search,
	login: string,
	githubId: string,
	signal?: AbortSignal
): Promise<ContributorCounts | null> {
	const items: SearchItem[] = [];
	const seen = new Set<number>();
	let from: string | undefined;
	for (let query = 0; query < MAX_QUERIES; query += 1) {
		const url = searchUrl(login, from);
		// biome-ignore lint/performance/noAwaitInLoops: each query starts where the last one ended
		const found = await runQuery(search, url, signal);
		if (!found) {
			return null;
		}
		for (const item of found.items) {
			// Queries overlap in the second they meet.
			if (item.id === null || !seen.has(item.id)) {
				items.push(item);
			}
			if (item.id !== null) {
				seen.add(item.id);
			}
		}
		if (!found.more) {
			return countItems(items, githubId);
		}
		const last = found.items.at(-1)?.createdAt;
		if (!last || last === from) {
			throw new GithubApiError(200, url, "results without a next date");
		}
		from = last;
	}
	throw new GithubApiError(200, searchUrl(login, from), "too many results");
}

/** The login a GitHub account goes by today, or null when it is gone. */
async function loginNow(
	search: Search,
	githubId: string
): Promise<string | null> {
	const url = `${API}/user/${githubId}`;
	const res = await search(url);
	if (res.status === 404) {
		return null;
	}
	if (!res.ok) {
		throw new GithubApiError(res.status, url, limitNote(res));
	}
	const body: unknown = await res.json();
	const login = isRecord(body) ? body.login : null;
	return typeof login === "string" && LOGIN_RE.test(login) ? login : null;
}

interface CountedRow {
	accountId: string;
	githubCompletedIssues?: number | null;
	githubMergedPrs?: number | null;
	username?: string | null;
}

/**
 * An account's counts and the login they were found under. The account was
 * renamed when its stored login is unknown to GitHub, or finds none of the work
 * it had (someone else took the login): then the new one is counted. `counts`
 * is null, and the stored ones are kept, while no login can be searched.
 */
async function countRow(
	search: Search,
	row: CountedRow,
	signal?: AbortSignal
): Promise<{ counts: ContributorCounts | null; login: string }> {
	const login = row.username ?? "";
	const counts = LOGIN_RE.test(login)
		? await countAccount(search, login, row.accountId, signal)
		: null;
	const had = (row.githubCompletedIssues ?? 0) + (row.githubMergedPrs ?? 0);
	if (counts && (had === 0 || counts.completedIssues + counts.mergedPrs > 0)) {
		return { counts, login };
	}
	const renamed = await loginNow(search, row.accountId);
	if (!renamed || renamed === login) {
		return { counts, login };
	}
	return {
		counts: await countAccount(search, renamed, row.accountId, signal),
		login: renamed,
	};
}

export interface LevelSyncResult {
	/** Accounts whose counts changed in this run. */
	changed: number;
	/** Linked GitHub accounts checked. */
	checked: number;
	/** Accounts at each level now ("0" = none yet). */
	levels: Record<string, number>;
	/** Accounts left as they were: no searchable login. */
	skipped: number;
	/** Rows written (0 on a dry run). */
	written: number;
}

/**
 * Count every linked GitHub account's work again (or only `userIds`) and
 * store the counts that changed. Idempotent: a rerun writes nothing new.
 */
export async function syncContributorLevels(
	options: LevelSyncOptions = {}
): Promise<LevelSyncResult> {
	const now = options.now ?? new Date();
	const filter: Record<string, unknown> = { providerId: "github" };
	if (options.userIds) {
		filter.userId = {
			$in: options.userIds
				.filter((id) => mongoose.isValidObjectId(id))
				.map((id) => new mongoose.Types.ObjectId(id)),
		};
	}
	const accounts = await AccountModel.find(filter)
		.select({
			accountId: 1,
			githubCompletedIssues: 1,
			githubMergedPrs: 1,
			username: 1,
		})
		.lean();
	const result: LevelSyncResult = {
		changed: 0,
		checked: accounts.length,
		levels: {},
		skipped: 0,
		written: 0,
	};
	const search = searcher(options);
	const writes: Parameters<typeof AccountModel.bulkWrite>[0] = [];
	for (const account of accounts) {
		// biome-ignore lint/performance/noAwaitInLoops: one account at a time, under the search rate limit
		const { counts, login } = await countRow(search, account, options.signal);
		const kept = counts ?? {
			completedIssues: account.githubCompletedIssues ?? 0,
			mergedPrs: account.githubMergedPrs ?? 0,
		};
		const level = String(contributorLevelFor(kept)?.level ?? 0);
		result.levels[level] = (result.levels[level] ?? 0) + 1;
		if (!counts) {
			result.skipped += 1;
			continue;
		}
		const same =
			account.githubMergedPrs === counts.mergedPrs &&
			account.githubCompletedIssues === counts.completedIssues;
		result.changed += same ? 0 : 1;
		writes.push({
			updateOne: {
				filter: { _id: account._id },
				update: {
					$set: {
						githubCompletedIssues: counts.completedIssues,
						githubCountedAt: now,
						githubMergedPrs: counts.mergedPrs,
						...(login === account.username ? {} : { username: login }),
					},
				},
			},
		});
	}
	options.signal?.throwIfAborted();
	if (options.write !== false && writes.length > 0) {
		await AccountModel.bulkWrite(writes, { ordered: false });
		result.written = writes.length;
	}
	return result;
}
