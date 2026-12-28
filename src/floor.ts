import {
  HalfFloatType, LinearFilter, LinearMipmapLinearFilter, MathUtils, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry,
  RepeatWrapping, Vector3, type BufferGeometry, type Scene, type Texture, type WebGLRenderer,
} from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { LIGHT_MAIN, LIGHT_PARS, lighting } from './lamps';
import { HALL, MIDDLE, TRIBUNE } from './physics/constants';

const PLANK_TILE = 2.4;
const CORNERS = [HALL.left, HALL.right].flatMap((x) => [HALL.backZ, HALL.frontZ].map((z) => new Vector3(x, 0, z)));
/** O kolik víc obrazu, než zabírá podlaha, se zrcadlí; odraz je svisle rozmazaný (podíl výšky). */
const SPILL = 0.08;

/**
 * Lakovaná palubovka. Odraz haly, hráče i míče se kreslí skutečným zrcadlovým pohledem,
 * rozmaže se podle drsnosti laku a do materiálu vstupuje místo mapy okolí, takže jeho
 * sílu určuje stejný Fresnelův zákon jako u ostatních materiálů.
 */
export class Floor {
  readonly mesh: Mesh;
  /** Body, které podlahu zblízka stíní: míč a obě chodidla (xyz) s poloměrem (w v shaderu). */
  readonly blockers = [new Vector3(0, -9, 0), new Vector3(0, -9, 0), new Vector3(0, -9, 0)];
  private readonly mirror = new Reflector(new PlaneGeometry(1, 1), { clipBias: 0.001, multisample: 4 });
  private readonly toLocal = new Matrix4();
  /** Kamera, která vidí jen tu část obrazu, kde je podlaha. */
  private readonly eye = new PerspectiveCamera();
  private readonly crop = new Matrix4();
  private readonly uniforms = {
    reflection: { value: null as Texture | null },
    reflectionMatrix: { value: new Matrix4() },
    planks: { value: null as Texture | null },
    emblem: { value: null as Texture | null },
    blockers: { value: this.blockers },
  };

  constructor(geometry: BufferGeometry, paint: Texture, emblem: Texture, planks: Texture, bakedScale: number, blurSteps: number) {
    planks.wrapS = planks.wrapT = RepeatWrapping;
    planks.anisotropy = 8;
    this.uniforms.planks.value = planks;
    this.uniforms.emblem.value = emblem;

    this.mirror.rotation.x = -Math.PI / 2;
    this.mirror.updateMatrixWorld();
    this.toLocal.copy(this.mirror.matrixWorld).invert();
    const { texture } = this.mirror.getRenderTarget();
    texture.type = HalfFloatType;
    texture.generateMipmaps = true;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    this.uniforms.reflection.value = texture;

    // barevná mapa je jen polovina hřiště, druhá je její zrcadlový obraz; prkna si počítají souřadnice v metrech
    const position = geometry.getAttribute('position');
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i,
        (position.getX(i) - HALL.left) / (TRIBUNE.x - HALL.left),
        Math.abs(position.getZ(i) - MIDDLE) / (MIDDLE - HALL.backZ));
    }
    const material = new MeshStandardMaterial({ map: paint, roughness: 0.16 });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms, lighting);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>${LIGHT_PARS}\nvarying vec3 vPlace;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>${LIGHT_MAIN}\nvPlace = position;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vLight;
          varying vec3 vPlace;
          uniform sampler2D reflection;
          uniform sampler2D planks;
          uniform sampler2D emblem;
          uniform mat4 reflectionMatrix;
          uniform vec3 blockers[3];
          float plankHeight(vec2 at) {
            vec3 p = texture2D(planks, at / ${PLANK_TILE.toFixed(1)}).rgb;
            return p.r * 0.5 + p.b;
          }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          // znak ve středovém kruhu není souměrný, proto má vlastní obrázek; čte se od tribuny
          vec4 badge = texture2D(emblem, 0.5 - vec2(vPlace.z - ${MIDDLE.toFixed(3)}, vPlace.x) / 3.6);
          diffuseColor.rgb = mix(diffuseColor.rgb, badge.rgb, badge.a);
          vec3 plank = texture2D(planks, vPlace.xz / ${PLANK_TILE.toFixed(1)}).rgb;
          // zelené moření zvýrazňuje kresbu dřeva víc než oranžové
          float stain = smoothstep(0.0, 0.08, diffuseColor.b - diffuseColor.r);
          float grain = (plank.r - 0.5) * mix(0.9, 1.7, stain) + (plank.g - 0.5) * 0.16;
          diffuseColor.rgb *= 0.86 * max(0.0, 1.0 + grain) * mix(0.72, 1.0, plank.b);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness + (plank.r - 0.5) * 0.1;')
        .replace('#include <lights_fragment_maps>', `
          // reliéf kresby a spár z rozdílu výšek sousedních bodů, v dálce ho vyhladí mipmapy
          const float e = 0.0025;
          vec2 slope = vec2(
            plankHeight(vPlace.xz + vec2(e, 0.0)) - plankHeight(vPlace.xz - vec2(e, 0.0)),
            plankHeight(vPlace.xz + vec2(0.0, e)) - plankHeight(vPlace.xz - vec2(0.0, e)));
          float open = 1.0;
          for (int i = 0; i < 3; i++) {
            vec3 toBlocker = blockers[i] - vPlace;
            float d = max(length(toBlocker), 0.12);
            float size = i == 0 ? 0.121 : 0.1;
            open *= 1.0 - clamp(max(toBlocker.y, 0.0) / d * size * size / (d * d), 0.0, 0.85);
          }
          irradiance = vLight * ${bakedScale.toFixed(3)} * open * clamp(1.0 - dot(slope, vec2(0.25, 0.35)), 0.6, 1.3);
          vec4 mirrored = reflectionMatrix * vec4(vPlace, 1.0);
          vec2 at = mirrored.xy / mirrored.w;
          // každé prkno leží nepatrně jinak, odraz se na spárách sotva znatelně láme
          at += vec2(plank.g - 0.5, 0.0) * 0.0005 + slope * vec2(0.003, 0.012);
          vec3 seen = vec3(0.0);
          float total = 0.0;
          for (int i = -${blurSteps}; i <= ${blurSteps}; i++) {
            float w = exp(-float(i * i) * 0.25);
            // ostrý odraz hladkého laku a jeho svisle roztažený opar
            seen += w * 0.6 * textureLod(reflection, at + vec2(0.0, float(i) * 0.003), 0.9).rgb;
            seen += w * 0.4 * min(textureLod(reflection, at + vec2(0.0, float(i) * ${(0.048 / blurSteps).toFixed(4)}), 2.6).rgb, vec3(24.0));
            total += w;
          }
          // silná vrstva laku odráží víc než holé dřevo
          // pod ostrým úhlem by zrcadlení přebilo barvu parket, na fotkách haly zůstává sytá
          float graze = 1.0 - saturate(dot(geometryNormal, geometryViewDir));
          radiance = seen / total * mix(2.0, 0.75, smoothstep(0.6, 0.95, graze));`)
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular = vec3(0.0);');
    };
    this.mesh = new Mesh(geometry, material);
    this.mesh.receiveShadow = true;
  }

  /** Vyhlazení hran v odrazu; po změně je odraz prázdný. */
  set samples(count: number) {
    const target = this.mirror.getRenderTarget();
    if (target.samples === count) return;
    target.samples = count;
    target.dispose();
  }

  resize(width: number, height: number): void {
    this.mirror.getRenderTarget().setSize(Math.round(width), Math.round(height));
  }

  /** Překreslí odraz; volá se před každým snímkem. */
  reflect(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): void {
    camera.updateMatrixWorld();
    const { eye, crop } = this;
    const target = this.mirror.getRenderTarget();
    // zrcadlí se jen spodek obrazu po nejvzdálenější roh podlahy, nad ním by odraz nikdo neviděl
    let top = -1;
    for (const corner of CORNERS) {
      const at = corner.clone().applyMatrix4(camera.matrixWorldInverse);
      if (at.z < -camera.near) top = Math.max(top, at.applyMatrix4(camera.projectionMatrix).y);
    }
    const rows = MathUtils.clamp(Math.ceil(((top + 1) / 2 + SPILL) * target.height), 1, target.height);
    const share = rows / target.height;
    target.viewport.set(0, 0, target.width, rows);
    target.scissor.copy(target.viewport);
    target.scissorTest = true;
    eye.matrixWorld.copy(camera.matrixWorld);
    eye.far = camera.far;
    eye.projectionMatrix.multiplyMatrices(crop.set(1, 0, 0, 0, 0, 1 / share, 0, 1 / share - 1, 0, 0, 1, 0, 0, 0, 0, 1), camera.projectionMatrix);
    this.mesh.visible = false;
    this.mirror.onBeforeRender(renderer, scene, eye, this.mirror.geometry, this.mesh.material as MeshStandardMaterial, null!);
    this.mesh.visible = true;
    const matrix = (this.mirror.material as unknown as { uniforms: { textureMatrix: { value: Matrix4 } } }).uniforms.textureMatrix.value;
    this.uniforms.reflectionMatrix.value.multiplyMatrices(matrix, this.toLocal).premultiply(crop.makeScale(1, share, 1));
  }
}
