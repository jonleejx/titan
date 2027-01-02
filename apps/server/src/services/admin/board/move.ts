// Moving a card on the staff board (#497). POST /api/admin/board/move.
//
// The board keeps no state of its own: a move runs the action the item's own
// page has, with its staff log, its notices to the player and its checks. The
// item is read fresh first, so a card moved by someone else in the meantime is
// refused with a reason, and a move sent twice ends where the first one did.
import {
	BOARD_COLUMN_LABELS,
	type BoardColumn,
	type BoardMoveInput,
	type BoardMoveResponse,
} from "@hype/contracts/staff-board";
import { GithubIssueModel, TICKET_STATUS } from "@hype/db";

import { logEvent } from "../../../lib/request-log";
import { staffOf, updateBugReport } from "../../support/bug-report-write";
import { CASE_STORES, REAL_TICKET } from "../../support/cases";
import {
	GithubError,
	GithubLimitError,
	github,
	type IssueDeps,
	issueFilingEnabled,
	issuesRepoOf,
} from "../../support/github-issue-api";
import type { ObjectIdType } from "../../support/mongo";
import { updateReport } from "../../support/player-report-write";
import { bulkTickets } from "../../support/ticket-bulk";
import { NEW_ANSWER } from "../../support/ticket-unseen";
import { type Actor, closeTicket } from "../../support/tickets";
import { AdminError } from "../errors";
import { logStaffAction } from "../logs";
import { canMoveIssues, forgetBoard } from "./board";
import { type GithubIssueAnswer, issueRowOf, labelNames } from "./github-sync";
import {
	type CaseMoveKind,
	type CaseState,
	caseColumn,
	caseMoves,
	columnChanged,
	issueColumn,
	issueLabelChange,
	issueMoves,
} from "./state";

const notAllowed = (now: BoardColumn, to: BoardColumn) =>
	new AdminError(
		409,
		"MOVE_NOT_ALLOWED",
		`It is in "${BOARD_COLUMN_LABELS[now]}" now and cannot go to "${BOARD_COLUMN_LABELS[to]}" from there.`
	);

const movedOn = (now: BoardColumn) =>
	new AdminError(
		409,
		"MOVED_MEANWHILE",
		`It is in "${BOARD_COLUMN_LABELS[now]}" now. Nothing was changed. Look at it again first.`
	);

const notFound = () =>
	new AdminError(404, "NOT_FOUND", "It is not there any more.");

/* --------------------------------- Support -------------------------------- */

interface CaseNow extends CaseState {
	_id: ObjectIdType;
}

async function readCase(kind: CaseMoveKind, number: number): Promise<CaseNow> {
	const row = await CASE_STORES[kind].records
		.findOne(
			{ number, ...(kind === "ticket" ? REAL_TICKET : {}) },
			{ assigneeId: 1, status: 1 }
		)
		.lean<{
			_id: ObjectIdType;
			assigneeId?: ObjectIdType | null;
			status: number;
		}>();
	if (!row) {
		throw notFound();
	}
	return {
		_id: row._id,
		assigned: Boolean(row.assigneeId),
		status: row.status,
	};
}

/**
 * How many of the player's answers the board's card stood for: staff put away
 * what they read, so a newer one keeps the record where it is. An answer is
 * stored just before its record's `updatedAt`: one the card knew is never
 * newer than that. Undefined on an older page: nothing is checked.
 */
const answersShown = async (
	kind: CaseMoveKind,
	ticketId: ObjectIdType,
	shown: string | undefined
): Promise<number | undefined> =>
	shown
		? await CASE_STORES[kind].messages.countDocuments({
				createdAt: { $lte: new Date(shown) },
				staff: { $ne: true },
				ticketId,
			})
		: undefined;

/**
 * The steps of a ticket's move, each one an action of the ticket list. A step
 * that finds its work done changes nothing, so a cut-off move can be repeated.
 */
async function moveTicket(
	actor: Actor,
	number: number,
	state: CaseNow,
	to: BoardColumn,
	shown: string | undefined
): Promise<void> {
	const numbers = [number];
	if (to === "done") {
		const seen = await answersShown("ticket", state._id, shown);
		await closeTicket(number, actor, { asStaff: true, seen });
		await logStaffAction(
			staffOf(actor),
			`closed ticket #${number} on the staff board`
		);
		return;
	}
	if (to === "waiting") {
		const { skipped } = await bulkTickets(actor, {
			action: "status",
			numbers,
			status: "waiting",
			...(shown ? { shown: { [number]: shown } } : {}),
		});
		if (skipped[0]?.why === NEW_ANSWER) {
			throw new AdminError(409, "NEW_ANSWER", `It ${NEW_ANSWER}.`);
		}
		return;
	}
	if (to === "in-progress" && !state.assigned) {
		// Whoever takes it is on it.
		await bulkTickets(actor, {
			action: "assign",
			assigneeId: actor.userId,
			numbers,
		});
	}
	if (state.status === TICKET_STATUS.closed) {
		await bulkTickets(actor, { action: "reopen", numbers });
	} else if (state.status === TICKET_STATUS.supportReply) {
		await bulkTickets(actor, {
			action: "status",
			numbers,
			status: "needs-reply",
		});
	} else if (to === "new") {
		await bulkTickets(actor, { action: "assign", assigneeId: null, numbers });
	}
}

/** The status a report's column stands for; both open columns are "open". */
const REPORT_STATUS = {
	done: "closed",
	"in-progress": "open",
	new: "open",
	waiting: "waiting",
} as const satisfies Record<BoardColumn, string>;

async function moveCase(
	actor: Actor,
	kind: CaseMoveKind,
	number: number,
	{ from, shown, to }: Pick<BoardMoveInput, "from" | "shown" | "to">
): Promise<void> {
	const state = await readCase(kind, number);
	const now = caseColumn(state);
	if (now === to) {
		return;
	}
	if (columnChanged(now, from)) {
		throw movedOn(now);
	}
	if (!caseMoves(kind, state).includes(to)) {
		throw notAllowed(now, to);
	}
	if (kind === "ticket") {
		await moveTicket(actor, number, state, to, shown);
	} else {
		const seen = await answersShown(kind, state._id, shown);
		const update = kind === "bug" ? updateBugReport : updateReport;
		await update(number, actor, { seen, status: REPORT_STATUS[to] });
	}
	// Someone else may have changed it between the read and the move.
	const after = caseColumn(await readCase(kind, number));
	if (after !== to) {
		throw notAllowed(after, to);
	}
}

/* --------------------------------- GitHub --------------------------------- */

/** GitHub's own words are for the server log, staff get what to do. */
function githubFailure(error: unknown): Error {
	logEvent("warn", { action: "staff_board.github_failed" }, error);
	if (!(error instanceof GithubError)) {
		return new AdminError(
			502,
			"GITHUB_FAILED",
			"GitHub did not answer. Try again in a moment."
		);
	}
	if (error.status === 404 || error.status === 410) {
		return notFound();
	}
	if (error instanceof GithubLimitError) {
		return new AdminError(
			502,
			"GITHUB_FAILED",
			`GitHub takes no more changes from titan.tf until ${error.until.toISOString().slice(11, 16)} UTC. Try again then.`
		);
	}
	return new AdminError(
		502,
		"GITHUB_FAILED",
		`GitHub refused the change (${error.status}). Change the labels on GitHub.`
	);
}

async function removeLabel(deps: IssueDeps, number: number, label: string) {
	try {
		await github(
			deps,
			`/issues/${number}/labels/${encodeURIComponent(label)}`,
			undefined,
			"DELETE"
		);
	} catch (error) {
		// Gone already: what we want.
		if (!(error instanceof GithubError && error.status === 404)) {
			throw error;
		}
	}
}

/** The new label first: cut off half way, the issue still says something. */
async function relabel(
	deps: IssueDeps,
	number: number,
	{ add, remove }: { add: string[]; remove: string[] }
) {
	if (add.length > 0) {
		await github(deps, `/issues/${number}/labels`, { labels: add });
	}
	for (const label of remove) {
		// biome-ignore lint/performance/noAwaitInLoops: one or two labels, in order
		await removeLabel(deps, number, label);
	}
}

/** What GitHub is asked, with its failures as answers staff can read. */
const asking = <T>(work: Promise<T>): Promise<T> =>
	work.catch((error: unknown) => {
		throw githubFailure(error);
	});

export async function moveIssue(
	actor: Actor,
	number: number,
	to: BoardColumn,
	deps: IssueDeps = {}
): Promise<void> {
	if (!canMoveIssues(actor.role)) {
		throw new AdminError(
			403,
			"FORBIDDEN",
			"Only admins change GitHub issues here."
		);
	}
	if (!issueFilingEnabled(deps)) {
		throw new AdminError(
			503,
			"GITHUB_OFF",
			"The server has no GitHub token. Change the labels on GitHub."
		);
	}
	const issue = await asking(
		github<GithubIssueAnswer>(deps, `/issues/${number}`)
	);
	// A moved issue answers with the one in its new repo: not ours to change.
	const here = `/${issuesRepoOf(deps)}/issues/${number}`.toLowerCase();
	if (issue.pull_request || !issue.html_url.toLowerCase().endsWith(here)) {
		throw notFound();
	}
	const labels = labelNames(issue.labels);
	const state = { labels, open: issue.state === "open" };
	const now = issueColumn(state);
	if (now !== to && !issueMoves(state).includes(to)) {
		throw notAllowed(now, to);
	}
	const change =
		now === to ? { add: [], remove: [] } : issueLabelChange(labels, to);
	if (now !== to) {
		await asking(relabel(deps, number, change));
		await logStaffAction(
			staffOf(actor),
			`moved GitHub issue #${number} to "${BOARD_COLUMN_LABELS[to]}"`
		);
	}
	// The copy follows at once; the job reads the issue's new date later.
	await GithubIssueModel.updateOne(
		{ number },
		{
			$set: {
				...issueRowOf(issue),
				labels: [
					...labels.filter((label) => !change.remove.includes(label)),
					...change.add,
				],
			},
		}
	);
}

/** Moves one card and says where it is now. */
export async function moveBoardCard(
	actor: Actor,
	{ from, kind, number, shown, to }: BoardMoveInput,
	deps: IssueDeps = {}
): Promise<BoardMoveResponse> {
	try {
		if (kind === "issue") {
			await moveIssue(actor, number, to, deps);
		} else {
			await moveCase(actor, kind, number, { from, shown, to });
		}
	} finally {
		// Refused too: the viewer's board was out of date.
		forgetBoard();
	}
	return { column: to };
}
