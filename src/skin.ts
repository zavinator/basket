import { MeshStandardMaterial, type Texture } from 'three';
import { wantsDetail } from './detail';
import { lacquer, weave } from './textures';

/** Střed a poloměr očí v textuře hlavy. */
const EYE = 'vec3(0.262, 0.067, 0.075)';

let pores: Texture | null = null;
let knit: Texture | null = null;

/**
 * Materiál hráče. Kůži pozná z barvy textury: světlo se v ní rozptýlí, takže přechod do stínu je měkký a načervenalý,
 * a při pohledu z boku má jemný lesk. Zbytek těla je úplet, zbytek hlavy vlasy.
 */
export function playerMaterial(map: Texture, normalMap: Texture, part: 'body' | 'head'): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ map, normalMap, roughness: 0.8 });
  const head = part === 'head';
  // póry a úplet jsou vidět jen zblízka, slabší telefon je vynechá
  if (wantsDetail) {
    pores ??= lacquer();
    knit ??= weave();
  }
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { pores: { value: pores }, knit: { value: knit } });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D pores;\nuniform sampler2D knit;')
      .replace('#include <roughnessmap_fragment>', `
        float skin = smoothstep(1.25, 1.7, diffuseColor.r / max(diffuseColor.g, 0.001)) * smoothstep(0.05, 0.13, diffuseColor.r);
        float eye = ${head ? `1.0 - smoothstep(${EYE}.z * 0.9, ${EYE}.z, distance(vMapUv, ${EYE}.xy))` : '0.0'};
        skin *= 1.0 - eye;
        float roughnessFactor = mix(${head ? '0.58' : 'roughness'}, 0.5, skin);
        roughnessFactor = mix(roughnessFactor, 0.12, eye);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        ${wantsDetail ? `
        vec2 micro = (texture2D(pores, vMapUv * ${head ? '26.0' : '60.0'}).xy * 2.0 - 1.0) * 0.55 * skin;
        ${head ? '' : 'micro += (texture2D(knit, vMapUv * 64.0).xy * 2.0 - 1.0) * 0.3 * (1.0 - skin);'}
        normal = normalize(normal + tbn * vec3(micro, 0.0) * (1.0 - eye));` : ''}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        // červené světlo pronikne pod kůží nejdál, modré skoro vůbec
        const vec3 reach = vec3(0.45, 0.16, 0.08);
        vec3 scattered = vec3(0.0);
        for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
          float facing = dot(normal, directionalLights[i].direction);
          scattered += directionalLights[i].color * (saturate((facing + reach) / (1.0 + reach)) - saturate(facing));
        }
        reflectedLight.directDiffuse += 0.8 * skin * scattered * BRDF_Lambert(material.diffuseColor);
        // chmýří na kůži, vlákna látky a vlasy zesvětlí obrys
        float edge = pow(1.0 - saturate(dot(normal, geometryViewDir)), 3.0) * (1.0 - eye);
        reflectedLight.indirectDiffuse += edge * mix(${head ? '0.05' : '0.1'}, 0.16, skin) * irradiance * RECIPROCAL_PI * mix(vec3(1.0), vec3(1.0, 0.72, 0.58), skin);`);
  };
  material.customProgramCacheKey = () => `player-${part}`;
  return material;
}
