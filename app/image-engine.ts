import type { FilterPreset } from './filters';
export type AdjustmentState = { filterId: string; intensity: number; exposure: number; contrast: number; saturation: number; temperature: number; fade: number };
export const DEFAULT_ADJUSTMENTS: AdjustmentState = { filterId: 'skin', intensity: 0, exposure: 0, contrast: 0, saturation: 0, temperature: 0, fade: 0 };

export function renderFiltered(source: CanvasImageSource, sourceWidth: number, sourceHeight: number, canvas: HTMLCanvasElement, preset: FilterPreset, adjustments: AdjustmentState, maxEdge = 1400) {
  const scale = Math.min(1, maxEdge / Math.max(sourceWidth, sourceHeight));
  const width = Math.max(1, Math.round(sourceWidth * scale)); const height = Math.max(1, Math.round(sourceHeight * scale));
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true }); if (!ctx) throw new Error('CANVAS_UNAVAILABLE');
  ctx.clearRect(0, 0, width, height); ctx.drawImage(source, 0, 0, width, height);
  if (adjustments.intensity === 0 && adjustments.exposure === 0 && adjustments.contrast === 0 && adjustments.saturation === 0 && adjustments.temperature === 0 && adjustments.fade === 0) return;
  const data = ctx.getImageData(0, 0, width, height); const pixels = data.data; const mix = adjustments.intensity / 100; const recipe = preset.recipe;
  const brightness = (recipe.brightness * mix + adjustments.exposure * .65) * 2.55;
  const contrastValue = recipe.contrast * mix + adjustments.contrast; const contrast = (259 * (contrastValue + 255)) / (255 * (259 - contrastValue));
  const saturation = 1 + (recipe.saturation * mix + adjustments.saturation) / 100; const temperature = (recipe.temperature * mix + adjustments.temperature) * .72; const tint = recipe.tint * mix * .55;
  const fade = Math.max(0, recipe.fade * mix + adjustments.fade) / 100; const mono = recipe.monochrome && mix > 0 ? 1 : 0; const vignette = recipe.vignette * mix / 100; const grain = recipe.grain * mix;
  const cx = width / 2, cy = height / 2, maxDistance = Math.sqrt(cx * cx + cy * cy);
  for (let i = 0; i < pixels.length; i += 4) {
    let r = pixels[i], g = pixels[i + 1], b = pixels[i + 2]; const a = pixels[i + 3];
    r = contrast * (r - 128) + 128 + brightness + temperature + tint; g = contrast * (g - 128) + 128 + brightness - tint * .35; b = contrast * (b - 128) + 128 + brightness - temperature + tint;
    const l = r * .2126 + g * .7152 + b * .0722; r = l + (r - l) * saturation; g = l + (g - l) * saturation; b = l + (b - l) * saturation;
    if (mono > 0) { r = l; g = l; b = l; }
    const castStrength = (recipe.castStrength || 0) * mix;
    if (castStrength > 0) {
      const cast = l < 128 ? recipe.shadowCast : recipe.highlightCast;
      if (cast) { r = r * (1 - castStrength) + cast[0] * castStrength; g = g * (1 - castStrength) + cast[1] * castStrength; b = b * (1 - castStrength) + cast[2] * castStrength; }
    }
    r = r * (1 - fade) + (r < 128 ? 30 : 225) * fade; g = g * (1 - fade) + (g < 128 ? 28 : 222) * fade; b = b * (1 - fade) + (b < 128 ? 26 : 218) * fade;
    if (vignette > 0) { const px = i / 4, x = px % width, y = Math.floor(px / width), d = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2) / maxDistance; const shade = 1 - Math.max(0, d - .42) * vignette * 1.5; r *= shade; g *= shade; b *= shade; }
    if (recipe.glow && l > 150) { const glow = recipe.glow * mix * ((l - 150) / 105); r += glow; g += glow; b += glow; }
    if (grain > 0) { const noise = (Math.random() - .5) * grain; r += noise; g += noise; b += noise; }
    // Keep monochrome presets truly neutral after fade, vignette, glow and grain.
    if (mono > 0) { const gray = r * .2126 + g * .7152 + b * .0722; r = gray; g = gray; b = gray; }
    pixels[i] = Math.max(0, Math.min(255, r)); pixels[i + 1] = Math.max(0, Math.min(255, g)); pixels[i + 2] = Math.max(0, Math.min(255, b)); pixels[i + 3] = a;
  }
  ctx.putImageData(data, 0, 0);
}
export async function loadImageFile(file: File) { const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }); return { bitmap, width: bitmap.width, height: bitmap.height }; }
export function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality = .92) { return new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('EXPORT_FAILED')), type, quality)); }
