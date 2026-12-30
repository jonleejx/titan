import {
	DEFAULT_REPLY_SETTINGS,
	type ReplySettings,
} from "@/components/social/post-options-model";

export type Audience = "everyone" | "guild";

export interface GuildPostDraft {
	audience: Audience;
	content: string;
	settings: ReplySettings;
}

/** An empty box. */
export const NO_GUILD_POST: GuildPostDraft = {
	audience: "guild",
	content: "",
	settings: DEFAULT_REPLY_SETTINGS,
};

/** What the tab keeps of a post being written: its choices go with its text. */
export const keptGuildPost = (draft: GuildPostDraft): GuildPostDraft =>
	draft.content ? draft : NO_GUILD_POST;
