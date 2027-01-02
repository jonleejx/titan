// Sponsored servers bought at Alchemy's checkout (titantf/titan#672). One row
// per purchase, from before the checkout opens until the server is over; rows
// are never deleted. Alchemy's `externalRef` of the server is the row's `_id`.
//
// Alchemy is the truth about the payment: services/servers/sponsored/shop
// reads the server there and writes the result here. The player's e-mail
// address goes to the checkout only and is not kept.
import {
	PURCHASE_END_REASONS,
	PURCHASE_PAYMENTS,
	PURCHASE_SETUP_STATES,
	type PurchaseEndReason,
	type PurchasePayment,
	type PurchaseSetupState,
	SHOP_SERVER_NAME_MAX,
} from "@hype/contracts/sponsored-server-shop";
import { Schema, type Types } from "mongoose";

import { defineModel } from "../lib/model";

const { ObjectId } = Schema.Types;

const serverPurchaseSchema = new Schema(
	{
		/** Alchemy's id of the server; null until its checkout opened. */
		alchemyId: { default: null, type: String },
		cancelAtPeriodEnd: { default: false, type: Boolean },
		/** Last time the job or a webhook looked at it. */
		checkedAt: { default: null, type: Date },
		checkoutUrl: { default: null, maxlength: 2000, type: String },
		endedAt: { default: null, type: Date },
		endReason: {
			default: null,
			enum: [...PURCHASE_END_REASONS, null],
			type: String,
		},
		/** The registry server, once it has an address. */
		gameServerId: { default: null, ref: "GameServer", type: ObjectId },
		/** What the player agreed to pay each month, in USD cents. */
		monthlyCents: { min: 1, required: true, type: Number },
		name: { maxlength: SHOP_SERVER_NAME_MAX, required: true, type: String },
		paidUntil: { default: null, type: Date },
		payment: { default: "opening", enum: PURCHASE_PAYMENTS, type: String },
		placeId: { maxlength: 40, required: true, type: String },
		/** "City, Country" when it was bought. */
		placeName: { maxlength: 120, required: true, type: String },
		/** The buyer's `Idempotency-Key`: sent again, it is the same purchase. */
		requestKey: { maxlength: 200, required: true, type: String },
		setup: { default: "waiting", enum: PURCHASE_SETUP_STATES, type: String },
		/** Failed tries of the setup since it was last asked for. */
		setupAttempts: { default: 0, type: Number },
		setupMessage: { default: "", maxlength: 400, type: String },
		/** When the setup was asked for; a run that sees another value stops. */
		setupRequestedAt: { default: null, type: Date },
		sizeId: { maxlength: 40, required: true, type: String },
		sizeName: { maxlength: 60, required: true, type: String },
		/** The buyer's SteamID64, denormalized. */
		steamId: { default: "", type: String },
		templateId: { ref: "ServerTemplate", required: true, type: ObjectId },
		userId: { ref: "User", required: true, type: ObjectId },
	},
	{ collection: "server_purchases", timestamps: true }
);
serverPurchaseSchema.index({ requestKey: 1, userId: 1 }, { unique: true });
serverPurchaseSchema.index({ createdAt: -1, userId: 1 });
serverPurchaseSchema.index({ checkedAt: 1, payment: 1 });
serverPurchaseSchema.index({ payment: 1, setup: 1 });
serverPurchaseSchema.index(
	{ alchemyId: 1 },
	{ partialFilterExpression: { alchemyId: { $type: "string" } }, unique: true }
);

export const ServerPurchaseModel = defineModel(
	"ServerPurchase",
	serverPurchaseSchema
);

/** A stored row, as `lean()` reads it. */
export interface ServerPurchaseRow {
	_id: Types.ObjectId;
	alchemyId: string | null;
	cancelAtPeriodEnd: boolean;
	checkedAt: Date | null;
	checkoutUrl: string | null;
	createdAt: Date;
	endedAt: Date | null;
	endReason: PurchaseEndReason | null;
	gameServerId: Types.ObjectId | null;
	monthlyCents: number;
	name: string;
	paidUntil: Date | null;
	payment: PurchasePayment;
	placeId: string;
	placeName: string;
	requestKey: string;
	setup: PurchaseSetupState;
	setupAttempts: number;
	setupMessage: string;
	setupRequestedAt: Date | null;
	sizeId: string;
	sizeName: string;
	steamId: string;
	templateId: Types.ObjectId;
	updatedAt: Date;
	userId: Types.ObjectId;
}
