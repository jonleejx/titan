"use client";

import type { ComponentProps } from "react";

import { platform } from "@/lib/platform";
import { steamSignInUrl } from "@/lib/steam-sign-in";

/**
 * A link that signs in with Steam and comes back to `callbackURL`, for the
 * buttons that need an account. Titan Desktop has no page to go to: there the
 * press starts its own sign-in.
 */
export function SignInLink({
	callbackURL,
	children,
	...props
}: Omit<ComponentProps<"a">, "href" | "onClick"> & { callbackURL: string }) {
	const href = steamSignInUrl(callbackURL);
	return (
		<a
			{...props}
			href={href}
			onClick={(event) => {
				if (platform().openTab) {
					event.preventDefault();
					platform().signIn(href);
				}
			}}
		>
			{children}
		</a>
	);
}
