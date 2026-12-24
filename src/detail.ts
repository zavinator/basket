import { ImageBitmapLoader, type Texture, type WebGLRenderer } from 'three';
import { ASSETS, isPhone } from './scene';

/** Jemnější textury dostane počítač, nebo telefon s velkou pamětí, který nešetří data. */
const { deviceMemory = 0, connection } = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
export const wantsDetail = (!isPhone || deviceMemory >= 8) && !connection?.saveData;

/** Postupně nahradí textury verzemi z `assets/hi/`; samotné nahrání do grafické karty provede `postpone` ve vhodné chvíli. */
export async function loadDetail(renderer: WebGLRenderer, textures: Map<string, Texture>, postpone: (task: () => void) => void): Promise<void> {
  // dekóduje se mimo hlavní vlákno; překlopení nahrazuje texture.flipY, které se u ImageBitmap neuplatní
  const loader = new ImageBitmapLoader().setPath(`${ASSETS}hi/`);
  loader.setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  for (const [name, texture] of textures) {
    const image = await loader.loadAsync(name);
    postpone(() => {
      texture.dispose();
      texture.image = image;
      texture.needsUpdate = true;
      renderer.initTexture(texture);
    });
  }
}
