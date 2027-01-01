import { staffRoleQuery } from "@hype/auth";
import { type mongoose, UserModel } from "@hype/db";

type Id = string | mongoose.Types.ObjectId;

/** The ids among `ids` of who is on the staff now. */
export async function stillStaff(
	ids: readonly (Id | null | undefined)[],
	session?: mongoose.ClientSession
): Promise<Set<string>> {
	const asked = [...new Set(ids.flatMap((id) => (id ? [String(id)] : [])))];
	if (asked.length === 0) {
		return new Set();
	}
	const rows = await UserModel.find(
		{ _id: { $in: asked }, role: staffRoleQuery() },
		{ _id: 1 }
	)
		.session(session ?? null)
		.lean();
	return new Set(rows.map((r) => String(r._id)));
}
