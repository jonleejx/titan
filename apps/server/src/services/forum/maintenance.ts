// Forum maintenance: rebuild the denormalised counters (forum-reindex job).
import {
	FORUM_MAX_TAGS,
	ForumCommentLikeModel,
	ForumCommentModel,
	ForumReactionModel,
	ForumTagModel,
	ForumThreadModel,
	ForumViewModel,
	PollModel,
} from "@hype/db";

import type { ObjectId } from "./mongo";
import { Types } from "./mongo";
import { liftNestedReplies } from "./nested-replies";
import { goneComments } from "./reply-count";
import type { ThreadDoc } from "./shared";

/**
 * Rebuild caches from the source collections (after a legacy import, or to fix
 * drift): viewCount, commentCount, reactionCount, lastActivityAt, tagIds,
 * comment likeCount, poll back-references. Imported replies saved under
 * another reply move under their top-level comment first, so that they show.
 * A thread that changes while this runs keeps its own counts until the next
 * run. Idempotent.
 */
export async function reindexForum(
	log: (message: string) => void = () => undefined
): Promise<{ comments: number; threads: number }> {
	const lifted = await liftNestedReplies();
	if (lifted > 0) {
		log(`moved ${lifted} replies under their top-level comment`);
	}
	// Before anything is counted: what a player does from here on is either in
	// the counts below, or the thread is no longer as it was read.
	const threads = await ForumThreadModel.find()
		.select({
			_id: 1,
			commentCount: 1,
			createdAt: 1,
			lastActivityAt: 1,
			pollId: 1,
			reactionCount: 1,
			tagIds: 1,
			viewCount: 1,
		})
		.lean<ThreadCaches[]>();
	const byThread = { $group: { _id: "$threadId", n: { $sum: 1 } } };
	// Replies under a top-level comment that is gone do not show.
	const gone = await goneComments();
	const shown = {
		$match: {
			deleted: 0,
			parentId: { $nin: gone },
		},
	};
	const [views, reactions, comments, activity, tags, likes] = await Promise.all(
		[
			ForumViewModel.aggregate<CountRow>([byThread]),
			ForumReactionModel.aggregate<CountRow>([byThread]),
			ForumCommentModel.aggregate<CountRow>([shown, byThread]),
			ForumCommentModel.aggregate<{ _id: ObjectId; last: Date }>([
				shown,
				{ $group: { _id: "$threadId", last: { $max: "$createdAt" } } },
			]),
			ForumTagModel.aggregate<{ _id: ObjectId; ids: ObjectId[] }>([
				{ $group: { _id: "$threadId", ids: { $addToSet: "$categoryId" } } },
			]),
			ForumCommentLikeModel.aggregate<CountRow>([
				{ $group: { _id: "$commentId", n: { $sum: 1 } } },
			]),
		]
	);
	const countOf = (rows: CountRow[]) =>
		new Map(rows.map((r) => [String(r._id), r.n]));
	const viewMap = countOf(views);
	const reactionMap = countOf(reactions);
	const commentMap = countOf(comments);
	const activityMap = new Map(activity.map((r) => [String(r._id), r.last]));
	const tagMap = new Map(tags.map((r) => [String(r._id), r.ids]));

	const threadOps = threads.map((t) => {
		const id = String(t._id);
		const last = activityMap.get(id);
		return {
			updateOne: {
				filter: {
					_id: t._id,
					commentCount: t.commentCount ?? null,
					lastActivityAt: t.lastActivityAt ?? null,
					reactionCount: t.reactionCount ?? null,
					tagIds: t.tagIds ?? null,
					viewCount: t.viewCount ?? null,
				},
				update: {
					$set: {
						commentCount: commentMap.get(id) ?? 0,
						lastActivityAt: last && last > t.createdAt ? last : t.createdAt,
						reactionCount: reactionMap.get(id) ?? 0,
						tagIds: (tagMap.get(id) ?? []).slice(0, FORUM_MAX_TAGS),
						viewCount: viewMap.get(id) ?? 0,
					},
				},
			},
		};
	});
	const pollOps = threads
		.filter((t) => t.pollId)
		.map((t) => ({
			updateOne: {
				filter: { _id: t.pollId, threadId: { $exists: false } },
				update: { $set: { threadId: t._id } },
			},
		}));
	// The driver splits large bulk writes into batches itself.
	await Promise.all([
		threadOps.length > 0
			? ForumThreadModel.bulkWrite(threadOps, { ordered: false })
			: null,
		pollOps.length > 0
			? PollModel.bulkWrite(pollOps, { ordered: false })
			: null,
	]);
	const liked = new Set(likes.map((l) => String(l._id)));
	await ForumCommentModel.updateMany(
		{
			_id: { $nin: [...liked].map((id) => new Types.ObjectId(id)) },
			likeCount: { $ne: 0 },
		},
		{ $set: { likeCount: 0 } }
	);
	if (likes.length > 0) {
		await ForumCommentModel.bulkWrite(
			likes.map((l) => ({
				updateOne: {
					filter: { _id: l._id },
					update: { $set: { likeCount: l.n } },
				},
			})),
			{ ordered: false }
		);
	}
	log(`reindexed ${threads.length} threads, ${likes.length} liked comments`);
	return { comments: likes.length, threads: threads.length };
}

type ThreadCaches = Pick<
	ThreadDoc,
	| "_id"
	| "commentCount"
	| "createdAt"
	| "lastActivityAt"
	| "pollId"
	| "reactionCount"
	| "tagIds"
	| "viewCount"
>;

interface CountRow {
	_id: ObjectId;
	n: number;
}
