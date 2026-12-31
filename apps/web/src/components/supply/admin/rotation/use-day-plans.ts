"use client";

import { useState } from "react";

import {
	afterSave,
	type DayPlan,
	type PlanEdits,
	planOf,
	unsavedDays,
} from "./rotation-format";

/**
 * The pins and skips of one day in a plan window. Each day keeps its unsaved
 * picks while another day is shown. `saved` goes to a day that still waits to
 * be saved, and calls `onDone` when there is none.
 */
export function useDayPlans<Item extends { id: string }>(
	plans: readonly DayPlan<Item>[],
	initialDay: string,
	onDone: () => void
) {
	const [day, setDay] = useState(initialDay);
	const [edits, setEdits] = useState<PlanEdits<Item>>({});
	const { pins, skips } = edits[day] ?? planOf(plans, day);
	const unsaved = unsavedDays(edits, plans);
	return {
		change: (patch: Partial<Pick<DayPlan<Item>, "pins" | "skips">>) =>
			setEdits({ ...edits, [day]: { day, pins, skips, ...patch } }),
		day,
		pins,
		saved: () => {
			const next = afterSave(edits, plans, day);
			if (next) {
				setEdits(next.edits);
				setDay(next.day);
			} else {
				onDone();
			}
		},
		setDay,
		skips,
		unsaved,
		waiting: unsaved.filter((d) => d !== day),
	};
}
