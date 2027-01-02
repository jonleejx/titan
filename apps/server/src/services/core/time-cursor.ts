// The cursor of a list in time order: `<ms>_<id>` of the last row of the page
// before, the time written in the list's own base. Lists with the shared
// cursors of @hype/db/lib/pagination do not need this.
import { mongoose } from "@hype/db";
import { InvalidCursorError } from "@hype/db/lib/pagination";

export interface TimeCursor {
	at: Date;
	id: mongoose.Types.ObjectId;
}

/** Null without a cursor; one that is not ours is `400 INVALID_CURSOR`. */
export function readTimeCursor(
	cursor: string | undefined,
	base: 10 | 36
): TimeCursor | null {
	if (!cursor) {
		return null;
	}
	const [time = "", id = ""] = cursor.split("_");
	const ms = Number.parseInt(time, base);
	const at = new Date(ms);
	// A number too large for a date is an Invalid Date: Mongoose throws on it.
	if (
		Number.isNaN(at.getTime()) ||
		ms.toString(base) !== time ||
		!mongoose.isObjectIdOrHexString(id)
	) {
		throw new InvalidCursorError();
	}
	return { at, id: new mongoose.Types.ObjectId(id) };
}
