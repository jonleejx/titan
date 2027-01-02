// The Titan profiles of the people on the Contributors page (#6998). A GitHub
// name and a player stand together only where that player's own public profile
// shows the GitHub link already.
import { CONTRIBUTORS } from "@hype/contracts/contributors";
import type { ContributorPlayers } from "@hype/contracts/social";
import { AccountModel, ProfileModel } from "@hype/db";

import { loadUserCards } from "../core/user-cards";
import { cached } from "../stats/cache";
import { toPlayerCard } from "./player-cards";
import { githubLinkOf } from "./profile-links";

const CACHE_MS = 60_000;

/** The cards of the GitHub accounts `githubIds`, uncached. */
export async function readContributorPlayers(
	githubIds: readonly string[]
): Promise<ContributorPlayers> {
	const rows = await AccountModel.find({
		accountId: { $in: githubIds },
		providerId: "github",
	})
		.select({ accountId: 1, showOnProfile: 1, userId: 1, username: 1 })
		.lean();
	const shown = rows.filter((row) => githubLinkOf(row));
	const userIds = shown.map(({ userId }) => userId);
	const [cards, hidden] = await Promise.all([
		loadUserCards(userIds),
		ProfileModel.find({
			"settings.privateProfile": true,
			userId: { $in: userIds },
		})
			.select({ userId: 1 })
			.lean(),
	]);
	const isPrivate = new Set(hidden.map(({ userId }) => String(userId)));
	const players: ContributorPlayers["players"] = {};
	for (const { accountId, userId } of shown) {
		const card = cards.get(String(userId));
		if (card?.hasProfile && !isPrivate.has(String(userId))) {
			players[accountId] = toPlayerCard(card);
		}
	}
	return { players };
}

/** GET /api/social/contributors: at most a minute old. */
export const contributorPlayers = (): Promise<ContributorPlayers> =>
	cached("social:contributor-players", CACHE_MS, () =>
		readContributorPlayers(CONTRIBUTORS.map(({ id }) => String(id)))
	);
