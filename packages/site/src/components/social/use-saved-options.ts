"use client";

import type {
	PostOptionsResponse,
	ReplyAudience,
} from "@hype/contracts/social";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { toast } from "@/lib/toast";
import { errorToast } from "./feedback";
import { readOptionsAgain } from "./post-edits";
import type { ReplySettings } from "./post-options-model";
import type { FeedPost } from "./types";

interface Shown {
	/** Null: not on a guild's page. */
	guildOnly: boolean | null;
	settings: ReplySettings;
}

const ANYONE: ReplyAudience = "anyone";

const shownOf = (post: FeedPost): Shown => ({
	guildOnly: post.guild?.only ?? null,
	settings: {
		allowReactions: post.allowReactions ?? false,
		approveReplies: post.approveReplies ?? false,
		replyAudience: post.replyAudience ?? ANYONE,
	},
});

/**
 * The options of a posted post (#788). A change shows at once and is saved at
 * once; the panel stays usable meanwhile, so the keyboard keeps its place.
 * Saves wait for each other: the last choice is the one that stays.
 */
export function useSavedOptions(
	post: FeedPost,
	onSaved?: (options: PostOptionsResponse["options"]) => void
) {
	const queryClient = useQueryClient();
	const now = shownOf(post);
	const [saved, setSaved] = useState(now);
	// Changed in the edit dialog meanwhile (#1574): start from there.
	const sent = JSON.stringify(now);
	const [seen, setSeen] = useState(sent);
	if (seen !== sent) {
		setSeen(sent);
		setSaved(now);
	}
	const save = useMutation({
		mutationFn: ({
			body,
		}: {
			body: Partial<ReplySettings> & { guildOnly?: boolean };
			shown: Shown;
		}) =>
			api.patch<PostOptionsResponse>(
				`/api/social/posts/${post.id}/options`,
				body
			),
		onError: (error) => errorToast(error, "Couldn't save the post options."),
		onSuccess: ({ options }) => {
			const { allowReactions, approveReplies, guildOnly, replyAudience } =
				options;
			setSaved({
				guildOnly,
				settings: { allowReactions, approveReplies, replyAudience },
			});
			onSaved?.(options);
			toast.success("Post options saved", { id: `post-options-${post.id}` });
			readOptionsAgain(queryClient, post.id);
		},
		scope: { id: `post-options-${post.id}` },
	});
	const shown = save.isPending ? save.variables.shown : saved;
	return {
		...shown,
		setGuildOnly: (guildOnly: boolean) =>
			save.mutate({ body: { guildOnly }, shown: { ...shown, guildOnly } }),
		setSettings: ({
			allowReactions,
			approveReplies,
			replyAudience,
		}: ReplySettings) => {
			const settings = { allowReactions, approveReplies, replyAudience };
			save.mutate({ body: settings, shown: { ...shown, settings } });
		},
	};
}
