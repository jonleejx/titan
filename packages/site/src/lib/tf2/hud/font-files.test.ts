import { expect, test } from "bun:test";
import { layoutIdSchema } from "@hype/tf-hud";

import { type FontFile, fileOfFont, newUploadId } from "./font-files";

const kept = (name: string) => ({ name }) as FontFile;
const upload = (id: string, file: string) =>
	({ file, id, kind: "upload" }) as const;

test("the fonts of two HUDs never share an id (#5363)", () => {
	const ids = Array.from({ length: 200 }, newUploadId);
	expect(new Set(ids).size).toBe(200);
	for (const id of ids) {
		expect(layoutIdSchema.safeParse(id).success).toBe(true);
	}
});

test("another HUD's file under the same id is not this font's (#5363)", () => {
	const files = new Map([["upload1", kept("Second.ttf")]]);
	expect(fileOfFont(files, upload("upload1", "Second.ttf"))?.name).toBe(
		"Second.ttf"
	);
	expect(fileOfFont(files, upload("upload1", "First.ttf"))).toBeUndefined();
	expect(fileOfFont(files, upload("upload2", "Second.ttf"))).toBeUndefined();
});
