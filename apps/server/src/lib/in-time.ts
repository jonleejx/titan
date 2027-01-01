/**
 * What `read` answers within `ms`, else undefined. For parts an answer can go
 * without, so a slow read never holds the rest back.
 */
export async function inTime<T>(
	read: Promise<T>,
	ms: number
): Promise<T | undefined> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<undefined>((resolve) => {
		timer = setTimeout(resolve, ms, undefined);
	});
	try {
		return await Promise.race([read, late]);
	} finally {
		clearTimeout(timer);
	}
}
