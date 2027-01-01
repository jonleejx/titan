// Slow counts of public pages, kept over a release (titantf/titan#2032). The
// memory of the server is empty after each one; services/stats/saved-count.ts
// then answers with the row here while it counts again.
import { type InferSchemaType, Schema } from "mongoose";

import { defineModel } from "../lib/model";

const { Mixed } = Schema.Types;

const savedCountSchema = new Schema(
	{
		/** The key of the count in the server's cache. */
		_id: { required: true, type: String },
		/** The count as the cache holds it. */
		data: { required: true, type: Mixed },
		savedAt: { required: true, type: Date },
	},
	{ collection: "saved_counts", versionKey: false }
);
// A page nobody opened for a month counts again. The owners of an item are in
// here by user id, so no row stays for good.
savedCountSchema.index({ savedAt: 1 }, { expireAfterSeconds: 30 * 86_400 });

export const SavedCountModel = defineModel("SavedCount", savedCountSchema);
export type SavedCount = InferSchemaType<typeof savedCountSchema>;
