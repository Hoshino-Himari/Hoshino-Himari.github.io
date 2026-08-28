import type { ColorGrade, FilterPreset, FilterRecipe, HslColor } from './filters';

export type AdjustmentState = {
  filterId: string;
  intensity: number;
  exposure: number;
  contrast: number;
  saturation: number;
  temperature: number;
  fade: number;
};

export type ImageResource = {
  source: CanvasImageSource;
  width: number;
  height: number;
};

export type ImageResources = {
  original: ImageResource;
  preview: ImageResource;
  thumbnail: ImageResource;
};

export type RenderOptions = {
  bloomMaxEdge?: number;
  shouldCancel?: () => boolean;
  yieldEveryRows?: number;
};

export const DEFAULT_ADJUSTMENTS: AdjustmentState = {
  filterId: 'natural-clean',
  intensity: 0,
  exposure: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  fade: 0,
};

type Hsl = { h: number; s: number; l: number };
type Rgb = [number, number, number];

const CHANNEL_HUES: Record<HslColor, number> = {
  red: 0,
  orange: 30,
  yellow: 60,
  green: 120,
  aqua: 180,
  blue: 220,
  purple: 280,
  magenta: 320,
};

const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
const clamp01 = (value: number) => clamp(value, 0, 1);
const lerp = (from: number, to: number, amount: number) => from + (to - from) * amount;
const smoothstep = (edge0: number, edge1: number, value: number) => {
  const t = clamp01((value - edge0) / Math.max(0.0001, edge1 - edge0));
  return t * t * (3 - 2 * t);
};
const wrap01 = (value: number) => ((value % 1) + 1) % 1;
const hueDistance = (a: number, b: number) => Math.abs(((a - b + 0.5) % 1 + 1) % 1 - 0.5);

const bloomSurfaceCache = new WeakMap<HTMLCanvasElement, { small: HTMLCanvasElement; blurred: HTMLCanvasElement }>();

function createScaledResource(source: CanvasImageSource, sourceWidth: number, sourceHeight: number, maxEdge: number): ImageResource {
  const scale = Math.min(1, maxEdge / Math.max(sourceWidth, sourceHeight));
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('CANVAS_UNAVAILABLE');
  context.drawImage(source, 0, 0, width, height);
  return { source: canvas, width, height };
}

export function createImageResources(source: CanvasImageSource, width: number, height: number): ImageResources {
  const safeWidth = Math.max(1, Math.round(width));
  const safeHeight = Math.max(1, Math.round(height));
  return {
    original: { source, width: safeWidth, height: safeHeight },
    preview: createScaledResource(source, safeWidth, safeHeight, 800),
    thumbnail: createScaledResource(source, safeWidth, safeHeight, 260),
  };
}

function rgbToHsl(r: number, g: number, b: number): Hsl {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  const delta = max - min;
  if (delta < 0.000001) return { h: 0, s: 0, l: lightness };
  const saturation = delta / (1 - Math.abs(2 * lightness - 1));
  let hue = 0;
  if (max === r) hue = ((g - b) / delta) % 6;
  else if (max === g) hue = (b - r) / delta + 2;
  else hue = (r - g) / delta + 4;
  return { h: wrap01(hue / 6), s: clamp01(saturation), l: clamp01(lightness) };
}

function hslToRgb(hue: number, saturation: number, lightness: number): Rgb {
  const h = wrap01(hue);
  const s = clamp01(saturation);
  const l = clamp01(lightness);
  if (s < 0.000001) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hueToRgb = (t: number) => {
    const wrapped = wrap01(t);
    if (wrapped < 1 / 6) return p + (q - p) * 6 * wrapped;
    if (wrapped < 1 / 2) return q;
    if (wrapped < 2 / 3) return p + (q - p) * (2 / 3 - wrapped) * 6;
    return p;
  };
  return [hueToRgb(h + 1 / 3), hueToRgb(h), hueToRgb(h - 1 / 3)];
}

function blendHue(from: number, to: number, amount: number) {
  const delta = ((to - from + 0.5) % 1 + 1) % 1 - 0.5;
  return wrap01(from + delta * clamp01(amount));
}

function hashNoise(x: number, y: number, seed: number) {
  let value = Math.imul((x | 0) + (seed | 0), 0x45d9f3b);
  value ^= Math.imul((y | 0) + Math.imul(seed | 0, 31), 0x27d4eb2d);
  value = Math.imul(value ^ (value >>> 16), 0x85ebca6b);
  return (((value ^ (value >>> 13)) >>> 0) / 0x100000000) - 0.5;
}

function stringSeed(value: string) {
  let seed = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    seed ^= value.charCodeAt(index);
    seed = Math.imul(seed, 16777619);
  }
  return seed | 0;
}

function toneCurve(value: number, curve: FilterRecipe['curve']) {
  const amount = clamp(curve.amount / 100, -1, 1);
  const toe = clamp01(curve.toe);
  const shoulder = clamp01(curve.shoulder);
  let result = 0.5 + (value - 0.5) * (1 + amount * 0.72);
  result += (1 - smoothstep(0, 0.58, result)) * toe * 0.07;
  const highMask = smoothstep(0.42, 1, result);
  result = lerp(result, 0.92 + (result - 0.92) / (1 + shoulder * 4), shoulder * highMask * 0.6);
  return result;
}

function applyGrade(hsl: Hsl, grade: ColorGrade, influence: number) {
  const amount = clamp01(influence);
  const hueAmount = clamp01(Math.abs(grade.saturation) / 100 * amount * 1.7);
  const targetHue = wrap01(grade.hue / 360);
  hsl.h = blendHue(hsl.h, targetHue, hueAmount);
  hsl.s = clamp01(hsl.s + (grade.saturation / 100) * amount * (0.32 + (1 - hsl.s) * 0.28));
  hsl.l = clamp01(hsl.l + (grade.luminance / 100) * amount * 0.08);
}

function applyColorGrading(hsl: Hsl, luminance: number, grading: FilterRecipe['grading'], mix: number) {
  const strength = clamp01((grading.strength / 100) * mix);
  if (strength <= 0) return;
  const balance = clamp(grading.balance / 100, -1, 1);
  const blending = clamp01(grading.blending / 100);
  const shadowEnd = lerp(0.54, 0.7, blending);
  const highlightStart = lerp(0.46, 0.3, blending);
  const shadowMask = (1 - smoothstep(0.06, shadowEnd, luminance)) * (1 - balance * 0.22);
  const highlightMask = smoothstep(highlightStart, 0.94, luminance) * (1 + balance * 0.22);
  const midtoneMask = smoothstep(0.1, 0.42 + blending * 0.1, luminance)
    * (1 - smoothstep(0.58 - blending * 0.1, 0.96, luminance));
  applyGrade(hsl, grading.shadows, shadowMask * strength);
  applyGrade(hsl, grading.midtones, midtoneMask * strength);
  applyGrade(hsl, grading.highlights, highlightMask * strength);
}

function skinMask(hsl: Hsl) {
  const hueWeight = 1 - clamp(hueDistance(hsl.h, 20 / 360) / (34 / 360), 0, 1);
  const saturationWeight = smoothstep(0.12, 0.42, hsl.s) * (1 - smoothstep(0.84, 1, hsl.s));
  const lightnessWeight = smoothstep(0.12, 0.28, hsl.l) * (1 - smoothstep(0.88, 0.98, hsl.l));
  return hueWeight * saturationWeight * lightnessWeight;
}

function applyLuminanceHighlightRollOff(rgb: Rgb, amount: number): Rgb {
  const rollOff = clamp01(amount);
  if (rollOff <= 0) return rgb;
  const luminance = rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
  if (luminance <= 0.76) return rgb;
  const compressed = 0.76 + (luminance - 0.76) / (1 + rollOff * 3.5);
  const transition = smoothstep(0.58, 0.86, clamp01(luminance));
  const targetLuminance = lerp(luminance, compressed, transition);
  const ratio = targetLuminance / Math.max(luminance, 0.000001);
  return [rgb[0] * ratio, rgb[1] * ratio, rgb[2] * ratio];
}

function applyBloom(canvas: HTMLCanvasElement, bloom: FilterRecipe['bloom'], mix: number, maxEdge = 640, shouldCancel?: () => boolean): boolean {
  const amount = clamp((bloom.amount * mix) / 100, 0, 0.2);
  if (amount <= 0) return true;
  const width = canvas.width;
  const height = canvas.height;
  const scale = Math.min(1, Math.max(1, maxEdge) / Math.max(width, height));
  const smallWidth = Math.max(1, Math.round(width * scale));
  const smallHeight = Math.max(1, Math.round(height * scale));
  try {
    let surfaces = bloomSurfaceCache.get(canvas);
    if (!surfaces) {
      surfaces = { small: document.createElement('canvas'), blurred: document.createElement('canvas') };
      bloomSurfaceCache.set(canvas, surfaces);
    }
    const { small, blurred } = surfaces;
    if (small.width !== smallWidth) small.width = smallWidth;
    if (small.height !== smallHeight) small.height = smallHeight;
    if (blurred.width !== smallWidth) blurred.width = smallWidth;
    if (blurred.height !== smallHeight) blurred.height = smallHeight;
    const smallContext = small.getContext('2d', { willReadFrequently: true });
    if (!smallContext) return true;
    smallContext.drawImage(canvas, 0, 0, smallWidth, smallHeight);
    const bright = smallContext.getImageData(0, 0, smallWidth, smallHeight);
    const brightPixels = bright.data;
    const threshold = clamp01(bloom.threshold);
    for (let index = 0; index < brightPixels.length; index += 4) {
      if (shouldCancel?.() && index % 16384 === 0) return false;
      const alpha = brightPixels[index + 3] / 255;
      const luminance = (brightPixels[index] * 0.2126 + brightPixels[index + 1] * 0.7152 + brightPixels[index + 2] * 0.0722) / 255;
      const mask = smoothstep(threshold - 0.13, threshold + 0.13, luminance) * alpha;
      brightPixels[index] = Math.round(brightPixels[index] * mask);
      brightPixels[index + 1] = Math.round(brightPixels[index + 1] * mask);
      brightPixels[index + 2] = Math.round(brightPixels[index + 2] * mask);
      brightPixels[index + 3] = Math.round(255 * mask);
    }
    smallContext.putImageData(bright, 0, 0);
    const blurredContext = blurred.getContext('2d', { willReadFrequently: true });
    if (!blurredContext) return true;
    blurredContext.clearRect(0, 0, smallWidth, smallHeight);
    const radius = Math.max(1, Math.min(28, bloom.radius * scale));
    blurredContext.filter = `blur(${radius}px)`;
    blurredContext.drawImage(small, 0, 0);
    blurredContext.filter = 'none';
    const blurredPixels = blurredContext.getImageData(0, 0, smallWidth, smallHeight).data;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return true;
    const output = context.getImageData(0, 0, width, height);
    const pixels = output.data;
    for (let y = 0; y < height; y += 1) {
      if (shouldCancel?.() && y % 16 === 0) return false;
      const smallY = Math.min(smallHeight - 1, Math.floor(y * scale));
      for (let x = 0; x < width; x += 1) {
        const index = (y * width + x) * 4;
        const smallIndex = (smallY * smallWidth + Math.min(smallWidth - 1, Math.floor(x * scale))) * 4;
        const alpha = pixels[index + 3] / 255;
        if (alpha <= 0) continue;
        const bloomAlpha = (blurredPixels[smallIndex + 3] / 255) * amount;
        pixels[index] = Math.round((1 - (1 - pixels[index] / 255) * (1 - (blurredPixels[smallIndex] / 255) * bloomAlpha)) * 255);
        pixels[index + 1] = Math.round((1 - (1 - pixels[index + 1] / 255) * (1 - (blurredPixels[smallIndex + 1] / 255) * bloomAlpha)) * 255);
        pixels[index + 2] = Math.round((1 - (1 - pixels[index + 2] / 255) * (1 - (blurredPixels[smallIndex + 2] / 255) * bloomAlpha)) * 255);
      }
    }
    context.putImageData(output, 0, 0);
    return true;
  } catch {
    // Bloom is an enhancement. If a constrained browser cannot allocate its
    // temporary canvases, keep the already-rendered base image usable.
    return true;
  }
}

type RenderHslChannel = { center: number; hue: number; saturation: number; luminance: number };
type RenderJob = {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  data: ImageData;
  pixels: Uint8ClampedArray;
  width: number;
  height: number;
  scale: number;
  preset: FilterPreset;
  recipe: FilterRecipe;
  intensity: number;
  exposureScale: number;
  contrastScale: number;
  temperature: number;
  tint: number;
  saturationFactor: number;
  vibrance: number;
  fade: number;
  monoAmount: number;
  sourceSeed: number;
  centerX: number;
  centerY: number;
  maxDistance: number;
  vignetteAmount: number;
  grainAmount: number;
  grainSize: number;
  rollOff: number;
  shadowLift: number;
  effectiveCurve: FilterRecipe['curve'];
  hslChannels: RenderHslChannel[];
};

function beginRender(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  canvas: HTMLCanvasElement,
  preset: FilterPreset,
  adjustments: AdjustmentState,
  maxEdge: number,
): RenderJob | null {
  const safeSourceWidth = Math.max(1, sourceWidth);
  const safeSourceHeight = Math.max(1, sourceHeight);
  const scale = Math.min(1, maxEdge / Math.max(safeSourceWidth, safeSourceHeight));
  const width = Math.max(1, Math.round(safeSourceWidth * scale));
  const height = Math.max(1, Math.round(safeSourceHeight * scale));
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('CANVAS_UNAVAILABLE');
  context.clearRect(0, 0, width, height);
  context.drawImage(source, 0, 0, width, height);

  const intensity = clamp(adjustments.intensity / 100, 0, 1);
  const hasManualChanges = adjustments.exposure !== 0 || adjustments.contrast !== 0 || adjustments.saturation !== 0 || adjustments.temperature !== 0 || adjustments.fade !== 0;
  if (intensity <= 0 && !hasManualChanges) return null;

  const recipe = preset.recipe;
  const data = context.getImageData(0, 0, width, height);
  const pixels = data.data;
  const exposureStops = clamp(recipe.exposure * intensity + (adjustments.exposure / 100) * 1.3, -2.4, 2.4);
  const exposureScale = 2 ** exposureStops;
  const contrastScale = 1 + clamp((recipe.contrast * intensity + adjustments.contrast) / 100, -0.9, 1.5);
  const temperature = clamp((recipe.temperature * intensity + adjustments.temperature) / 100, -1, 1);
  const tint = clamp((recipe.tint * intensity) / 100, -1, 1);
  const saturationFactor = 1 + clamp((recipe.saturation * intensity + adjustments.saturation) / 100, -0.96, 1.4);
  const vibrance = clamp((recipe.vibrance * intensity) / 100, -1, 1);
  const fade = clamp((recipe.fade * intensity + adjustments.fade) / 100, 0, 1);
  const monoAmount = clamp((recipe.monochrome / 100) * intensity, 0, 1);
  const sourceSeed = stringSeed(preset.id) + (recipe.grain.seed | 0);
  const centerX = width / 2;
  const centerY = height / 2;
  const maxDistance = Math.sqrt(centerX * centerX + centerY * centerY) || 1;
  const vignetteAmount = clamp((recipe.vignette.amount * intensity) / 100, 0, 0.42);
  const grainAmount = clamp((recipe.grain.amount * intensity) / 100, 0, 0.5) * 0.12;
  const grainSize = Math.max(1, recipe.grain.size);
  const rollOff = clamp01(recipe.highlightRollOff * intensity);
  const shadowLift = clamp01(recipe.shadowLift) * intensity;
  const effectiveCurve: FilterRecipe['curve'] = {
    amount: recipe.curve.amount * intensity,
    toe: recipe.curve.toe * intensity,
    shoulder: recipe.curve.shoulder * intensity,
  };
  const hslChannels = (Object.entries(recipe.hsl) as [HslColor, FilterRecipe['hsl'][HslColor]][])
    .filter(([, channel]) => channel.hue !== 0 || channel.saturation !== 0 || channel.luminance !== 0)
    .map(([color, channel]) => ({
      center: CHANNEL_HUES[color] / 360,
      hue: channel.hue / 360,
      saturation: channel.saturation / 100,
      luminance: channel.luminance / 100,
    }));
  return {
    canvas, context, data, pixels, width, height, scale, preset, recipe, intensity,
    exposureScale, contrastScale, temperature, tint, saturationFactor, vibrance, fade,
    monoAmount, sourceSeed, centerX, centerY, maxDistance, vignetteAmount, grainAmount,
    grainSize, rollOff, shadowLift, effectiveCurve, hslChannels,
  };
}

function processPixel(job: RenderJob, x: number, y: number) {
  const { pixels, width, recipe, intensity, exposureScale, contrastScale, temperature, tint, saturationFactor, vibrance, fade, monoAmount, centerX, centerY, maxDistance, vignetteAmount, rollOff, shadowLift, effectiveCurve, hslChannels } = job;
  const index = (y * width + x) * 4;
  const alpha = pixels[index + 3];
  const original: Rgb = [pixels[index] / 255, pixels[index + 1] / 255, pixels[index + 2] / 255];
  const originalHsl = rgbToHsl(original[0], original[1], original[2]);
  let r = original[0] * exposureScale;
  let g = original[1] * exposureScale;
  let b = original[2] * exposureScale;

  r *= 1 + temperature * 0.14;
  g *= 1 - Math.abs(temperature) * 0.025 - tint * 0.075;
  b *= 1 - temperature * 0.14;
  r *= 1 + tint * 0.045;
  b *= 1 + tint * 0.045;

  let luminance = clamp01(r * 0.2126 + g * 0.7152 + b * 0.0722);
  const shadowMask = 1 - smoothstep(0.08, 0.62, luminance);
  const highlightMask = smoothstep(0.38, 0.95, luminance);
  const whiteMask = smoothstep(0.72, 1, luminance);
  const blackMask = 1 - smoothstep(0, 0.34, luminance);
  const shadowChange = (recipe.shadows * intensity / 100) * 0.2;
  const highlightChange = (recipe.highlights * intensity / 100) * 0.16;
  const whiteChange = (recipe.whites * intensity / 100) * 0.12;
  const blackChange = (recipe.blacks * intensity / 100) * 0.11;
  const lift = shadowMask * shadowLift * 0.08;
  r += shadowChange * shadowMask + highlightChange * highlightMask + whiteChange * whiteMask + blackChange * blackMask + lift;
  g += shadowChange * shadowMask + highlightChange * highlightMask + whiteChange * whiteMask + blackChange * blackMask + lift;
  b += shadowChange * shadowMask + highlightChange * highlightMask + whiteChange * whiteMask + blackChange * blackMask + lift;

  r = (r - 0.5) * contrastScale + 0.5;
  g = (g - 0.5) * contrastScale + 0.5;
  b = (b - 0.5) * contrastScale + 0.5;
  r = toneCurve(r, effectiveCurve);
  g = toneCurve(g, effectiveCurve);
  b = toneCurve(b, effectiveCurve);

  // Compress highlights as one luminance-preserving operation before the
  // first destructive RGB clamp used by HSL conversion. This keeps bright
  // hues from shifting when a preset roll-off is blended in.
  [r, g, b] = applyLuminanceHighlightRollOff([r, g, b], rollOff);
  const hsl = rgbToHsl(clamp01(r), clamp01(g), clamp01(b));
  hsl.s = clamp01(hsl.s * saturationFactor + vibrance * (1 - hsl.s) * 0.72);
  const sourceHue = hsl.h;
  let hueDelta = 0;
  let saturationDelta = 0;
  let luminanceDelta = 0;
  for (const channel of hslChannels) {
    const weight = Math.exp(-((hueDistance(sourceHue, channel.center) ** 2) / (2 * (0.078 ** 2))));
    hueDelta += channel.hue * weight * intensity;
    saturationDelta += channel.saturation * weight * intensity;
    luminanceDelta += channel.luminance * weight * intensity;
  }
  hsl.h = wrap01(sourceHue + hueDelta);
  hsl.s = clamp01(hsl.s + saturationDelta);
  hsl.l = clamp01(hsl.l + luminanceDelta);
  luminance = clamp01(hsl.l);
  applyColorGrading(hsl, luminance, recipe.grading, intensity);
  const skinAmount = monoAmount > 0 ? 0 : skinMask(originalHsl) * clamp01(recipe.skinProtection) * intensity * 0.55;
  if (skinAmount > 0) {
    hsl.h = blendHue(hsl.h, originalHsl.h, skinAmount);
    hsl.s = lerp(hsl.s, originalHsl.s, skinAmount * 0.72);
  }
  [r, g, b] = hslToRgb(hsl.h, hsl.s, hsl.l);

  if (monoAmount > 0) {
    const gray = r * 0.2126 + g * 0.7152 + b * 0.0722;
    r = lerp(r, gray, monoAmount);
    g = lerp(g, gray, monoAmount);
    b = lerp(b, gray, monoAmount);
  }

  const fadeContrast = 1 - fade * 0.38;
  r = (r - 0.5) * fadeContrast + 0.5;
  g = (g - 0.5) * fadeContrast + 0.5;
  b = (b - 0.5) * fadeContrast + 0.5;
  const fadedLuminance = clamp01(r * 0.2126 + g * 0.7152 + b * 0.0722);
  const fadeLift = (1 - fadedLuminance) * fade * 0.08;
  r += fadeLift;
  g += fadeLift;
  b += fadeLift;

  if (vignetteAmount > 0) {
    const distance = Math.sqrt((x - centerX) ** 2 + (y - centerY) ** 2) / maxDistance;
    const edge = smoothstep(recipe.vignette.midpoint, recipe.vignette.midpoint + recipe.vignette.feather, distance);
    const shade = 1 - edge * vignetteAmount;
    r *= shade;
    g *= shade;
    b *= shade;
  }

  // The base pass intentionally omits grain. Bloom can then soften only
  // bright pixels, while the deterministic grain is added afterwards.
  pixels[index] = Math.round(clamp01(r) * 255);
  pixels[index + 1] = Math.round(clamp01(g) * 255);
  pixels[index + 2] = Math.round(clamp01(b) * 255);
  pixels[index + 3] = alpha;
}

function finishRender(job: RenderJob, options: RenderOptions): boolean {
  const { canvas, context, data, width, height, recipe, intensity, grainAmount, monoAmount, scale, grainSize, sourceSeed } = job;
  const hasBloom = recipe.bloom.amount * intensity > 0;
  const hasPostProcessing = grainAmount > 0 || monoAmount === 1;
  context.putImageData(data, 0, 0);
  if (hasBloom && !applyBloom(canvas, recipe.bloom, intensity, options.bloomMaxEdge ?? 640, options.shouldCancel)) return false;
  if (options.shouldCancel?.()) return false;
  if (!hasPostProcessing) return true;

  const finalData = hasBloom ? context.getImageData(0, 0, width, height) : data;
  const finalPixels = finalData.data;
  for (let y = 0; y < height; y += 1) {
    if (options.shouldCancel?.() && y % 16 === 0) return false;
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      const sourceX = Math.floor(x / Math.max(scale, 0.0001));
      const sourceY = Math.floor(y / Math.max(scale, 0.0001));
      if (grainAmount > 0 && finalPixels[index + 3] > 0) {
        const coarseX = Math.floor(sourceX / grainSize);
        const coarseY = Math.floor(sourceY / grainSize);
        const coarse = hashNoise(coarseX, coarseY, sourceSeed);
        const fine = hashNoise(sourceX, sourceY, sourceSeed + 97);
        const noise = (coarse * clamp01(recipe.grain.roughness) + fine * (1 - clamp01(recipe.grain.roughness))) * grainAmount;
        finalPixels[index] = Math.round(clamp(finalPixels[index] / 255 + noise, 0, 1) * 255);
        finalPixels[index + 1] = Math.round(clamp(finalPixels[index + 1] / 255 + noise, 0, 1) * 255);
        finalPixels[index + 2] = Math.round(clamp(finalPixels[index + 2] / 255 + noise, 0, 1) * 255);
      }
      if (monoAmount === 1) {
        const gray = Math.round(clamp((finalPixels[index] * 0.2126 + finalPixels[index + 1] * 0.7152 + finalPixels[index + 2] * 0.0722) / 255, 0, 1) * 255);
        finalPixels[index] = gray;
        finalPixels[index + 1] = gray;
        finalPixels[index + 2] = gray;
      }
    }
  }
  context.putImageData(finalData, 0, 0);
  return true;
}

function yieldToBrowser() {
  return new Promise<void>((resolve) => setTimeout(resolve, 0));
}

async function renderJob(job: RenderJob, options: RenderOptions): Promise<boolean> {
  const rowsPerChunk = Math.max(0, Math.floor(options.yieldEveryRows ?? 0));
  for (let y = 0; y < job.height; y += 1) {
    for (let x = 0; x < job.width; x += 1) processPixel(job, x, y);
    if (options.shouldCancel?.()) return false;
    if (rowsPerChunk > 0 && (y + 1) % rowsPerChunk === 0 && y + 1 < job.height) await yieldToBrowser();
  }
  return finishRender(job, options);
}

export function renderFiltered(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  canvas: HTMLCanvasElement,
  preset: FilterPreset,
  adjustments: AdjustmentState,
  maxEdge = 800,
  options: RenderOptions = {},
) {
  const job = beginRender(source, sourceWidth, sourceHeight, canvas, preset, adjustments, maxEdge);
  if (!job) return;
  // With no row yields this async function executes synchronously, preserving
  // the existing export API while sharing the exact preview pipeline.
  void renderJob(job, options);
}

export function renderFilteredAsync(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  canvas: HTMLCanvasElement,
  preset: FilterPreset,
  adjustments: AdjustmentState,
  maxEdge = 800,
  options: RenderOptions = {},
): Promise<boolean> {
  const job = beginRender(source, sourceWidth, sourceHeight, canvas, preset, adjustments, maxEdge);
  if (!job) return Promise.resolve(true);
  return renderJob(job, { ...options, yieldEveryRows: options.yieldEveryRows ?? 12 });
}

export async function loadImageFile(file: File) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  return { bitmap, width: bitmap.width, height: bitmap.height };
}

export function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality = 0.92) {
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('EXPORT_FAILED'))), type, quality));
}
