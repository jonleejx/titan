// A photo wall accept whose server stopped half way: the post waits for staff
// again and nothing undecided stays public (job `gallery-video-sweep`).
import { describe, expect, test } from "bun:test";

import {
	accept,
	call,
	db,
	inbox,
	makeUser,
	media,
	registerSubmissionSuite,
	reject,
	submitted,
} from "../services/gallery/testing/kit";

const { galleryVideoKey } = await import("../services/gallery/images");
const { reopenStoppedAccepts } = await import(
	"../services/gallery/submissions-take-back"
);

registerSubmissionSuite();

const MINUTE_MS = 60_000;
const ago = (minutes: number) => new Date(Date.now() - minutes * MINUTE_MS);

const rowOf = async (id: string) => {
	const row = await db.GallerySubmissionModel.findById(id).lean();
	if (!row) {
		throw new Error("no such submission");
	}
	return row;
};

/** A picture on the public wall under `key`, added `minutes` ago. */
async function onTheWall(
	key: string,
	minutes: number,
	source: "archive" | "submission" = "submission"
): Promise<string> {
	const { ObjectId } = db.mongoose.Types;
	const _id = new ObjectId(
		ObjectId.generate(Math.floor(ago(minutes).getTime() / 1000))
	);
	await db.GalleryImageModel.create({
		_id,
		height: 720,
		key,
		name: "stopped.webp",
		set: "weare",
		source,
		takenAt: ago(minutes),
		width: 1280,
	});
	return String(_id);
}

/** The server stopped `minutes` ago, while it accepted this post. */
const stopAccept = (id: string, minutes: number, more: object = {}) =>
	db.GallerySubmissionModel.updateOne(
		{ _id: id },
		{ $set: { claimedAt: ago(minutes), status: "accepting", ...more } }
	);

const shown = async (key: string): Promise<boolean> => {
	const res = await call("GET", "/api/gallery/weare?limit=60");
	const { images } = (await res.json()) as { images: { id: string }[] };
	return images.some((image) => image.id === key);
};

describe("an accept whose server stopped", () => {
	test("goes back to the queue, its picture off the wall; staff may turn it down", async () => {
		const [owner, mod] = await Promise.all([makeUser(), makeUser("mod")]);
		const { id } = await submitted(owner);
		const { galleryKey } = await rowOf(id);
		await stopAccept(id, 30);
		await onTheWall(galleryKey, 29);
		expect(await shown(galleryKey)).toBe(true);
		// Until then nobody can decide it.
		expect((await reject(mod, id)).status).toBe(409);

		expect(await reopenStoppedAccepts()).toEqual({ failed: 0, reopened: 1 });
		expect(await shown(galleryKey)).toBe(false);
		expect((await rowOf(id)).status).toBe("pending");
		expect(await reopenStoppedAccepts()).toEqual({ failed: 0, reopened: 0 });
		expect((await reject(mod, id)).status).toBe(200);
		expect(await inbox(owner)).toHaveLength(1);
	});

	test("can be accepted again: one picture, one notification", async () => {
		const [owner, mod] = await Promise.all([makeUser(), makeUser("mod")]);
		const { id } = await submitted(owner);
		const { galleryKey } = await rowOf(id);
		await stopAccept(id, 30);
		await onTheWall(galleryKey, 29);
		await reopenStoppedAccepts();
		expect((await accept(mod, id)).status).toBe(200);
		expect(await shown(galleryKey)).toBe(true);
		expect(await db.GalleryImageModel.countDocuments({ key: galleryKey })).toBe(
			1
		);
		expect(await inbox(owner)).toHaveLength(1);
	});

	test("one that still runs is left alone", async () => {
		const { id } = await submitted(await makeUser());
		const { galleryKey } = await rowOf(id);
		await stopAccept(id, 2);
		await onTheWall(galleryKey, 1);
		expect(await reopenStoppedAccepts()).toEqual({ failed: 0, reopened: 0 });
		expect((await rowOf(id)).status).toBe("accepting");
		expect(await shown(galleryKey)).toBe(true);
		await stopAccept(id, 30);
		await reopenStoppedAccepts();
	});

	test("a picture that was there before, or that another accept used, stays", async () => {
		const [older, first, second] = await Promise.all([
			submitted(await makeUser()),
			submitted(await makeUser()),
			submitted(await makeUser()),
		]);
		const olderKey = (await rowOf(older.id)).galleryKey;
		await onTheWall(olderKey, 60);
		await stopAccept(older.id, 30);

		// Two players sent the same picture; the other one was accepted.
		const { galleryKey } = await rowOf(first.id);
		await stopAccept(first.id, 30);
		const galleryImageId = await onTheWall(galleryKey, 29);
		await db.GallerySubmissionModel.updateOne(
			{ _id: second.id },
			{ $set: { galleryImageId, galleryKey, status: "accepted" } }
		);

		expect(await reopenStoppedAccepts()).toEqual({ failed: 0, reopened: 2 });
		expect(await shown(olderKey)).toBe(true);
		expect(await shown(galleryKey)).toBe(true);
	});

	test("the public copy of a video goes too", async () => {
		const { id } = await submitted(await makeUser());
		const { galleryKey } = await rowOf(id);
		await stopAccept(id, 30, { video: { bytes: 2000, seconds: 8 } });
		await onTheWall(galleryKey, 29);
		media.set(galleryVideoKey(galleryKey), new Uint8Array([1]));
		expect(await reopenStoppedAccepts()).toEqual({ failed: 0, reopened: 1 });
		expect(media.has(galleryVideoKey(galleryKey))).toBe(false);
	});
});
