// Chat text in the message boxes stays when the window goes to the tray
// (lib/page-memory.ts). Loaded with the Chat page, not at the start.
import {
	allDrafts,
	type ChatDraft,
	type OpenLine,
	openLines,
	putDrafts,
	putLines,
	watchDrafts,
} from "@hype/site/components/chat/chat-drafts";

import { keepInMemory, memoryChanged } from "./page-memory";

keepInMemory<[string, ChatDraft][]>(
	"chat-drafts",
	() => {
		const drafts = allDrafts();
		return drafts.length > 0 ? drafts : null;
	},
	putDrafts
);
// After the drafts: a message on its way comes back into an empty box only.
keepInMemory<[string, OpenLine][]>(
	"chat-open-lines",
	() => {
		const lines = openLines();
		return lines.length > 0 ? lines : null;
	},
	putLines
);
// A message that could not be sent comes back into its box.
watchDrafts(memoryChanged);
