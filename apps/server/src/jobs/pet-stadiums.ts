// Pet stadiums (#3613), every five minutes: count the hours the pets stayed,
// send the hungry ones home, and pay each day once it is over. A missed run
// loses nothing: the next one counts the hours it missed.
import {
	payStadiumDays,
	settleDueStadiums,
} from "../services/inventory/pets/stadium-upkeep";
import { defineJob } from "./types";

export const petStadiumsJob = defineJob({
	name: "pet-stadiums",
	async run(ctx) {
		const settled = await settleDueStadiums(ctx.signal);
		const paid = await payStadiumDays(ctx.signal);
		if (settled + paid > 0) {
			ctx.log("counted and paid pet stadiums", { paid, settled });
		}
		return { paid, settled };
	},
	schedule: "*/5 * * * *",
	timeoutMs: 4 * 60_000,
});
