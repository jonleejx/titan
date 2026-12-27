// What a photo wall accept leaves behind when it does not end: its picture
// or video must not stay public without a decision. A failed accept cleans up
// itself (./submissions-decide.ts); one whose server stopped half way is put
// back in the staff queue by the job `gallery-video-sweep`.
import { GalleryImageModel, GallerySubmissionModel, mongoose } from "@hype/db";
import { withTransaction } from "@hype/db/lib/tx";
import { log } from "evlog";

import { galleryVideoKey } from "./images";
import type { SubmissionRow } from "./submissions";
import { placeOf, setOfPlace } from "./submissions-place";
import { videoStore } from "./videos-storage";

/** An accept that says nothing for this long has stopped. */
export const ACCEPT_LEASE_MS = 10 * 60_000;

type Claimed = SubmissionRow & { claimedAt: Date };

/** Removes the public copy of a video, unless the wall shows it or is about to. */
export async function takeBackVideo(galleryKey: string): Promise<void> {
	const [shown, underway] = await Promise.all([
		GalleryImageModel.exists({ key: galleryKey, set: "weare" }),
		GallerySubmissionModel.exists({ galleryKey, status: "accepting" }),
	]);
	if (!(shown || underway)) {
		await videoStore()
			?.removePublic(galleryVideoKey(galleryKey))
			.catch(() => undefined);
	}
}

/**
 * Puts one stopped accept back to pending and takes its picture off the wall,
 * in one step. False when the accept ended after all.
 */
async function reopenOne(
	_id: SubmissionRow["_id"],
	before: Date
): Promise<boolean> {
	const stopped = await withTransaction(async (session) => {
		const row = await GallerySubmissionModel.findOneAndUpdate(
			{ _id, claimedAt: { $lt: before }, status: "accepting" },
			{ $set: { status: "pending" }, $unset: { claimedAt: 1 } },
			{ returnDocument: "before", session }
		).lean<Claimed>();
		if (!row) {
			return null;
		}
		const image = await GalleryImageModel.findOne(
			{
				// Added since the claim: an older one was there before this accept.
				_id: {
					$gte: mongoose.Types.ObjectId.createFromTime(
						Math.floor(row.claimedAt.getTime() / 1000)
					),
				},
				key: row.galleryKey,
				set: setOfPlace(placeOf(row)),
				source: "submission",
			},
			{ _id: 1 },
			{ session }
		).lean();
		// Another player's submission of the same picture may have used it.
		const used =
			image &&
			(await GallerySubmissionModel.exists({
				galleryImageId: image._id,
				status: "accepted",
			}).session(session));
		if (image && !used) {
			await GalleryImageModel.deleteOne({ _id: image._id }, { session });
		}
		return row;
	});
	if (stopped?.video) {
		await takeBackVideo(stopped.galleryKey);
	}
	return stopped !== null;
}

/**
 * The clean-up (job `gallery-video-sweep`): accepts whose server stopped half
 * way wait for staff again, with nothing of them public. One that fails stays
 * for the next run.
 */
export async function reopenStoppedAccepts(
	now = new Date()
): Promise<{ failed: number; reopened: number }> {
	const counts = { failed: 0, reopened: 0 };
	const before = new Date(now.getTime() - ACCEPT_LEASE_MS);
	const rows = await GallerySubmissionModel.find(
		{ claimedAt: { $lt: before }, status: "accepting" },
		{ _id: 1 }
	).lean<Pick<SubmissionRow, "_id">[]>();
	for (const { _id } of rows) {
		try {
			// biome-ignore lint/performance/noAwaitInLoops: a clean-up is in no hurry
			if (await reopenOne(_id, before)) {
				counts.reopened += 1;
			}
		} catch (error) {
			counts.failed += 1;
			log.error({
				action: "gallery.reopen_accept",
				error: error instanceof Error ? error.message : String(error),
				message: "A stopped photo wall accept was not put back",
				submissionId: String(_id),
			});
		}
	}
	return counts;
}
