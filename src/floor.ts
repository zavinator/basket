import {
  HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, RepeatWrapping,
  Vector3, type BufferGeometry, type Camera, type Scene, type Texture, type WebGLRenderer,
} from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { HALL, TRIBUNE } from './physics/constants';

const PLANK_TILE = 2.4;

/**
 * Lakovaná palubovka. Odraz haly, hráče i míče se kreslí skutečným zrcadlovým pohledem,
 * rozmaže se podle drsnosti laku a do materiálu vstupuje místo mapy okolí, takže jeho
 * sílu určuje stejný Fresnelův zákon jako u ostatních materiálů.
 */
export class Floor {
  readonly mesh: Mesh;
  /** Body, které podlahu zblízka stíní: míč a obě chodidla (xyz) s poloměrem (w v shaderu). */
  readonly blockers = [new Vector3(0, -9, 0), new Vector3(0, -9, 0), new Vector3(0, -9, 0)];
  private readonly mirror = new Reflector(new PlaneGeometry(1, 1), { clipBias: 0.001, multisample: 0 });
  private readonly toLocal = new Matrix4();
  private readonly uniforms = {
    reflection: { value: null as Texture | null },
    reflectionMatrix: { value: new Matrix4() },
    planks: { value: null as Texture | null },
    blockers: { value: this.blockers },
  };

  constructor(geometry: BufferGeometry, paint: Texture, planks: Texture, bakedScale: number) {
    planks.wrapS = planks.wrapT = RepeatWrapping;
    planks.anisotropy = 8;
    this.uniforms.planks.value = planks;

    this.mirror.rotation.x = -Math.PI / 2;
    this.mirror.updateMatrixWorld();
    this.toLocal.copy(this.mirror.matrixWorld).invert();
    const { texture } = this.mirror.getRenderTarget();
    texture.type = HalfFloatType;
    texture.generateMipmaps = true;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    this.uniforms.reflection.value = texture;

    // UV barevné mapy pokrývají celou podlahu, prkna si počítají souřadnice v metrech
    const position = geometry.getAttribute('position');
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i,
        (position.getX(i) - HALL.left) / (TRIBUNE.x - HALL.left),
        1 - (position.getZ(i) - HALL.backZ) / (HALL.frontZ - HALL.backZ));
    }
    const material = new MeshStandardMaterial({ map: paint, roughness: 0.16 });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 light;\nvarying vec3 vLight;\nvarying vec3 vPlace;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLight = light;\nvPlace = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vLight;
          varying vec3 vPlace;
          uniform sampler2D reflection;
          uniform sampler2D planks;
          uniform mat4 reflectionMatrix;
          uniform vec3 blockers[3];`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec3 plank = texture2D(planks, vPlace.xz / ${PLANK_TILE.toFixed(1)}).rgb;
          // zelené moření zvýrazňuje kresbu dřeva víc než oranžové
          float stain = smoothstep(0.0, 0.08, diffuseColor.b - diffuseColor.r);
          float grain = (plank.r - 0.5) * mix(0.9, 1.7, stain) + (plank.g - 0.5) * 0.16;
          diffuseColor.rgb *= max(0.0, 1.0 + grain) * mix(0.72, 1.0, plank.b);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness + (plank.r - 0.5) * 0.1;')
        .replace('#include <lights_fragment_maps>', `
          float open = 1.0;
          for (int i = 0; i < 3; i++) {
            vec3 toBlocker = blockers[i] - vPlace;
            float d = max(length(toBlocker), 0.12);
            float size = i == 0 ? 0.121 : 0.1;
            open *= 1.0 - clamp(max(toBlocker.y, 0.0) / d * size * size / (d * d), 0.0, 0.85);
          }
          irradiance = vLight * ${bakedScale.toFixed(3)} * open;
          vec4 mirrored = reflectionMatrix * vec4(vPlace, 1.0);
          vec2 at = mirrored.xy / mirrored.w;
          // každé prkno leží nepatrně jinak, odraz se na spárách láme
          at += (plank.rg - 0.5) * vec2(0.004, 0.012);
          vec3 seen = vec3(0.0);
          float total = 0.0;
          for (int i = -3; i <= 3; i++) {
            float w = exp(-float(i * i) * 0.25);
            seen += w * min(textureLod(reflection, at + vec2(0.0, float(i) * 0.014), 2.4).rgb, vec3(24.0));
            total += w;
          }
          // silná vrstva laku odráží víc než holé dřevo
          radiance = seen / total * 1.6;`)
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular = vec3(0.0);');
    };
    this.mesh = new Mesh(geometry, material);
    this.mesh.receiveShadow = true;
  }

  resize(width: number, height: number): void {
    this.mirror.getRenderTarget().setSize(Math.round(width), Math.round(height));
  }

  /** Překreslí odraz; volá se před každým snímkem. */
  reflect(renderer: WebGLRenderer, scene: Scene, camera: Camera): void {
    camera.updateMatrixWorld();
    this.mesh.visible = false;
    this.mirror.onBeforeRender(renderer, scene, camera, this.mirror.geometry, this.mesh.material as MeshStandardMaterial, null!);
    this.mesh.visible = true;
    const matrix = (this.mirror.material as unknown as { uniforms: { textureMatrix: { value: Matrix4 } } }).uniforms.textureMatrix.value;
    this.uniforms.reflectionMatrix.value.multiplyMatrices(matrix, this.toLocal);
  }
}
