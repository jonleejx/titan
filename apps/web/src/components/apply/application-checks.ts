import {
	APPLICATION_REQUIREMENTS,
	questionsOf,
} from "@hype/contracts/staff-application-questions";
import {
	isCandidatePosition,
	type StaffPosition,
} from "@hype/contracts/staff-applications";

const MISSING = "This field is required.";
const UNTICKED = "Tick this to apply.";

/**
 * What the browser's own checks miss on the application form, by control id:
 * a requirement that is not ticked, and an answer of only spaces (the server
 * trims it and turns it down).
 */
export function applicationProblems(
	position: StaffPosition,
	values: Readonly<Record<string, string>>
): Record<string, string> {
	const problems: Record<string, string> = {};
	for (const [key] of APPLICATION_REQUIREMENTS[position]) {
		if (values[`req:${key}`] !== "yes") {
			problems[`req-${key}`] = UNTICKED;
		}
	}
	const listed = isCandidatePosition(position) && values.listed !== "no";
	if (listed && !values.pitch?.trim()) {
		problems["app-pitch"] = MISSING;
	}
	for (const { key, optional } of questionsOf(position)) {
		if (!(optional || values[key]?.trim())) {
			problems[`app-${key}`] = MISSING;
		}
	}
	return problems;
}
