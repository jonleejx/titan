// What the phone app says when a Steam sign-in fails, by the code the site or
// the code exchange answered with.
const MESSAGES: Record<string, string> = {
	access_denied: "Sign-in cancelled.",
	account_moved:
		"This account was moved to another Steam account. Sign in with that one.",
	banned_user:
		"This account is banned. Sign in on titan.tf to see the ban and how to appeal it.",
	code_challenge_required:
		"This version of the app can no longer sign in. Update it.",
	connection_lost:
		"The connection was lost before the sign-in finished. Try again.",
	invalid_code: "The sign-in expired before it finished. Try again.",
	missing_code: "Steam sign-in did not finish. Try again.",
	steam_sign_in_failed: "Something went wrong on our side. Try again.",
	steam_state_expired: "The sign-in link expired. Try again.",
	steam_state_mismatch: "Sign-in was started in another browser. Try again.",
	steam_verification_failed: "Steam could not verify the sign-in.",
	too_many_tries:
		"Too many sign-ins from your network. Wait a minute, then try again.",
};

/** The text for a failed sign-in; never the code itself. */
export const signInErrorText = (code: string): string =>
	MESSAGES[code] ?? "Sign-in did not work. Try again.";
