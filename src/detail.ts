import { ImageBitmapLoader, type Texture, type WebGLRenderer } from 'three';
import { assetUrl, isPhone } from './scene';

/** Jemnější textury dostane počítač, který nešetří data. Na telefonu nejsou poznat a zabraly by 180 MB grafické paměti navíc. */
const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
export const wantsDetail = !isPhone && !connection?.saveData;

/** Postupně nahradí textury verzemi z `assets/hi/`; samotné nahrání do grafické karty provede `postpone` ve vhodné chvíli. */
export async function loadDetail(renderer: WebGLRenderer, textures: Map<string, Texture>, postpone: (task: () => void) => void): Promise<void> {
  // dekóduje se mimo hlavní vlákno; překlopení nahrazuje texture.flipY, které se u ImageBitmap neuplatní
  const loader = new ImageBitmapLoader();
  loader.setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  for (const [name, texture] of textures) {
    const image = await loader.loadAsync(assetUrl(`hi/${name}`));
    postpone(() => {
      texture.dispose();
      texture.image = image;
      texture.needsUpdate = true;
      renderer.initTexture(texture);
    });
  }
}
