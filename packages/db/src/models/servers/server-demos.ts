// Recordings of matches (titantf/titan#259): one row per file a game server
// sent to private storage. The files hold what players did and wrote, so only
// staff reach them, and the job `server-demo-sweep` deletes file and row.
import { type InferSchemaType, Schema } from "mongoose";

import { defineModel } from "../../lib/model";

const { ObjectId } = Schema.Types;

const serverDemoSchema = new Schema(
	{
		/** When the server first named the file; its time to stay counts from here. */
		createdAt: { default: Date.now, type: Date },
		endedAt: { required: true, type: Date },
		file: { required: true, type: String },
		/** In small letters. */
		map: { lowercase: true, required: true, type: String },
		serverId: { ref: "GameServer", required: true, type: ObjectId },
		/** What the server said, then what the storage holds. */
		sizeBytes: { min: 0, required: true, type: Number },
		startedAt: { required: true, type: Date },
		/** Null until the file was seen in the storage. */
		uploadedAt: { default: null, type: Date },
	},
	{ collection: "server_demos", versionKey: false }
);
serverDemoSchema.index({ serverId: 1, file: 1 }, { unique: true });
// The staff list: every server, and one server.
serverDemoSchema.index({ startedAt: -1, _id: -1 });
serverDemoSchema.index({ serverId: 1, startedAt: -1, _id: -1 });
// The clean-up.
serverDemoSchema.index({ createdAt: 1 });

export const ServerDemoModel = defineModel("ServerDemo", serverDemoSchema);
export type ServerDemo = InferSchemaType<typeof serverDemoSchema>;
