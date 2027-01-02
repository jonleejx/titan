// Steam group invites for new players (#164): one row per Steam account, made
// by its first join on a game server. The Steam bot fetches the due ones and
// reports each; a row never goes back to "pending" once the bot has it, so
// nobody gets two. The rules are in apps/server/src/services/steam-group-invites.
import { type InferSchemaType, Schema } from "mongoose";

import { defineModel } from "../lib/model";

const { ObjectId } = Schema.Types;

/**
 * pending: waits for its day. claimed: the bot has it and did not report yet.
 * sent, failed: the bot's report. skipped: never given to the bot.
 */
export const STEAM_GROUP_INVITE_STATES = [
	"pending",
	"claimed",
	"sent",
	"failed",
	"skipped",
] as const;

const steamGroupInviteSchema = new Schema(
	{
		/** When the bot fetched it: counts towards the daily limit. */
		claimedAt: { default: null, type: Date },
		/** Not before this; moves on while Steam gives no answer. */
		dueAt: { required: true, type: Date },
		joinedAt: { required: true, type: Date },
		state: {
			default: "pending",
			enum: STEAM_GROUP_INVITE_STATES,
			type: String,
		},
		steamId: { required: true, type: String },
		userId: { ref: "User", required: true, type: ObjectId },
	},
	{ collection: "steam_group_invites", versionKey: false }
);
steamGroupInviteSchema.index({ steamId: 1 }, { unique: true });
steamGroupInviteSchema.index({ state: 1, dueAt: 1 });
steamGroupInviteSchema.index({ claimedAt: 1 });
// An account deletion finds its rows by this.
steamGroupInviteSchema.index({ userId: 1 });

export const SteamGroupInviteModel = defineModel(
	"SteamGroupInvite",
	steamGroupInviteSchema
);
export type SteamGroupInvite = InferSchemaType<typeof steamGroupInviteSchema>;
