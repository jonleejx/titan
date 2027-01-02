"use client";

import { Button } from "@hype/ui/components/button";
import { PlusIcon } from "lucide-react";

import { SignInLink } from "@/components/site/sign-in-link";
import { useMe } from "@/hooks/use-me";

/** Starts a giveaway; a visitor signs in for it and comes back to the list. */
export function NewGiveawayButton({ onOpen }: { onOpen: () => void }) {
	const me = useMe();
	if (!(me.data || me.isPending)) {
		return (
			<Button
				nativeButton={false}
				render={<SignInLink callbackURL="/arcade/giveaways" />}
				size="sm"
			>
				Sign in to give away items
			</Button>
		);
	}
	return (
		<Button disabled={!me.data} onClick={onOpen} size="sm">
			<PlusIcon />
			New giveaway
		</Button>
	);
}
