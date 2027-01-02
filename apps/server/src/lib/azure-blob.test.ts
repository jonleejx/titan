// The links of a private Azure container (titantf/titan#259): what is signed,
// what one link allows, and what an answer of the storage means.
import { describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";

import { azureBlobStore } from "./azure-blob";

const SECRET = Buffer.from([251, 255, 190, 1, 2, 3, 4]);
const ADDRESS = `https://acct:${encodeURIComponent(SECRET.toString("base64"))}@acct.blob.core.windows.net/demos`;
const KEY = "652f00000000000000000001/auto-1.dem.zst";

function storeWith(answer: () => Promise<Response> | Response) {
	const asked: { method?: string; url: URL }[] = [];
	const store = azureBlobStore(ADDRESS, async (url, init) => {
		asked.push({ method: init.method, url: new URL(url) });
		return await answer();
	});
	if (!store) {
		throw new Error("no store");
	}
	return { asked, store };
}

const missing = (code: string) =>
	new Response(null, { headers: { "x-ms-error-code": code }, status: 404 });

describe("the address", () => {
	test("is off without one, or with a part missing", () => {
		for (const address of [
			undefined,
			"",
			"not an address",
			"https://acct.blob.core.windows.net/demos",
			"https://acct:c2VjcmV0@acct.blob.core.windows.net/",
			"http://acct:c2VjcmV0@acct.blob.core.windows.net/demos",
		]) {
			expect(azureBlobStore(address)).toBeNull();
		}
	});
});

describe("links", () => {
	const { store } = storeWith(() => new Response());

	test("an upload link only creates this one file, for its time", () => {
		const before = Date.now();
		const url = new URL(store.uploadUrl(KEY, 60));
		expect(url.origin + url.pathname).toBe(
			`https://acct.blob.core.windows.net/demos/${KEY}`
		);
		expect(url.username + url.password).toBe("");
		expect(url.searchParams.get("sp")).toBe("c");
		expect(url.searchParams.get("sr")).toBe("b");
		expect(url.searchParams.get("spr")).toBe("https");
		const end = Date.parse(url.searchParams.get("se") ?? "");
		expect(end).toBeGreaterThan(before + 59 * 60_000);
		expect(end).toBeLessThanOrEqual(Date.now() + 60 * 60_000);
	});

	test("a download link is signed over the sixteen fields Azure reads", () => {
		const url = new URL(store.downloadUrl(KEY, "auto-1.dem.zst", 5));
		const { searchParams: q } = url;
		const disposition = 'attachment; filename="auto-1.dem.zst"';
		expect(q.get("sp")).toBe("r");
		expect(q.get("rscd")).toBe(disposition);
		const signed = `r\n\n${q.get("se")}\n/blob/acct/demos/${KEY}\n\n\nhttps\n2021-12-02\nb\n\n\n\n${disposition}\n\n\n`;
		expect(signed.split("\n")).toHaveLength(16);
		expect(q.get("sig")).toBe(
			createHmac("sha256", SECRET).update(signed).digest("base64")
		);
	});

	test("refuses a name that leaves the folder", () => {
		expect(() => store.uploadUrl("../other/file.dem", 60)).toThrow();
	});
});

describe("answers", () => {
	test("size reads the header of the file", async () => {
		const { asked, store } = storeWith(
			() => new Response(null, { headers: { "content-length": "1234" } })
		);
		expect(await store.size(KEY)).toBe(1234);
		expect(asked[0]?.method).toBe("HEAD");
		expect(asked[0]?.url.searchParams.get("sp")).toBe("r");
	});

	test("a file that is not there is null, and fine to delete", async () => {
		const { asked, store } = storeWith(() => missing("BlobNotFound"));
		expect(await store.size(KEY)).toBeNull();
		await store.remove(KEY);
		expect(asked[1]?.method).toBe("DELETE");
		expect(asked[1]?.url.searchParams.get("sp")).toBe("d");
	});

	test("any other trouble is an error without the link", async () => {
		const troubles = [
			() => new Response(null, { status: 403 }),
			() => missing("ContainerNotFound"),
			() => Promise.reject(new Error(`no answer from ${ADDRESS}`)),
		];
		for (const trouble of troubles) {
			const { store } = storeWith(trouble);
			// biome-ignore lint/performance/noAwaitInLoops: one case after the other
			const error = await store.size(KEY).catch((e: unknown) => e);
			expect(error).toMatchObject({ code: "FILE_STORE_DOWN", status: 503 });
			expect(String(error)).not.toContain("acct");
			expect(String(error)).not.toContain("sig=");
		}
	});
});
