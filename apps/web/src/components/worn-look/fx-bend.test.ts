import { describe, expect, spyOn, test } from "bun:test";
import {
	type BufferGeometry,
	Camera,
	type Group,
	Loader,
	type Mesh,
	NoColorSpace,
	Object3D,
	Scene,
	type ShaderMaterial,
	SRGBColorSpace,
	Texture,
	type Vector3,
	type WebGLRenderer,
	type WebGLRenderTarget,
} from "three";

import { Effect, loadEffect } from "@/components/worn-look/fx-player";

/** One system with one sprite, each part empty unless given. */
function system(parts: Record<string, unknown>) {
	return {
		children: [],
		constraints: [],
		emitters: [],
		forces: [],
		initial: 1,
		initializers: [],
		material: "spark",
		operators: [],
		renderers: [{ fn: "render_animated_sprites" }],
		...parts,
	};
}

describe("a sprite that shows what is behind the effect (#2821)", () => {
	const haze = (mat: object = {}) => {
		const scene = new Scene();
		const effect = new Effect(
			{
				materials: { spark: { additive: false } },
				refracts: { haze: { additive: false, amount: 0.1, ...mat } },
				systems: [
					system({ children: [{ delay: 0, i: 1 }] }),
					system({ material: "haze" }),
				],
			},
			{ haze: new Texture(), spark: new Texture() },
			scene,
			new Object3D()
		);
		effect.update(1 / 30);
		const meshes = effect.group.children as Mesh<
			BufferGeometry,
			ShaderMaterial
		>[];
		return { effect, meshes, scene };
	};

	test("is drawn over the sprites before it, its opacity apart", () => {
		const { effect, meshes } = haze();
		expect(effect.particles).toBe(2);
		expect(meshes.map((mesh) => mesh.userData.bends)).toEqual([
			false,
			true,
			true,
		]);
		const [sprite, colour, cover] = meshes;
		expect(colour?.renderOrder).toBeGreaterThan(sprite?.renderOrder ?? 99);
		expect(cover?.material.defines).toEqual({ COVER: 1 });
		expect(cover?.geometry).toBe(colour?.geometry as BufferGeometry);
		// One that only adds light leaves the opacity as it is.
		expect(haze({ additive: true }).meshes).toHaveLength(2);
	});

	test("sees the scene without the effect, once a picture", () => {
		const { effect, meshes, scene } = haze();
		const bound: (WebGLRenderTarget | null)[] = [];
		const seen: boolean[] = [];
		const renderer = {
			autoClear: true,
			getActiveCubeFace: () => 0,
			getActiveMipmapLevel: () => 0,
			getCurrentViewport: (to: Vector3) =>
				Object.assign(to, { w: 30, x: 5, y: 6, z: 40 }),
			getRenderTarget: () => null,
			info: { render: { frame: 1 } },
			render: () => {
				renderer.info.render.frame += 1;
				seen.push(effect.group.visible);
			},
			setRenderTarget: (target: WebGLRenderTarget | null) => {
				bound.push(target);
			},
			shadowMap: { autoUpdate: true },
		};
		const draw = () => {
			for (const mesh of meshes) {
				mesh.onBeforeRender(
					renderer as unknown as WebGLRenderer,
					scene,
					new Camera(),
					mesh.geometry,
					mesh.material,
					null as unknown as Group
				);
			}
		};
		draw();
		draw();
		expect(seen).toEqual([false]);
		expect(effect.group.visible).toBe(true);
		expect(renderer.shadowMap.autoUpdate).toBe(true);
		expect([bound[0]?.width, bound[0]?.height, bound[1]]).toEqual([
			40,
			30,
			null,
		]);
		expect(meshes[1]?.material.uniforms.behind?.value).toBe(bound[0]?.texture);
		renderer.info.render.frame += 1;
		draw();
		expect(seen).toEqual([false, false]);
	});

	test("its picture is loaded as directions, not as colours", async () => {
		const fetched = spyOn(globalThis, "fetch").mockResolvedValue(
			Response.json({
				materials: { spark: { png: "a.png" } },
				refracts: { haze: { amount: 0, png: "b.png" } },
				systems: [system({})],
			})
		);
		const loads = spyOn(Loader.prototype, "loadAsync").mockImplementation(() =>
			Promise.resolve(new Texture())
		);
		try {
			const scene = new Scene();
			const { textures } = await loadEffect("/", 1, scene, new Object3D());
			expect(textures.spark?.colorSpace).toBe(SRGBColorSpace);
			expect(textures.haze?.colorSpace).toBe(NoColorSpace);
		} finally {
			fetched.mockRestore();
			loads.mockRestore();
		}
	});
});
