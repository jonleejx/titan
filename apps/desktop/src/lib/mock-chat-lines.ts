// Browser mock of a live chat line: `window.sayInGlobal(text)` is kiwi.mock
// typing in Global on a game server, shown at once as the stream would.
import type { ChatStreamEvents } from "@hype/contracts/chat";

type Line = ChatStreamEvents["message"];

const listeners = new Set<(line: Line) => void>();

/** Tells of each line until the returned function is called. */
export function onMockLine(run: (line: Line) => void): () => void {
	listeners.add(run);
	return () => {
		listeners.delete(run);
	};
}

/** `write` keeps the line and returns it as titan.tf sends it. */
export function mockLines(write: (text: string) => Line) {
	if (typeof window === "undefined") {
		return;
	}
	Object.assign(window, {
		sayInGlobal: (text: string) => {
			const line = write(text);
			for (const run of listeners) {
				run(line);
			}
		},
	});
}
