import { sweepDemos } from "../services/servers/demos/sweep";
import { defineJob } from "./types";

/** Recordings of matches older than 30 days go, file and row (#259). */
export const serverDemoSweepJob = defineJob({
	name: "server-demo-sweep",
	partFailed:
		"Some match recordings older than 30 days were not deleted. It tries again within the hour.",
	async run(ctx) {
		const result = await sweepDemos(ctx.startedAt, ctx.signal);
		ctx.log("old match recordings deleted", result);
		return result;
	},
	schedule: "41 * * * *",
});
