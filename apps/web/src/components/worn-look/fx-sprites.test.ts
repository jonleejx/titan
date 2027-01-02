import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { Loader, Object3D, Scene, Texture } from "three";

import { loadEffect } from "@/components/worn-look/fx-player";

/** One system that draws one sprite. */
const FIRE = {
	children: [],
	constraints: [],
	emitters: [],
	forces: [],
	initial: 1,
	initializers: [],
	material: "spark",
	operators: [],
	renderers: [{ fn: "render_animated_sprites" }],
};

describe("the sprites of an effect (#1459)", () => {
	const BASE = "/assets/tf2/fx-all/";
	const PNG = `${BASE}fx/tex/fire_left _blank.png`;
	const WEBP = `${BASE}fx/tex/fire_left _blank.webp`;
	const spies: { mockRestore: () => void }[] = [];
	afterEach(() => {
		for (const spy of spies.splice(0)) {
			spy.mockRestore();
		}
	});

	/** Loads an effect whose sprite files `missing` fail; the files it asks for. */
	async function load(...missing: string[]) {
		const urls: string[] = [];
		const data = {
			materials: { spark: { png: PNG.slice(BASE.length) } },
			systems: [FIRE],
		};
		spies.push(
			spyOn(globalThis, "fetch").mockResolvedValue(Response.json(data)),
			spyOn(Loader.prototype, "loadAsync").mockImplementation((url) => {
				urls.push(String(url));
				return missing.includes(String(url))
					? Promise.reject(new Error("missing"))
					: Promise.resolve(new Texture());
			})
		);
		const loaded = await loadEffect(BASE, 1, new Scene(), new Object3D()).then(
			() => true,
			() => false
		);
		return { loaded, urls };
	}

	test("load as the WebP next to the PNG, and nothing else", async () => {
		expect(await load()).toEqual({ loaded: true, urls: [WEBP] });
	});

	test("load as the PNG when the WebP fails", async () => {
		expect(await load(WEBP)).toEqual({ loaded: true, urls: [WEBP, PNG] });
	});

	test("without both the effect fails, as before", async () => {
		expect(await load(WEBP, PNG)).toEqual({ loaded: false, urls: [WEBP, PNG] });
	});

	test("wait while the player goes to another page (#4584)", async () => {
		const page = globalThis as unknown as Record<string, unknown>;
		const before = {
			document: page.document,
			MutationObserver: page.MutationObserver,
		};
		let leaving = true;
		let arrive: () => void = () => undefined;
		page.document = { documentElement: { hasAttribute: () => leaving } };
		page.MutationObserver = class {
			readonly #tell: () => void;
			constructor(tell: () => void) {
				this.#tell = tell;
			}
			disconnect() {
				arrive = () => undefined;
			}
			observe() {
				arrive = this.#tell;
			}
		};
		try {
			const loading = load();
			await new Promise((resolve) => {
				setTimeout(resolve, 10);
			});
			expect(globalThis.fetch).not.toHaveBeenCalled();
			leaving = false;
			arrive();
			expect(await loading).toEqual({ loaded: true, urls: [WEBP] });
		} finally {
			Object.assign(page, before);
		}
	});
});
