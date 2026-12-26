import {
  Bone, BufferAttribute, BufferGeometry, ExtrudeGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, type Object3D, Path, Shape, ShapeGeometry, ShaderChunk, SkinnedMesh, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type LookName = 'cepa' | 'stanley' | 'tejdy' | 'fik';
/** Hráči na výběr; `whom` je jméno ve 4. pádě. */
export const LOOKS: Record<LookName, { label: string; whom: string }> = {
  cepa: { label: 'Čépa', whom: 'Čépu' },
  stanley: { label: 'Stanley', whom: 'Stanleyho' },
  tejdy: { label: 'Tejdy', whom: 'Tejdyho' },
  fik: { label: 'Fík', whom: 'Fíka' },
};

/** Střed pleše na povrchu lebky a její poloměr. */
const BALD = [0, 7.4, 177.2, 5.8];
// Poloha na hlavě v klidové póze [cm]: x do strany, y dozadu, z nahoru. Lebka pod vlasy je přibližně elipsoid.
const GLSL = /* glsl */ `
  const vec4 BALD = vec4(${BALD.map((n) => n.toFixed(1))});
  // jako smoothstep, ale meze smějí jít i sestupně
  float ease(float a, float b, float x) { x = clamp((x - a) / (b - a), 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
  float rnd3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float soft(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(rnd3(i), rnd3(i + vec3(1,0,0)), f.x), mix(rnd3(i + vec3(0,1,0)), rnd3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(rnd3(i + vec3(0,0,1)), rnd3(i + vec3(1,0,1)), f.x), mix(rnd3(i + vec3(0,1,1)), rnd3(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float along(float y, vec2 a, vec2 b) { return mix(a.y, b.y, clamp((y - a.x) / (b.x - a.x), 0.0, 1.0)); }
`;

/** Kresba do textury hlavy; Čépa má původní vzhled modelu. */
const MAPS: Partial<Record<LookName, string>> = {
  stanley: /* glsl */ `
    // prošedivělé vlasy: prameny z fotografie zůstávají, mění se odstín a místy prosvítá kůže
    float light = clamp(dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2)) * 7.0, 0.0, 1.0);
    light = mix(light, strands, overEar * ease(1.45, 1.7, redness) * ease(169.6, 168.6, vRest.z));
    float salt = 0.5 * soft(vec3(vRest.x * 17.0, vRest.y * 17.0, vRest.z * 3.0)) + 0.5 * soft(vec3(vRest.x * 29.0, vRest.y * 29.0, vRest.z * 6.0) + 5.0);
    vec3 ash = mix(vec3(0.030, 0.027, 0.025), vec3(0.50, 0.485, 0.46), clamp(light * 0.95 + (salt - 0.3) * 0.6, 0.0, 1.0));
    ash *= mix(0.35, 1.0, ease(156.0, 163.0, vRest.z));
    vec3 scalpSkin = smoothSkin * vec3(0.93, 0.89, 0.87);
    // kotleta se před uchem obloukem zúží
    float edgeY = vRest.z > 167.7 ? along(vRest.z, vec2(167.7, -5.0), vec2(170.2, -7.4)) : along(vRest.z, vec2(164.4, -4.1), vec2(167.7, -5.0));
    float trim = ease(edgeY + 0.35, edgeY - 0.35, vRest.y + (salt - 0.5) * 1.1) * (1.0 - ease(169.8, 170.8, vRest.z)) * ease(161.0, 162.0, vRest.z);
    trim = max(trim, ease(-2.8, -3.3, vRest.y) * (1.0 - ease(164.0, 165.0, vRest.z + (salt - 0.5))) * ease(161.0, 162.0, vRest.z));
    scalpSkin *= mix(vec3(1.0), vec3(0.93, 0.83, 0.77), temple * (1.0 - ease(168.0, 174.0, vRest.z)));
    diffuseColor.rgb = mix(diffuseColor.rgb, scalpSkin, temple * (1.0 - hairy * (1.0 - trim)));
    hairy = max(hairy, overEar);
    // vepředu a nahoře vlasy ustoupily, zůstávají po stranách
    float recede = (1.0 - ease(3.6, 6.4, abs(vRest.x) + (salt - 0.5) * 2.4 + 0.30 * max(0.0, 175.0 - vRest.z))) * ease(3.0, -1.0, vRest.y);
    float brow = ease(172.0, 173.2, vRest.z) * ease(-4.0, -6.0, vRest.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, scalpSkin, halo * (1.0 - hairy));
    diffuseColor.rgb = mix(diffuseColor.rgb, scalpSkin, max(brow, ease(171.2, 171.9, vRest.z) * ease(-9.6, -9.0, vRest.y) * ease(-4.0, -6.0, vRest.y)) * ease(176.0, 175.0, vRest.z) * (1.0 - ease(0.22, 0.42, diffuseColor.r)) * (1.0 - hairy));
    hairy = max(hairy, max(halo * ease(0.35, 0.65, salt) * 0.7 * (1.0 - trim), brow * recede));
    // pleš: kolečko vzadu na temeni; vlasy směrem k ní a nahoře řídnou
    float rimAt = length(vRest - BALD.xyz) + (soft(vRest * 1.6) - 0.5) * 1.1;
    float bare = 1.0 - ease(BALD.w - 0.9, BALD.w + 0.5, rimAt + (salt - 0.5) * 3.0);
    float thin = 0.40 * (1.0 - ease(BALD.w, BALD.w + 3.5, rimAt)) + 0.36 * ease(174.5, 178.0, vRest.z) + 0.14;
    thin = ease(0.0, 1.0, clamp(thin * (1.6 - light * 0.7 - salt * 1.1), 0.0, 1.0));
    bare = max(max(bare, max(thin, trim)), max(recede, ease(-7.0, -8.2, vRest.y + (salt - 0.5) * 1.6)));
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(ash, scalpSkin, bare), hairy);
    lookFlat = max(bare * hairy, temple * (1.0 - hairy)) * 0.95;
    lookRough = 0.8 * hairy * (1.0 - bare);
    // bradka s knírem kolem úst
    vec3 q = vRest; float side = abs(q.x);
    float front = ease(-7.6, -9.4, q.y);
    float wild = (soft(vec3(q.x * 5.0, q.y * 3.0, q.z * 3.0)) - 0.5) * 0.16;
    float outer = 1.0 - ease(0.90, 1.06, length(vec2(side / 4.2, (q.z - 159.3) / (q.z > 159.3 ? 4.4 : 4.5))) + wild);
    float inner = ease(0.96, 1.14, length(vec2(side / 2.85, (q.z - 161.1) / 1.08)) + wild * 0.5);
    float beard = front * outer * inner * (1.0 - ease(162.8, 163.35, q.z + 0.105 * side * side + wild * 2.0));
    float tuft = 0.55 + 0.9 * soft(vec3(q.x * 11.0, q.y * 6.0, q.z * 2.6)) * soft(vec3(q.x * 23.0, 4.0, q.z * 5.0) + 7.0) * 1.7;
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.045, 0.038, 0.033), vec3(0.33, 0.315, 0.295), ease(0.3, 0.85, soft(vec3(q.x * 21.0, q.y * 9.0, q.z * 3.2) + 3.0)) * 0.95) * tuft, beard * 0.9);`,
  tejdy: /* glsl */ `
    float grain = 0.5 * soft(vRest * vec3(15.0, 15.0, 9.0)) + 0.5 * soft(vRest * vec3(27.0, 27.0, 15.0) + 5.0);
    float light = clamp(dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2)) * 6.0, 0.0, 1.0);
    // pod střihem je kůže: kolem ucha a na zátylku se překryje všechno, k obličeji a krku zvolna přejde
    float sides = skull * mix(ease(-4.6, -1.2, vRest.y), ease(-3.9, -3.2, vRest.y), ease(161.0, 163.0, vRest.z)) * ease(153.6, 157.4, vRest.z);
    float sideburn = ease(-6.9, -6.3, vRest.y) * (1.0 - ease(-3.6, -3.0, vRest.y)) * ease(162.4, 163.2, vRest.z) * (1.0 - ease(1.9, 2.3, redness));
    // tečky na čele nejsou vlasy
    hairy = mix(hairy, ease(0.5, 1.0, hairy), ease(-9.0, -10.0, vRest.y) * ease(177.6, 177.0, vRest.z));
    // nad ušima jsou vlasy bez prosvítajících míst
    hairy = max(hairy, skull * ease(faceY + 0.6, faceY + 1.2, vRest.y) * ease(163.0, 165.0, vRest.z));
    // rub boltce má v textuře nenavazující kousky, schované pod delšími vlasy
    float behind = step(1.5, vEar);
    hairy *= 1.0 - ease(0.02, 0.15, vEar);
    // prameny, které přesahují na okraj ucha
    sides = max(sides, step(0.36, vMapUv.y) * (1.0 - ease(1.8, 2.2, redness)) * ease(165.0, 165.8, vRest.z) * ease(-0.6, -1.2, vRest.y) * ease(-4.0, -3.5, vRest.y));
    float remove = max(max(max(hairy, sides), behind), max(sideburn, max(halo, temple)));
    // zbytky původních tmavých vlasů na horním okraji ucha a za lalůčkem
    float leftover = max(ease(0.02, 0.15, vEar) * ease(166.0, 166.5, vRest.z), ease(-2.6, -2.0, vRest.y) * ease(163.0, 162.6, vRest.z) * ease(6.2, 6.6, abs(vRest.x)));
    remove = max(remove, leftover * max(1.0 - ease(1.55, 1.85, redness), 1.0 - ease(0.12, 0.30, diffuseColor.r)));
    vec3 tint = mix(vec3(0.95, 0.76, 0.68), vec3(0.88, 0.84, 0.82), ease(158.0, 164.0, vRest.z) * (1.0 - 0.6 * temple));
    tint = mix(tint, vec3(0.96, 0.91, 0.88), ease(-9.0, -10.0, vRest.y) * ease(171.0, 173.0, vRest.z));
    diffuseColor.rgb = mix(diffuseColor.rgb, smoothSkin * tint, remove);
    forehead *= 1.0 - hairy;
    diffuseColor.rgb = mix(diffuseColor.rgb, smoothSkin * vec3(0.96, 0.91, 0.88), forehead);
    // do ztracena: od zátylku až vysoko nad uši rovnoměrně tmavne, plné vlasy jsou jen nahoře
    float height = vRest.z + (soft(vRest * 0.8) - 0.5) * 0.8;
    float full = ease(171.0, 176.5, height);
    float grown = pow(clamp((height - 160.0) / 17.0, 0.0, 1.0), 1.5);
    grown = 1.0 - pow(1.0 - clamp(grown * mix(0.75 + 0.5 * grain, 1.0, full), 0.0, 1.0), 2.2);
    // u kořene ucha vlasy plynule přejdou z lebky do kůže
    float root = max(1.0 - ease(0.02, 0.15, vEar), max(behind, ease(166.4, 166.9, vRest.z)) * ease(0.3, 0.0, abs(vRest.x) - 7.0 - 0.33 * (vRest.z - 164.4))) * step(0.36, vMapUv.y);
    float cropped = max(hairy, root * ease(faceY + 0.6, faceY + 1.2, vRest.y) * ease(156.5, 158.5, vRest.z));
    // přední okraj před uchem navazuje na kotletu i na vlasy nad ním
    cropped = max(cropped, skull * ease(-6.9, -6.2, vRest.y + (grain - 0.5) * 0.7) * ease(162.5, 165.5, vRest.z) * (1.0 - ease(173.0, 174.5, vRest.z)));
    float hair = max(cropped, halo * ease(0.30, 0.62, grain) * 0.85 * ease(-6.9, -6.3, vRest.y)) * grown;
    // krátký plnovous: od kotlety po čelisti kolem úst
    vec3 q = vRest; float side = abs(q.x); float ragged = (soft(q * 2.4) - 0.5) * 0.7 + (grain - 0.5) * 0.7;
    float top = q.y > -8.8 ? along(q.y, vec2(-8.8, 160.9), vec2(-5.4, 164.2)) : along(q.y, vec2(-11.4, 163.0), vec2(-8.8, 160.9));
    // zespodu sahají pod celou čelist až k přechodu do krku
    float bottom = side < 3.0 ? along(side, vec2(0.0, 154.7), vec2(3.0, 155.6)) : along(side, vec2(3.0, 155.6), vec2(6.2, 159.0));
    float beard = ease(-0.7, 0.7, top - q.z + ragged) * ease(-0.6, 0.6, q.z - bottom + ragged) * ease(-3.7, -4.5, q.y + 0.25 * ragged);
    // rty a místo mezi knírem a nosem zůstanou volné
    float mouth = length(vec2(side / 2.75, (q.z - 161.15) / 0.98));
    beard *= ease(0.95, 1.15, mouth) * (1.0 - ease(162.9, 163.5, q.z + 0.12 * side) * step(q.y, -9.0));
    // kotleta slábne nahoru a potká se se střihem
    float burn = ease(-6.9, -6.3, q.y + ragged * 0.4) * ease(-3.3, -4.7, q.y) * ease(161.5, 163.5, q.z);
    beard = max(beard, burn * 0.85 * (1.0 - ease(162.5, 170.0, q.z + ragged)) * (0.6 + 0.8 * grain)) * step(0.36, vMapUv.y);
    if (side > 6.9 && q.y > -3.6) beard = 0.0;
    vec3 black = mix(vec3(0.006, 0.0055, 0.0055), vec3(0.050, 0.045, 0.043), clamp(light * 0.7 * full + grain * grain * 0.9, 0.0, 1.0));
    black = mix(vec3(0.075, 0.070, 0.069), black, ease(168.0, 175.0, height));
    float cover = 1.0 - (1.0 - hair) * (1.0 - min(1.0, beard * (0.70 + 0.52 * grain)));
    diffuseColor.rgb = mix(diffuseColor.rgb, black, clamp(cover, 0.0, 0.97));
    lookFlat = max(max(remove * (1.0 - ease(0.5, 0.9, full)) * 0.95, behind), 0.8 * forehead);
    lookRough = 0.8 * max(hair, beard);`,
  fik: /* glsl */ `
    // kotleta s rovným koncem
    float ragged = soft(vec3(vRest.x * 5.0, vRest.y * 9.0, vRest.z * 2.0)) - 0.5;
    float burn = skull * ease(-6.3, -5.9, vRest.y + ragged * 0.6) * ease(-3.0, -3.6, vRest.y);
    float cut = ease(164.5, 165.1, vRest.z + ragged * 1.2);
    hairy = max(max(hairy, overEar) * mix(1.0, cut, ease(-3.0, -3.6, vRest.y)), burn * cut);
    halo *= cut;
    float bareTemple = temple * (1.0 - max(hairy, 0.75 * halo * ease(-6.8, -6.2, vRest.y)));
    diffuseColor.rgb = mix(diffuseColor.rgb, smoothSkin * mix(vec3(0.95, 0.80, 0.73), vec3(0.93, 0.89, 0.87), ease(162.0, 172.0, vRest.z)), bareTemple);
    forehead *= 1.0 - hairy;
    diffuseColor.rgb = mix(diffuseColor.rgb, smoothSkin * vec3(0.96, 0.91, 0.88), forehead);
    // prameny z fotografie se jemně zvlní
    vec3 w = vRest * 2.6 + 2.5 * soft(vRest * 0.45);
    vec2 warped = vMapUv + 0.0036 * hairy * vec2(sin(w.z + 1.7 * sin(w.x * 0.7)) + 0.6 * sin(w.z * 1.9 + w.y), 0.7 * sin(w.x + w.y + 1.3 * sin(w.z * 0.6)));
    lookUv = warped;
    vec3 photo = textureGrad(map, warped, dFdx(vMapUv), dFdy(vMapUv)).rgb;
    float light = pow(clamp(dot(photo, vec3(0.3, 0.5, 0.2)) * 7.5, 0.0, 1.0), 0.62) * mix(0.45, 1.0, ease(156.0, 164.0, vRest.z));
    light = mix(light, strands, max(overEar, burn) * painted);
    vec3 brown = mix(vec3(0.060, 0.038, 0.022), mix(vec3(0.43, 0.285, 0.165), vec3(0.56, 0.41, 0.265), ease(0.5, 1.0, light)), light);
    diffuseColor.rgb = mix(diffuseColor.rgb, brown, max(hairy, 0.75 * halo * (1.0 - bareTemple)));
    lookFlat = max(0.95 * bareTemple, 0.8 * forehead);
    lookRough = 0.72 * hairy;`,
};

/** Upraví materiál hlavy; výchozí hráč zůstává beze změny. */
function lookMaterial(material: MeshStandardMaterial, look: LookName): MeshStandardMaterial {
  if (!(look in MAPS)) return material;
  const m = material.clone();
  const before = material.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;\nattribute float ear;\nvarying float vEar;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;\nvEar = ear;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRest;\nvarying float vEar;\n${GLSL}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 lookUv = vMapUv; float lookFlat = 0.0, lookRough = 0.0;
        // náhradní kůže: průměrná barva z čela a jemné póry, aby se neopakovaly vrásky
        vec3 smoothSkin = textureLod(map, vec2(0.4995, 0.806), 5.5).rgb * (0.90 + 0.12 * soft(vRest * 1.1) + 0.08 * soft(vRest * 13.0));
        // vlasy pozná podle barvy; obličej, uši a vnitřek úst vynechá
        float redness = diffuseColor.r / max(diffuseColor.g, 0.001);
        float hairy = 1.0 - ease(1.5, 1.95, redness);
        hairy = max(hairy, 1.0 - ease(0.10, 0.20, diffuseColor.r));
        float faceY = -6.6 - 0.5 * max(0.0, vRest.z - 172.0);
        hairy *= max(ease(faceY - 0.4, faceY + 0.4, vRest.y), ease(172.6, 173.6, vRest.z)) * step(0.36, vMapUv.y);
        hairy *= ease(155.0, 158.0, vRest.z);
        if (abs(vRest.x) > 6.9 && vRest.z < 168.6 && vRest.y > -3.6 && vRest.y < 1.0) hairy = max(1.0 - ease(1.35, 1.75, redness), (1.0 - ease(0.05, 0.11, diffuseColor.r)) * ease(166.4, 167.0, vRest.z));
        // vzadu na hlavě jsou jen vlasy, i ty světlé
        hairy = max(hairy, ease(162.0, 164.0, vRest.z) * ease(2.0, 3.0, vRest.y));
        // rozmazaný okraj původních vlasů na čele a spáncích
        float halo = max(1.0 - ease(1.55, 1.85, redness), 1.0 - ease(0.10, 0.24, diffuseColor.r))
          * max(ease(172.2, 172.8, vRest.z), ease(-7.4, -6.8, vRest.y) * ease(163.0, 164.0, vRest.z) * step(vRest.y, -4.0));
        // spánek a místo před uchem: tady jde původní vlasy celé překrýt kůží s měkkým okrajem
        float high = ease(169.4, 170.8, vRest.z);
        float temple = ease(mix(-9.6, -10.4, high), mix(-6.9, -8.6, high), vRest.y) * ease(-3.2, -3.9, vRest.y) * ease(159.6, 163.6, vRest.z) * (1.0 - ease(172.5, 176.5, vRest.z));
        // lebka kolem ucha, bez boltce; prameny nad uchem mají v textuře odstín kůže a podle barvy se nepoznají
        float skull = (1.0 - ease(0.15, 0.45, vEar)) * step(0.36, vMapUv.y);
        float overEar = max(skull, 1.0 - ease(1.7, 2.1, redness)) * ease(-4.6, -3.8, vRest.y) * ease(1.5, 0.5, vRest.y) * step(0.36, vMapUv.y) * ease(166.3, 167.0, vRest.z) * ease(0.75, 0.45, vEar);
        // kde textura vlasy nemá, prameny se dokreslí
        float strands = 0.12 + 0.5 * soft(vec3(vRest.x * 9.0, vRest.y * 13.0 + vRest.z * 4.0, vRest.z * 2.5));
        float painted = ease(1.7, 2.1, redness);
        // světlý pruh s vráskami, který má textura na čele, aby splynul s okolím
        float forehead = mix(0.85, 1.0, ease(172.4, 173.2, vRest.z)) * ease(169.8, 171.2, vRest.z) * max(ease(0.22, 0.42, diffuseColor.r), ease(172.4, 173.2, vRest.z)) * ease(178.5, 176.0, vRest.z) * ease(-8.6, -10.0, vRest.y) * (1.0 - halo * ease(175.6, 176.4, vRest.z));
        ${MAPS[look]}`)
      .replace('#include <normal_fragment_maps>', `${ShaderChunk.normal_fragment_maps.replaceAll('texture2D( normalMap, vNormalMapUv )', 'mix(textureGrad(normalMap, lookUv, dFdx(vNormalMapUv), dFdy(vNormalMapUv)), vec4(0.5, 0.5, 1.0, 1.0), lookFlat)')}
        roughnessFactor = mix(roughnessFactor, 0.95, lookRough);`);
  };
  m.customProgramCacheKey = () => `player-head-${look}`;
  return m;
}

const CENTRE = new Vector3(0, -1.2, 169.5);
/** Kolikrát je bod dál od středu než povrch lebky. */
function beyond(p: Vector3): number {
  const { x, y, z } = p.clone().sub(CENTRE);
  return Math.hypot(x / 7.5, y / (y > 0 ? 9.0 : 11.0), z / 9.6);
}
const ramp = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const noise = (p: Vector3, f: number) => Math.sin(p.x * f + 1.3 * Math.sin(p.z * f * 0.8)) * Math.sin(p.y * f * 1.1 + 2) * Math.sin(p.z * f * 0.9 + 1.1 * Math.sin(p.x * f));
/** Jak moc bod patří k vlasům (0–1): nad ušima, za nimi a nad čelem. */
const scalp = (p: Vector3) => {
  const front = ramp(-9.6, -7.4, p.y + 0.55 * Math.max(0, p.z - 172));
  const low = p.y > 1.2 ? ramp(161.5, 166, p.z) : ramp(168.6, 170.4, p.z);
  return front * low;
};

/** Obrys ucha při pohledu z boku [y, z]; body na něm už patří k lebce. */
const EAR = [[-1.2, 167.85], [-0.4, 168.3], [0.75, 167.5], [1.3, 166.6], [1.0, 165.4], [0.75, 164.3], [-0.5, 162.6], [-1.9, 162.2], [-2.95, 162.35], [-2.95, 163.4], [-2.55, 164.2], [-2.3, 165.2], [-2.2, 166.3], [-2.0, 166.9]];
function isEar(p: Vector3): boolean {
  let inside = false;
  EAR.forEach(([y, z], i) => {
    const [v, w] = EAR[(i + 1) % EAR.length];
    if (z > p.z !== w > p.z && p.y < y + ((v - y) * (p.z - z)) / (w - z)) inside = !inside;
  });
  return inside && Math.abs(p.x) > 6.3;
}

/** Posune body hlavy: ostříhá vlasy, zvedne vousy. Počet bodů se nemění. */
function reshape(p: Vector3, look: LookName): void {
  if (look === 'fik') {
    const amount = scalp(p);
    if (amount) p.add(p.clone().sub(CENTRE).normalize().multiplyScalar(amount * (0.15 + 0.6 * noise(p, 1.35))));
    return;
  }
  const away = beyond(p);
  const cut = (height: number, amount: number) => {
    const goal = 1 + height / 9;
    if (away > goal) p.sub(CENTRE).multiplyScalar(1 + (goal / away - 1) * amount).add(CENTRE);
  };
  if (look === 'tejdy') {
    // po stranách těsně u hlavy, nahoře asi dva centimetry; vousy zvednou čelist o pár milimetrů
    cut(0.25 + 1.7 * ramp(170, 177.5, p.z), scalp(p));
    const beard = ramp(-4.5, -6.5, p.y) * ramp(155.8, 157.6, p.z) * (1 - ramp(159.8, 161.6, p.z));
    p.y -= 0.35 * beard * ramp(-8, -11, p.y);
    p.x += Math.sign(p.x) * 0.25 * beard * ramp(1.5, 4, Math.abs(p.x));
    p.z -= 0.25 * beard * (1 - ramp(157.5, 159.5, p.z));
  }
  if (look === 'stanley') {
    const bald = 1 - ramp(BALD[3] - 1.2, BALD[3] + 1.6, p.distanceTo(new Vector3().fromArray(BALD)));
    const amount = Math.max(scalp(p), ramp(173, 175.5, p.z));
    cut(0.7 - 0.6 * ramp(173, 177, p.z), amount * (1 - bald));
    cut(0.1, amount * bald);
    const chin = ramp(-8.2, -10.5, p.y) * (1 - ramp(1.8, 4.2, Math.abs(p.x))) * ramp(154.8, 157, p.z) * (1 - ramp(158.6, 159.8, p.z));
    p.y -= 0.95 * chin;
    p.z -= 0.95 * chin;
  }
}

/** Tvar hlavy pro daný vzhled; tělo zůstává společné. */
function lookGeometry(original: BufferGeometry, look: LookName): BufferGeometry {
  if (!(look in MAPS)) return original;
  const geometry = original.clone();
  const [position, normal] = [geometry.getAttribute('position'), geometry.getAttribute('normal')];
  const ear = new Float32Array(position.count);
  geometry.setAttribute('ear', new BufferAttribute(ear, 1));
  const p = new Vector3();
  const moved = new Set<number>();
  for (const { start, count, materialIndex } of geometry.groups) {
    if (materialIndex !== 1) continue;
    for (let i = start; i < start + count; i++) {
      p.fromBufferAttribute(position, i);
      if (p.z < 154) continue;
      ear[i] = +isEar(p);
      const before = p.clone();
      reshape(p, look);
      if (before.distanceToSquared(p) < 1e-8) continue;
      position.setXYZ(i, p.x, p.y, p.z);
      moved.add(i);
    }
  }
  // hladké normály posunutých bodů: průměr plošek, které se v bodě stýkají
  const sums = new Map<string, Vector3>();
  const key = (i: number) => `${position.getX(i).toFixed(2)},${position.getY(i).toFixed(2)},${position.getZ(i).toFixed(2)}`;
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (const { start, count, materialIndex } of geometry.groups) {
    if (materialIndex !== 1) continue;
    for (let i = start; i < start + count; i += 3) {
      [a, b, c].forEach((q, k) => q.fromBufferAttribute(position, i + k));
      b.sub(a);
      c.sub(a);
      const face = b.clone().cross(c);
      // plošky na rubu boltce míří dozadu, lebka kolem nich do strany
      p.copy(b).add(c).divideScalar(3).add(a);
      if (face.y > 0.41 * face.length() && Math.abs(p.x) > 6.8 && p.y > -1.2 && p.y < 1.4 && p.z > 162 && p.z < 168) ear.fill(2, i, i + 3);
      for (let k = 0; k < 3; k++) sums.set(key(i + k), (sums.get(key(i + k)) ?? new Vector3()).add(face));
    }
  }
  for (const i of moved) {
    const n = sums.get(key(i))!.clone().normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return geometry;
}

/** Úzké obdélníkové brýle v souřadnicích hlavy [cm], jeden díl; skla jsou jen slabý odlesk. */
function glasses(): Group {
  const [w, h, r] = [4.9, 3.1, 0.95];
  const outline = <T extends Path>(path: T, grow: number): T => {
    const [x, y, q] = [w / 2 + grow, h / 2 + grow, r + grow * 0.7];
    path.moveTo(-x + q, -y).lineTo(x - q, -y).quadraticCurveTo(x, -y, x, -y + q).lineTo(x, y - q).quadraticCurveTo(x, y, x - q, y).lineTo(-x + q, y).quadraticCurveTo(-x, y, -x, y - q).lineTo(-x, -y + q).quadraticCurveTo(-x, -y, -x + q, -y);
    return path;
  };
  const rim = outline(new Shape(), 0.13);
  rim.holes.push(outline(new Path(), 0));
  const solid = (g: BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g; q.clearGroups(); return q; };
  // x do strany, y dozadu, z nahoru: obrys z roviny xy se postaví a trochu ohne k uším
  const place = (g: BufferGeometry, side: number) => solid(g).applyMatrix4(new Matrix4().makeRotationX(Math.PI / 2 + 0.1).premultiply(new Matrix4().makeRotationZ(side * 0.13)).setPosition(side * 3.35, -12.35, 168.35));
  const bar = (from: Vector3, to: Vector3, tall: number, thick: number) => {
    const s = new Shape().moveTo(-thick / 2, -tall / 2).lineTo(thick / 2, -tall / 2).lineTo(thick / 2, tall / 2).lineTo(-thick / 2, tall / 2);
    const g = new ExtrudeGeometry(s, { depth: from.distanceTo(to), bevelEnabled: false, steps: 1 });
    return solid(g).applyMatrix4(new Matrix4().lookAt(to, from, new Vector3(0, 0, 1)).setPosition(from));
  };
  const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
  const frame = mergeGeometries([
    ...[-1, 1].map((s) => place(new ExtrudeGeometry(rim, { depth: 0.16, bevelEnabled: false, curveSegments: 4 }), s)),
    bar(v(-0.85, -12.75, 168.8), v(0.85, -12.75, 168.8), 0.16, 0.14),
    ...[-1, 1].flatMap((s) => [bar(v(s * 5.95, -11.95, 168.9), v(s * 7.75, -4.5, 168.7), 0.2, 0.12), bar(v(s * 7.75, -4.5, 168.7), v(s * 7.95, -0.6, 168.2), 0.22, 0.14)]),
  ]);
  const lenses = mergeGeometries([-1, 1].map((s) => place(new ShapeGeometry(outline(new Shape(), 0.02), 4), s)));
  const group = new Group();
  const frames = new Mesh(frame, new MeshStandardMaterial({ color: '#1c1b1c', roughness: 0.35, metalness: 0.6 }));
  frames.castShadow = true;
  group.add(frames, new Mesh(lenses, new MeshStandardMaterial({ color: '#e6f0f5', roughness: 0.05, transparent: true, opacity: 0.1, depthWrite: false, side: 2 })));
  return group;
}

/** Přepíná vzhled jednoho hráče. */
export class Wardrobe {
  private readonly geometry: BufferGeometry;
  private readonly original: MeshStandardMaterial;
  private readonly specs = glasses();
  private readonly heads: Partial<Record<LookName, { geometry: BufferGeometry; materials: MeshStandardMaterial[] }>> = {};
  /** Hlavy s přeloženými shadery, vymění se hned. */
  private readonly ready = new Set<LookName>();
  private wanted: LookName = 'cepa';

  constructor(private readonly mesh: SkinnedMesh, bone: Bone) {
    this.geometry = mesh.geometry;
    this.original = (mesh.material as MeshStandardMaterial[])[1];
    // brýle jsou nakreslené v klidové póze modelu; kost hlavy je z ní vezme s sebou
    const index = mesh.skeleton.bones.indexOf(bone);
    const holder = new Group();
    holder.matrixAutoUpdate = false;
    holder.matrix.multiplyMatrices(mesh.skeleton.boneInverses[index], mesh.bindMatrix);
    this.specs.visible = false;
    holder.add(this.specs);
    bone.add(holder);
  }

  private head(look: LookName) {
    const [body] = this.mesh.material as MeshStandardMaterial[];
    return (this.heads[look] ??= { geometry: lookGeometry(this.geometry, look), materials: [body, lookMaterial(this.original, look)] });
  }

  /** Připraví hlavu předem, aby se obraz při výměně nezasekl. */
  async prepare(look: LookName, compile: (object: Object3D) => Promise<void>): Promise<void> {
    if (this.ready.has(look)) return;
    const { mesh } = this;
    const { geometry, materials } = this.head(look);
    const preview = new SkinnedMesh(geometry, materials);
    preview.receiveShadow = true;
    preview.bind(mesh.skeleton, mesh.bindMatrix);
    preview.add(...this.specs.clone().children);
    await compile(preview);
    this.ready.add(look);
  }

  async wear(look: LookName, compile?: (object: Object3D) => Promise<void>): Promise<void> {
    this.wanted = look;
    if (compile && !this.ready.has(look)) {
      await this.prepare(look, compile);
      // mezitím si hráč vybral někoho jiného
      if (this.wanted !== look) return;
    }
    const { geometry, materials } = this.head(look);
    this.mesh.geometry = geometry;
    this.mesh.material = materials;
    this.specs.visible = look === 'fik';
    this.ready.add(look);
  }
}
