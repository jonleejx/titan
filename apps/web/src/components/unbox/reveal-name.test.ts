/// <reference types="bun" />

import { describe, expect, test } from "bun:test";

import { isLongRevealName, revealName } from "./reveal-name";

describe("revealName", () => {
	test("leaves out the type the next line says", () => {
		expect(revealName("Name Tag: Esquire", "Name Tag")).toBe("Esquire");
		expect(revealName("Battle Cry: Charge", "Battle Call")).toBe("Charge");
		expect(revealName("Title: Boss", "Player Title")).toBe("Boss");
		expect(
			revealName(
				"Gravestone Message: Error 404: Not found",
				"Gravestone Message"
			)
		).toBe("Error 404: Not found");
	});

	test("keeps the colours and every other name", () => {
		expect(revealName("Name Tag: #FF4040C#FFA500o", "Name Tag")).toBe(
			"#FF4040C#FFA500o"
		);
		expect(revealName("Disco Fever: Funk", "Taunt Reaction")).toBe(
			"Disco Fever: Funk"
		);
		expect(revealName("Champion", "Hat")).toBe("Champion");
		expect(revealName("Name Tag: Esquire", "")).toBe("Name Tag: Esquire");
	});
});

describe("isLongRevealName", () => {
	test("by its letters or its longest word", () => {
		expect(isLongRevealName("Champion")).toBe(false);
		expect(isLongRevealName("Hydro Thunderstorm")).toBe(true);
		expect(isLongRevealName("The Color of a Gentlemann's Business Pants")).toBe(
			true
		);
	});

	test("colour codes are not letters", () => {
		expect(isLongRevealName("#FF4040C#FFA500o#FFFF00l#7CFC00o")).toBe(false);
	});
});
