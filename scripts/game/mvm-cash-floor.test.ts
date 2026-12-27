// Set Cash (game/server/plugins/cash.sp) lifts MvM cash that is below 0 to 0. titan-mvm may still have
// cash to add to it (titan-mvm/fast.sp), so Set Cash asks first. `bun run game:test`.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "../..");
const read = (path: string) =>
	readFileSync(join(ROOT, path), "utf8").replaceAll("\r\n", "\n");

const setCash = read("game/server/plugins/cash.sp");
const keep = read("game/tf/addons/sourcemod/scripting/titan-mvm/cash-keep.sp");
const NATIVE = "TitanMvm_CashComes";

/** The body of a function: from its name to the first brace at the start of a line. */
function body(source: string, head: string): string {
	const from = source.indexOf(`${head}(`);
	if (from === -1) {
		throw new Error(`Not in the source any more: ${head}`);
	}
	return source.slice(from, source.indexOf("\n}", from));
}

describe("MvM cash below 0", () => {
	test("titan-mvm says whether more cash comes", () => {
		expect(keep).toContain(`CreateNative("${NATIVE}", Native_CashComes);`);
		expect(body(keep, "public any Native_CashComes")).toContain(
			"Fast_BonusDue(client)"
		);
	});

	test("Set Cash still works without titan-mvm", () => {
		expect(setCash).toContain(`MarkNativeAsOptional("${NATIVE}");`);
		expect(body(setCash, "stock bool:CashComes")).toContain(
			`GetFeatureStatus(FeatureType_Native, "${NATIVE}") == FeatureStatus_Available && ${NATIVE}(client)`
		);
	});

	test("after a spawn Set Cash waits for it, then looks again", () => {
		const check = body(setCash, "public Action:Timer_CheckCash");
		const asks = check.indexOf("if(CashComes(client))");
		const again = check.indexOf("CreateTimer(0.5, Timer_CheckCash, userid");
		const lifts = check.indexOf("SetCash(client, 0);");
		expect(asks).toBeGreaterThan(-1);
		expect(again).toBeGreaterThan(asks);
		expect(lifts).toBeGreaterThan(again);
		expect(check.slice(again, lifts)).toContain("return Plugin_Stop;");
	});

	test("cash over time does not lift it either", () => {
		expect(body(setCash, "stock SetCash")).toContain(
			"if(iAmount < 0 && !(GetCash(client) < 0 && CashComes(client))) iAmount = 0;"
		);
	});
});
