// Special pet eggs that were started (#5430): one row per egg, from the start
// until it hatched or its owner took it back. The egg itself is held in the
// bank by this row, so nobody can trade, sell, gift or hatch it meanwhile.
import { SPECIAL_EGG_KEYS } from "@hype/contracts/pets/special-eggs";
import { type InferSchemaType, Schema } from "mongoose";

import { defineModel } from "../lib/model";

const { ObjectId } = Schema.Types;

const petIncubationSchema = new Schema(
	{
		egg: { enum: [...SPECIAL_EGG_KEYS], required: true, type: String },
		/** When it hatched or was taken back. */
		endedAt: { type: Date },
		itemId: { ref: "StoreItem", required: true, type: ObjectId },
		kind: { enum: ["incubator", "contract"], required: true, type: String },
		/** When the player was told that the egg is ready. */
		noticeAt: { default: null, type: Date },
		/** When it can hatch; null while its contract is not finished. */
		readyAt: { default: null, type: Date },
		/** The run of its contract, while there is one. */
		runId: { ref: "ContractRun", type: ObjectId },
		startedAt: { required: true, type: Date },
		state: {
			default: "growing",
			enum: ["growing", "hatched", "stopped"],
			required: true,
			type: String,
		},
		steamId: { required: true, type: String },
		userId: { ref: "User", required: true, type: ObjectId },
	},
	{ collection: "pet_incubations" }
);
// One egg of each kind at a time, also when two are started at once.
petIncubationSchema.index(
	{ userId: 1, kind: 1 },
	{ partialFilterExpression: { state: "growing" }, unique: true }
);
petIncubationSchema.index({ state: 1, readyAt: 1 });
petIncubationSchema.index(
	{ runId: 1 },
	{ partialFilterExpression: { runId: { $type: "objectId" } }, unique: true }
);

export const PetIncubationModel = defineModel(
	"PetIncubation",
	petIncubationSchema
);
export type PetIncubation = InferSchemaType<typeof petIncubationSchema>;
