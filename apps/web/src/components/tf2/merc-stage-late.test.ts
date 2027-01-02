/// <reference types="bun" />
// One way to load the 3D stage late: a place with its own `import()` of it
// takes its whole page away when that file does not load (#3456).
import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const SRC = join(import.meta.dir, "../..");
const LATE = /import\(\s*"[^"]*\/merc-stage-view"\s*\)/;

test("only merc-stage-late.tsx loads the 3D stage late", () => {
	const own = readdirSync(SRC, { recursive: true })
		.map((file) => String(file).replaceAll("\\", "/"))
		.filter((file) => file.endsWith(".tsx"))
		.filter((file) => LATE.test(readFileSync(join(SRC, file), "utf8")));
	expect(own).toEqual(["components/tf2/merc-stage-late.tsx"]);
});

// The item viewer hears the stage through its own control, not `onState`:
// without this it keeps saying that it is loading.
test("a stage whose file does not load also tells the item viewer (#6867)", () => {
	const late = readFileSync(
		join(SRC, "components/tf2/merc-stage-late.tsx"),
		"utf8"
	);
	const noStage = late.slice(
		late.indexOf("export function NoMercStage"),
		late.indexOf("export const MercStageView")
	);
	expect(noStage).toContain("useStageFailed(true);");
	expect(noStage).toContain('onState("failed")');
});
