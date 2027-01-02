"use client";

import type { StaffPosition } from "@hype/contracts/staff-applications";

import { useSessionDraft } from "@/hooks/use-session-draft";

type Answers = Record<string, string>;

/**
 * What the form starts with. The answers lie in one part, `typed`: a saved
 * draft gives back only the parts that the form started with (`readDraft`),
 * and no answer exists before it is typed.
 */
export const NOTHING_TYPED: { typed: Answers } = { typed: {} };

/** What the form shows: what was typed, else what the server already knows. */
export const answersOf = (known: Answers, typed: Answers): Answers => ({
	...known,
	...typed,
});

/**
 * Answers of the apply form, kept in this tab for this account so leaving the page and coming
 * back (Back, Forward, a preview view switch, linking Discord) keeps them.
 * `known` is what the server already knows.
 */
export function useApplicationDraft(
	userId: string,
	position: StaffPosition,
	known: Answers
) {
	const [{ typed }, setKept, clear] = useSessionDraft(
		`titan:apply-draft:${userId}:${position}`,
		NOTHING_TYPED
	);
	const setTyped = (change: (typed: Answers) => Answers) =>
		setKept((now) => ({ typed: change(now.typed) }));
	return [answersOf(known, typed), setTyped, clear] as const;
}
