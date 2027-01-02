// What goes on a bought server (titantf/titan#672): every plugin the live
// servers run and nothing else, and a server.cfg the player's name for it
// cannot break out of. No database and no network.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { pluginPaths, readRelease } from "../../hosts/titan-pack";
import { releaseManifest } from "../../test-servers/release.testing";
import { SHOP_PLUGINS, serverConfig } from "./pack";

const ROOT = join(import.meta.dir, "../../../../../../..");
/** Put on every server by game/server/setup.sh, next to Titan's own list. */
const ALSO = [
	"brofist",
	"sm_dev_cmds",
	"tf2attributes",
	"titan-chattag",
	"titan-lock",
];
const PLUGINS = pluginPaths(SHOP_PLUGINS);
const NOT_HERE = pluginPaths(["titan-hire", "titan-mapfetch"]);

describe("the plugins", () => {
	test("are the live set, without the one for the idle server", () => {
		const own = readFileSync(join(ROOT, "game/plugins.txt"), "utf8")
			.split("\n")
			.map((line) => line.trim())
			.filter((line) => line && !line.startsWith("#"))
			.map((line) => line.replace(".sp", ""))
			.filter((name) => name !== "titan-hire");
		expect([...SHOP_PLUGINS].sort()).toEqual([...own, ...ALSO].sort());
	});

	test("of the release that do not belong there are taken off", () => {
		const manifest = releaseManifest("a".repeat(64), [...PLUGINS, ...NOT_HERE]);
		expect(readRelease(manifest, PLUGINS).leftOut).toEqual([
			"addons/sourcemod/plugins/disabled/titan-casino.smx",
			...NOT_HERE,
		]);
	});

	test("must all be in the release", () => {
		const some = [...PLUGINS].filter((path) => !path.includes("titan-hunt"));
		const manifest = releaseManifest("a".repeat(64), some);
		expect(() => readRelease(manifest, PLUGINS)).toThrow("no titan-hunt.smx");
	});
});

describe("server.cfg", () => {
	const hostnames = (name: string) =>
		serverConfig(name)
			.split("\n")
			.filter((line) => line.startsWith("hostname"));

	test("has the name the player chose", () => {
		expect(hostnames("Bob's  MvM")).toEqual(['hostname "Bob\'s MvM"']);
		expect(hostnames(' "" ')).toEqual([
			'hostname "titan.tf | Sponsored Server"',
		]);
	});

	test("takes no command from that name", () => {
		const config = serverConfig('a"; sv_cheats 1; "b\\\nrcon_password x');
		expect(config).toContain('hostname "a ; sv_cheats 1; b rcon_password x"\n');
		const lines = (text: string) => text.split("\n").length;
		expect(lines(config)).toBe(lines(serverConfig("a")));
	});
});
