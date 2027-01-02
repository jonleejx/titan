// Special pet eggs under /api/pets/incubator (#5430). ./index.ts mounts this
// before ./pets, whose /:id would take the path, and asks for the stored 18+
// answer before an egg is started or hatched, as for hatching. Taking one back
// is open, so nobody's egg gets stuck.
import { hatchPetResponseSchema } from "@hype/contracts/pets/api-schemas";
import {
	petIncubatorResponseSchema,
	startEggRequestSchema,
	startEggResponseSchema,
	takeEggBackResponseSchema,
} from "@hype/contracts/pets/incubator-schemas";
import { Hono } from "hono";

import { type AppEnv, rateLimit, requireUser, validate } from "../lib/http";
import { idempotent } from "../lib/idempotency";
import { describe } from "../lib/route-meta";
import {
	hatchStartedEgg,
	startEgg,
	takeEggBack,
} from "../services/inventory/pets/incubator";
import { myIncubator } from "../services/inventory/pets/incubator-views";
import { idParam, itemActionLimit, me } from "./inventory/shared";

const ITEM_NOT_FOUND = { code: "ITEM_NOT_FOUND", status: 404 };
const EGG_HATCHED = { code: "EGG_HATCHED", status: 409 };
const EGG_TAKEN_BACK = { code: "EGG_TAKEN_BACK", status: 409 };

const readLimit = rateLimit({
	key: "pets.incubator-read",
	max: 240,
	windowMs: 60_000,
});

export const petsIncubatorRoutes = new Hono<AppEnv>()
	.get(
		"/incubator",
		describe({
			description:
				"The eggs you started: one incubator egg, one contract egg with its progress, and the egg two of your pets have. `waiting` has the special eggs you did not start yet.",
			response: petIncubatorResponseSchema,
			summary: "Your incubator",
			tags: ["inventory"],
		}),
		requireUser,
		readLimit,
		async (c) => c.json(await myIncubator(me(c).userId))
	)
	.post(
		"/incubator",
		describe({
			description:
				"Starts one of your special eggs: an incubator egg can hatch after its hours, a contract egg when its contract is finished on our servers. You can have one of each at a time, and the egg is out of your inventory until it hatches or you take it back. Send an Idempotency-Key: a retry with the same key starts it once.",
			errors: [
				ITEM_NOT_FOUND,
				{ code: "NOT_A_SPECIAL_EGG", status: 400 },
				{ code: "ITEM_WRAPPED", status: 409 },
				{
					code: "INCUBATOR_BUSY",
					description: "You have started an egg of this kind already",
					status: 409,
				},
			],
			response: startEggResponseSchema,
			summary: "Start a special egg",
			tags: ["inventory"],
		}),
		requireUser,
		itemActionLimit,
		idempotent(),
		validate("json", startEggRequestSchema),
		async (c) => c.json(await startEgg(me(c), c.req.valid("json").eggId))
	)
	.post(
		"/incubator/:id/hatch",
		describe({
			description:
				"Hatches a started egg that is ready and gives you the pet that comes out. The odds are at GET /api/pets/odds.",
			errors: [
				ITEM_NOT_FOUND,
				{ code: "EGG_NOT_READY", status: 409 },
				EGG_HATCHED,
				EGG_TAKEN_BACK,
			],
			response: hatchPetResponseSchema,
			summary: "Hatch a started egg",
			tags: ["inventory"],
		}),
		requireUser,
		itemActionLimit,
		idempotent(),
		validate("param", idParam),
		async (c) => c.json(await hatchStartedEgg(me(c), c.req.valid("param").id))
	)
	.post(
		"/incubator/:id/take-back",
		describe({
			description:
				"Puts a started egg back in your inventory. Its time or its contract progress is lost.",
			errors: [ITEM_NOT_FOUND, EGG_HATCHED, EGG_TAKEN_BACK],
			response: takeEggBackResponseSchema,
			summary: "Take a started egg back",
			tags: ["inventory"],
		}),
		requireUser,
		itemActionLimit,
		idempotent(),
		validate("param", idParam),
		async (c) => c.json(await takeEggBack(me(c), c.req.valid("param").id))
	);
