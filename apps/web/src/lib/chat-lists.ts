import type { ChannelList } from "@hype/contracts/chat";

import type { ChatListView } from "@/components/social/messages/groups/group-queries";
import type { InboxPage } from "@/components/social/messages/message-queries";
import { apiGet } from "@/lib/api";

/** The lists of Chat and Messages as the server read them for one viewer. */
export interface ChatLists {
	channels?: ChannelList;
	/** The guild chat, the groups and the open invites. */
	chats?: ChatListView;
	inbox?: InboxPage;
}

/**
 * The lists of the Messages page for its first HTML, so a slow phone shows
 * them before the page's scripts run (#3117). They are private: `apiGet` reads
 * them as the viewer and is never cached. A list that fails is left out, and
 * the page reads it itself.
 *
 * Only for a full load of /messages itself. A link's prefetch and a move
 * inside the site are a `fetch` (`sec-fetch-dest: empty`): the scripts run
 * already then, and read the lists on arrival.
 */
export async function readChatLists(
	request: Pick<Headers, "get">,
	read: typeof apiGet = apiGet
): Promise<ChatLists | undefined> {
	// Set by proxy.ts: the path and query of the page asked for.
	const path = request.get("x-request-path")?.split("?", 1)[0];
	if (path !== "/messages" || request.get("sec-fetch-dest") === "empty") {
		return;
	}
	const [channels, chats, inbox] = await Promise.all([
		read<ChannelList>("/api/chat/channels").catch(() => undefined),
		read<ChatListView>("/api/social/group-chats").catch(() => undefined),
		read<InboxPage>("/api/social/messages").catch(() => undefined),
	]);
	return { channels, chats, inbox };
}
