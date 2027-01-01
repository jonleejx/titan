// What is ticked or cleared in a list of servers and not saved yet, by server
// id: the servers of a template and of a map pool (titantf/titan#690).
export type ServerTicks = Readonly<Record<string, boolean>>;

/**
 * The ticks after one more click. A server that is back to what is saved drops
 * out: kept, it would undo what other staff save for it meanwhile.
 */
export function withTick(
	ticks: ServerTicks,
	serverId: string,
	on: boolean,
	saved: boolean
): ServerTicks {
	const { [serverId]: _was, ...others } = ticks;
	return on === saved ? others : { ...others, [serverId]: on };
}
