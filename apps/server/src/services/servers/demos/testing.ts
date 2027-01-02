// A container in memory for the suites of the recordings (test-only).
import type { BlobStore } from "../../../lib/azure-blob";

export function memoryBlobs() {
	/** Name and size of every file. */
	const files = new Map<string, number>();
	const store: BlobStore = {
		downloadUrl: (key, name, minutes) =>
			`https://blobs.test/${key}?name=${name}&minutes=${minutes}`,
		remove: (key) => {
			files.delete(key);
			return Promise.resolve();
		},
		size: (key) => Promise.resolve(files.get(key) ?? null),
		uploadUrl: (key) => `https://blobs.test/${key}?put`,
	};
	return { files, store };
}
