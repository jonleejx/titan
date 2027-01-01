// biome-ignore-all lint: part of the particle simulation of fx-system.js, in its style.
// biome-ignore-all format: as above.
// biome-ignore-all assist: as above.
// Sprites that show what is behind the effect instead of a picture (the game's Refract materials): bent, as through
// hot air or water, or as it is, which hides the effect's own sprites there (a mask). The material's picture says how
// far each spot bends (red and green) and how much of it is seen (alpha).
import * as THREE from "three";

const FRAG = /* glsl */ `
uniform sampler2D map; uniform sampler2D behind; uniform vec4 view; uniform vec3 tint; uniform float amount;
varying vec2 vUv; varying vec4 vColor;
void main() {
	vec4 n = texture2D(map, vUv);
	float cover = n.a * vColor.a;
	vec2 way = (n.xy * 2.0 - 1.0) * amount * cover;
	vec4 seen = texture2D(behind, (gl_FragCoord.xy - view.xy) / view.zw + vec2(way.x, -way.y));
#ifdef COVER
	gl_FragColor = vec4(0.0, 0.0, 0.0, seen.a * cover);
#else
	gl_FragColor = vec4(seen.rgb * tint * pow(vColor.rgb, vec3(2.2)), 1.0);
	#include <colorspace_fragment>
	gl_FragColor = vec4(gl_FragColor.rgb * cover, cover);
#endif
}`;

// the scene without the effect, drawn once for each picture that has such a sprite in it
class Behind {
	constructor(group) {
		this.group = group;
		this.target = new THREE.WebGLRenderTarget(1, 1, { colorSpace: THREE.SRGBColorSpace, samples: 4 });
		this.picture = { value: this.target.texture };
		this.view = { value: new THREE.Vector4() };
		this.frame = -1;
	}

	look(renderer, scene, camera) {
		if (renderer.info.render.frame === this.frame) return;
		const { group, target } = this;
		const { z, w } = renderer.getCurrentViewport(this.view.value);
		if (target.width !== z || target.height !== w) target.setSize(z, w);
		const before = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
		const shadows = renderer.shadowMap.autoUpdate;
		group.visible = false;
		renderer.shadowMap.autoUpdate = false;
		renderer.setRenderTarget(target);
		if (!renderer.autoClear) renderer.clear();
		renderer.render(scene, camera);
		renderer.setRenderTarget(before, face, mip);
		renderer.shadowMap.autoUpdate = shadows;
		group.visible = true;
		this.frame = renderer.info.render.frame;
	}
}

// What is drawn holds colour times opacity. So the first pass lays the colour over what is there and takes that much of
// its opacity away, and the second gives back the opacity of what is seen instead. An additive one only adds light.
export function bendsOf(sys, vertexShader, uniforms) {
	const { effect, mat } = sys;
	effect.behind ??= new Behind(effect.group);
	const { behind } = effect;
	const shared = {
		amount: { value: mat.amount },
		behind: behind.picture,
		map: { value: effect.textures[sys.def.material] },
		tint: { value: new THREE.Color(mat.tint ?? "#ffffff") },
		view: behind.view,
		...uniforms,
	};
	const pass = (options) => new THREE.ShaderMaterial({
		blendEquation: THREE.AddEquation,
		blending: THREE.CustomBlending,
		depthWrite: false,
		fragmentShader: FRAG,
		side: THREE.DoubleSide,
		transparent: true,
		uniforms: shared,
		vertexShader,
		...options,
	});
	const colour = pass({
		blendDst: mat.additive ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
		blendDstAlpha: mat.additive ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
		blendSrc: THREE.OneFactor,
		blendSrcAlpha: THREE.ZeroFactor,
	});
	colour.addEventListener("dispose", () => behind.target.dispose());
	if (mat.additive) return [colour];
	return [colour, pass({
		blendDst: THREE.OneFactor,
		blendDstAlpha: THREE.OneFactor,
		blendSrc: THREE.ZeroFactor,
		blendSrcAlpha: THREE.OneFactor,
		defines: { COVER: 1 },
	})];
}
