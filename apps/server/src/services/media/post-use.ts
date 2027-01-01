// A picture that a post, comment, forum text or held reply shows stays with it
// (#6880): a box left open on another device drops "its" picture when it is
// emptied, also after the draft was posted from here. Taking the text away
// first frees the picture; staff can always remove one.
import {
	CommentModel,
	ForumCommentModel,
	ForumThreadModel,
	type mongoose,
	PendingReplyModel,
	PostModel,
} from "@hype/db";

/** Does a text of `authorId` that still stands show the upload `id` (32 hex digits)? */
export async function shownInPost(
	authorId: mongoose.Types.ObjectId,
	id: string
): Promise<boolean> {
	// The raw collections: posts for a guild or in a guestbook count as well.
	const written = [
		PostModel.collection,
		CommentModel.collection,
		ForumThreadModel.collection,
		ForumCommentModel.collection,
		PendingReplyModel.collection,
	];
	const found = await Promise.all(
		written.map((collection) =>
			collection.findOne(
				{
					authorId,
					deleted: { $nin: [1, 2] },
					message: { $regex: `/uploads/${id}\\.` },
				},
				{ projection: { _id: 1 } }
			)
		)
	);
	return found.some((row) => row !== null);
}
