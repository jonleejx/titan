import { Button } from "@hype/ui/components/button";

/** Said when the plugin changed after the servers were picked. */
export function StartAgain({
	busy,
	onStart,
}: {
	busy: boolean;
	onStart: () => void;
}) {
	return (
		<div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg bg-warning/15 p-3 text-sm">
			<p className="min-w-0 flex-1 basis-56" role="alert">
				This plugin has changed since you picked, so your choice cannot be
				saved. Start again to see where it runs now.
			</p>
			<Button busy={busy} onClick={onStart} size="sm" variant="outline">
				Start again
			</Button>
		</div>
	);
}
