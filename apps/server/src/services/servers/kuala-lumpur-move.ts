// One-time data steps (#1190): the MvM and the Idle server, and later the x1000
// server, moved from Hong Kong to Kuala Lumpur, and their registry rows still
// said Hong Kong. They get Malaysia's code and flag, and a stored display name
// says MY. The region stays SEA, so they list under Southeast Asia
// (serverRegion in ./format.ts). A row staff already changed is left alone, and
// a marker per step in `data_migrations` makes a re-run a no-op, so a later
// staff edit stays too. The `server-kuala-lumpur-move` job runs it at each
// deploy (jobs/pkg-servers.ts).
import { GameServerModel, mongoose } from "@hype/db";
import { isDuplicateKeyError } from "@hype/db/lib/errors";
import { withTransaction } from "@hype/db/lib/tx";

interface MoveStep {
	/** The registry addresses of the servers that moved. */
	addresses: readonly string[];
	/** Its marker in `data_migrations`. */
	id: string;
}

const STEPS: readonly MoveStep[] = [
	{
		addresses: ["mvm.titan.tf:27015", "idle.titan.tf:27015"],
		id: "server-kuala-lumpur-move",
	},
	{
		addresses: ["x1000.titan.tf:27015"],
		id: "server-kuala-lumpur-move-x1000",
	},
];
const OLD_NAME = /^titan\.tf HK\b/;

interface Marker {
	_id: string;
	at: Date;
	/** The servers whose row was changed (for an undo). */
	servers: string[];
}

const markers = () => mongoose.connection.collection<Marker>("data_migrations");

async function runOnce(
	step: MoveStep,
	now: Date,
	session: mongoose.ClientSession
): Promise<string[] | null> {
	const ran = await markers().findOne({ _id: step.id }, { session });
	if (ran) {
		return null;
	}
	const rows = await GameServerModel.find(
		{ address: { $in: [...step.addresses] }, countryId: "HK" },
		{ _id: 1, alias: 1 },
		{ session }
	).lean();
	if (rows.length > 0) {
		await GameServerModel.bulkWrite(
			rows.map((row) => ({
				updateOne: {
					filter: { _id: row._id, countryId: "HK" },
					update: {
						$set: {
							alias: (row.alias ?? "").replace(OLD_NAME, "titan.tf MY"),
							countryId: "MY",
							flagId: "my",
						},
					},
				},
			})),
			{ session }
		);
	}
	const servers = rows.map((row) => String(row._id));
	await markers().insertOne({ _id: step.id, at: now, servers }, { session });
	return servers;
}

/** The steps whose marker this process saw, so the job stops asking. */
const done = new Set<string>();

/**
 * Run each step once: the servers changed now, or null when every step ran
 * before (here or on another replica).
 */
export async function moveToKualaLumpurOnce(
	now = new Date()
): Promise<string[] | null> {
	let changed: string[] | null = null;
	for (const step of STEPS) {
		if (done.has(step.id)) {
			continue;
		}
		try {
			// biome-ignore lint/performance/noAwaitInLoops: one step after the other
			const servers = await withTransaction((session) =>
				runOnce(step, now, session)
			);
			if (servers) {
				changed = [...(changed ?? []), ...servers];
			}
		} catch (error) {
			// A duplicate key: another replica wrote the marker first.
			if (!isDuplicateKeyError(error)) {
				throw error;
			}
		}
		done.add(step.id);
	}
	return changed;
}

/** Tests: forget that this process saw the marker. */
export function resetKualaLumpurMoveMemo() {
	done.clear();
}
