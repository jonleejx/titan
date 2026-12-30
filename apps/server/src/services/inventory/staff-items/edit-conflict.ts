// Two staff members on one item, and Undo of an edit that is no longer the
// last one: a write names the values it expects to replace, and is refused
// when the item holds others by now. Without this the later save undid the
// earlier one and nobody was told (#5795, #5797).
import { normalizeItemDescription } from "@hype/contracts/item-description";
import {
	formatStaffItemValue,
	STAFF_ITEM_FIELD_BY_KEY,
	type StaffItemFieldChange,
	type StaffItemFieldKey,
	type StaffItemValues,
} from "@hype/contracts/staff-item-registry";

import { StaffItemError } from "./rules";

type FieldValue = boolean | number | string;

/** Longest value the message repeats; a longer text is only named. */
const VALUE_SHOWN_MAX = 40;

/** The editor shows a legacy description with real line breaks (#1257). */
const sameValue = (
	field: StaffItemFieldKey,
	stored: FieldValue,
	expected: FieldValue
): boolean =>
	field === "description"
		? normalizeItemDescription(String(stored)) ===
			normalizeItemDescription(String(expected))
		: stored === expected;

/**
 * The changes that would replace a value the writer never saw. `changes`:
 * what the write does to the stored item. A field that `expected` does not
 * name is not checked.
 */
export const unseenChanges = (
	changes: readonly StaffItemFieldChange[],
	expected: Partial<StaffItemValues>
): StaffItemFieldChange[] =>
	changes.filter(({ before, field }) => {
		const value = expected[field];
		return value !== undefined && !sameValue(field, before, value);
	});

const labelOf = (change: StaffItemFieldChange): string =>
	STAFF_ITEM_FIELD_BY_KEY[change.field].label;

/** "Price is now 7.00", or "Description is different now" for a long text. */
function nowText(change: StaffItemFieldChange): string {
	const value = formatStaffItemValue(change.field, change.before);
	return value.length <= VALUE_SHOWN_MAX
		? `${labelOf(change)} is now ${value}`
		: `${labelOf(change)} is different now`;
}

/** Refuse an edit of a field that changed since the editor was opened. */
export function assertSeen(
	changes: readonly StaffItemFieldChange[],
	seen: Partial<StaffItemValues>
): void {
	const unseen = unseenChanges(changes, seen);
	if (unseen.length > 0) {
		throw new StaffItemError(
			409,
			"ITEM_CHANGED",
			`This item changed after you opened it: ${unseen.map(nowText).join(", ")}. Nothing was saved. Check your changes and save again.`,
			{
				stored: Object.fromEntries(
					unseen.map((change) => [change.field, change.before])
				),
			}
		);
	}
}

/** Refuse to undo an edit when one of its fields was changed again later. */
export function assertStillLast(
	changes: readonly StaffItemFieldChange[],
	written: Partial<StaffItemValues>
): void {
	const newer = unseenChanges(changes, written);
	if (newer.length > 0) {
		throw new StaffItemError(
			409,
			"CHANGED_SINCE",
			`This was changed again later: ${newer.map(nowText).join(", ")}. Undo the newer change first, or set the value in the editor.`,
			{ fields: newer.map((change) => change.field) }
		);
	}
}
