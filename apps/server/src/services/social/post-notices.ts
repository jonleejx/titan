// The notifications of posts and comments that are gone (#4427): their link is
// dead and they quote what was taken away, so every removal takes them out of
// the inboxes, and their copy in our Discord channel is taken back (#6871).
// Database only, so the guild services can import it.
import { mongoose, NotificationModel, ReplyModel } from "@hype/db";

import { withdrawPosts } from "../discord-feeds/withdraw";

type Session = mongoose.ClientSession;

/** An award stays, it is what the player got. */
const KEPT = { $ne: "social.award" };

/** Those of one removed post with its comments, or of one comment on it. */
export async function dropNotices(
	{ commentId, postId }: { commentId?: unknown; postId: unknown },
	session: Session
): Promise<void> {
	if (!commentId) {
		await dropNoticesOfPosts([{ _id: postId }], session);
		return;
	}
	const id = String(commentId);
	await NotificationModel.deleteMany(
		{
			$or: [{ "payload.commentId": id }, { "payload.targetId": id }],
			"payload.postId": String(postId),
			type: KEPT,
		},
		{ session }
	);
	await withdrawPosts("activity", [`comment:${id}`], session);
}

/** Those of posts removed together (a disbanded guild). */
export async function dropNoticesOfPosts(
	posts: readonly { _id: unknown }[],
	session: Session
): Promise<void> {
	if (posts.length === 0) {
		return;
	}
	const ids = posts.map((post) => String(post._id));
	await NotificationModel.deleteMany(
		{ "payload.postId": { $in: ids }, type: KEPT },
		{ session }
	);
	const comments = await ReplyModel.find(
		{ postId: { $in: ids.map((id) => new mongoose.Types.ObjectId(id)) } },
		{ _id: 1 }
	)
		.session(session)
		.lean<{ _id: mongoose.Types.ObjectId }[]>();
	await withdrawPosts(
		"activity",
		[
			...ids.map((id) => `post:${id}`),
			...comments.map((comment) => `comment:${String(comment._id)}`),
		],
		session
	);
}
