// The clean-up of the recordings (job `server-demo-sweep`): file first, row
// last, so a run that stops half way is made up for by the next one. It also
// runs while the flag is off: what players were told holds then too.
import { DEMO_KEEP_DAYS } from "@hype/contracts/server-demos";
import { ServerDemoModel } from "@hype/db";
import { log } from "evlog";

import { errorMessage } from "../../../lib/errors";
import { DAY_MS } from "../../core/zone-days";
import { demoKey, demoStore } from "./demos";

export async function sweepDemos(
	now = new Date(),
	signal?: AbortSignal
): Promise<{ dropped: number; failed: number }> {
	const counts = { dropped: 0, failed: 0 };
	const store = demoStore();
	if (!store) {
		return counts;
	}
	const before = new Date(now.getTime() - DEMO_KEEP_DAYS * DAY_MS);
	const old = await ServerDemoModel.find({ createdAt: { $lt: before } })
		.select({ file: 1, serverId: 1 })
		.lean();
	for (const demo of old) {
		if (signal?.aborted) {
			break;
		}
		try {
			// biome-ignore lint/performance/noAwaitInLoops: a clean-up is in no hurry
			await store.remove(demoKey(demo));
			await ServerDemoModel.deleteOne({ _id: demo._id });
			counts.dropped += 1;
		} catch (error) {
			counts.failed += 1;
			log.error({
				action: "servers.drop_demo",
				demoId: String(demo._id),
				error: errorMessage(error),
				message: "An old match recording was not deleted",
			});
		}
	}
	return counts;
}
