import { describe, expect, test } from "bun:test";

import {
	agentSettings,
	type ConnectHostInput,
	connectProblem,
	gamePortOf,
	ipv4Of,
	isGameFolder,
} from "./staff-server-connect";

const HIDES_API_KEY = /AGENT_HIDDEN_NAMES=.*api\.cfg/;

const GOOD: ConnectHostInput = {
	fileOwner: "",
	ipv4: "203.0.113.7",
	name: "titan.tf SG 1",
	place: "southeastasia",
	unit: "tf2.service",
};

describe("connecting a server's machine", () => {
	test("takes a full input and says what is wrong with others", () => {
		expect(connectProblem(GOOD)).toBeNull();
		expect(connectProblem({ ...GOOD, fileOwner: "1001:1001" })).toBeNull();
		expect(connectProblem({ ...GOOD, name: " a " })).toContain("name");
		expect(connectProblem({ ...GOOD, ipv4: "203.0.113.256" })).toContain(
			"address"
		);
		expect(connectProblem({ ...GOOD, ipv4: "play.example.com" })).toContain(
			"address"
		);
		for (const unit of ["tf2", "-x.service", "a b.service", "../x.service"]) {
			expect(connectProblem({ ...GOOD, unit }), unit).toContain("service");
		}
		expect(connectProblem({ ...GOOD, fileOwner: "steam" })).toContain("owner");
	});

	test("reads the address and the port of a registry address", () => {
		expect(ipv4Of("203.0.113.7:27016")).toBe("203.0.113.7");
		expect(ipv4Of("play.example.com:27015")).toBe("");
		expect(gamePortOf("203.0.113.7:27016")).toBe(27_016);
		expect(gamePortOf("203.0.113.7")).toBe(27_015);
		expect(gamePortOf("203.0.113.7:0")).toBe(27_015);
	});

	test("knows a full folder path", () => {
		expect(isGameFolder("/home/steam/tf2")).toBe(true);
		for (const path of ["", "/", "home/steam", "/home/../etc", "/a b"]) {
			expect(isGameFolder(path), path).toBe(false);
		}
	});

	test("writes the agent's settings with the key files hidden", () => {
		const text = agentSettings(
			{
				agentToken: "fake-agent-token",
				alchemyId: "a".repeat(24),
				controlPlaneUrl: "https://panel.example.com",
			},
			{ gameFolder: "/home/steam/tf2 ", unit: "tf2.service" }
		);
		const lines = text.split("\n");
		expect(lines).toContain("AGENT_RUNTIME=systemd");
		expect(lines).toContain("AGENT_SYSTEMD_UNIT=tf2.service");
		expect(lines).toContain("AGENT_DATA_DIR=/home/steam/tf2");
		expect(lines).toContain("AGENT_TOKEN=fake-agent-token");
		expect(text).toMatch(HIDES_API_KEY);
	});
});
