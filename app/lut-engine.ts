/**
 * 3D LUT (.cube) engine:
 * - Parses standard Adobe .cube files (17 / 33 / 65 size)
 * - Bakes procedural film & cinematic recipes into real 3D LUTs
 * - Exports any preset + custom adjustments as a standard 33x33x33 .cube file
 */

export type CurvePoint = [number, number];

export type HslShiftSpec = {
  center: number;    // Hue angle in degrees [0, 360)
  width: number;     // Gaussian sigma in degrees
  hue?: number;      // Hue delta in degrees
  sat?: number;      // Saturation multiplier (1.0 = neutral)
  val?: number;      // Luminance/value delta
};

export type LutRecipe = {
  exposure?: number; // EV stops
  masterCurve?: CurvePoint[];
  rCurve?: CurvePoint[];
  gCurve?: CurvePoint[];
  bCurve?: CurvePoint[];
  hsl?: HslShiftSpec[];
  splitTone?: {
    shadows?: [number, number, number];
    midtones?: [number, number, number];
    highlights?: [number, number, number];
  };
  vibrance?: number;
  saturation?: number;
  monochrome?: {
    weights: [number, number, number]; // R, G, B channel mix
    curve?: CurvePoint[];
    tint?: [number, number, number];   // Subtle silver-gelatin paper tint multipliers
  };
  // Default organic film texture hints (applied in WebGL shader on top of LUT)
  defaultGrain?: number;     // 0..100
  defaultHalation?: number;  // 0..100
  defaultVignette?: number;  // 0..100
};

export type Lut3D = {
  size: number;
  title: string;
  /** Float32Array of length size*size*size*3 in standard .cube order (R fastest, then G, then B) */
  data: Float32Array;
};

export type LightLeakStyle =
  | 'none'
  | 'side-orange'
  | 'dual-burn'
  | 'corner-sun'
  | 'film-burn'
  | 'dreamy-cyan-pink'
  | 'vintage-flare';

export const LIGHT_LEAK_STYLES: {
  id: LightLeakStyle;
  index: number;
  label: string;
  previewGradient: string;
}[] = [
  {
    id: 'none',
    index: 0,
    label: '無',
    previewGradient: 'linear-gradient(135deg, #1b1e24 0%, #13151a 100%)',
  },
  {
    id: 'side-orange',
    index: 1,
    label: '側邊橘紅條',
    previewGradient:
      'linear-gradient(90deg, rgba(255,78,24,0.95) 0%, rgba(255,156,52,0.58) 38%, rgba(20,22,26,0.96) 82%)',
  },
  {
    id: 'dual-burn',
    index: 2,
    label: '雙側燃燒紅',
    previewGradient:
      'linear-gradient(90deg, rgba(255,58,28,0.92) 0%, rgba(22,24,28,0.96) 50%, rgba(255,112,32,0.9) 100%)',
  },
  {
    id: 'corner-sun',
    index: 3,
    label: '斜角暖陽',
    previewGradient:
      'radial-gradient(circle at 12% 14%, rgba(255,214,120,0.96) 0%, rgba(255,134,48,0.6) 44%, rgba(20,22,26,0.96) 86%)',
  },
  {
    id: 'film-burn',
    index: 4,
    label: '片頭燒灼',
    previewGradient:
      'linear-gradient(110deg, rgba(255,232,140,0.96) 0%, rgba(255,68,18,0.92) 32%, rgba(168,18,12,0.55) 60%, rgba(18,20,24,0.96) 90%)',
  },
  {
    id: 'dreamy-cyan-pink',
    index: 5,
    label: '夢幻青粉',
    previewGradient:
      'linear-gradient(125deg, rgba(255,112,178,0.9) 0%, rgba(22,24,30,0.92) 50%, rgba(72,222,255,0.84) 100%)',
  },
  {
    id: 'vintage-flare',
    index: 6,
    label: '老相機光斑',
    previewGradient:
      'radial-gradient(circle at 26% 72%, rgba(255,196,92,0.94) 0%, rgba(255,126,52,0.45) 36%, rgba(20,22,26,0.96) 76%)',
  },
];

export type RelightShape = 'circle' | 'portrait' | 'landscape';

export type ShaderAdjustments = {
  lutIntensity: number; // 0..100
  skinProtect: number;  // 0..100
  exposure: number;     // -100..100 -> -1.8..+1.8 EV (with filmic highlight shoulder)
  brightness: number;   // -100..100 -> midtone gamma lift with highlight protection
  contrast: number;     // -100..100
  highlights: number;   // -100..100
  shadows: number;      // -100..100
  temperature: number;  // -100..100
  tint: number;         // -100..100
  saturation: number;   // -100..100
  fade: number;         // 0..100
  clarity: number;      // -50..100
  sharpen: number;      // 0..100
  hslBlueHue: number;   // -100..100
  hslBlueSat: number;   // -100..100
  hslGreenHue: number;  // -100..100
  hslGreenSat: number;  // -100..100
  hslOrangeHue: number; // -100..100
  hslOrangeSat: number; // -100..100
  hslRedHue: number;    // -100..100
  hslRedSat: number;    // -100..100
  relightEnabled: boolean;
  relightX: number;         // 0..1
  relightY: number;         // 0..1
  relightSubject: number;   // -50..100
  relightDepth: number;     // 0..100 (3D softbox sculpting & micro-contrast)
  relightBg: number;        // -60..30
  relightWarmth: number;    // 0..100 (%)
  relightSize: number;      // 15..100
  relightShape: RelightShape;
  relightFeather: number;   // 20..100
  grain: number;        // 0..100
  grainSize: number;    // 0..100 (0 = ultra-fine ISO 100, 35 = fine 35mm, 50 = ISO 400, 100 = coarse vintage)
  halation: number;     // 0..100
  halationMode: HalationMode; // 'halation' (film red glow) | 'promist' (black pro-mist diffusion)
  halationRadius: number;     // 20..100 (default 50)
  vignette: number;     // 0..100
  lightLeakStyle: LightLeakStyle;
  lightLeakIntensity: number; // 0..100
  lightLeakFlipH: boolean;
  lightLeakFlipV: boolean;
  lightLeakSeed: number;      // 0..1
  // Portrait Beauty & HD Enhance (per-photo)
  beautySlim: number;         // 0..100 (face slimming warp)
  beautyEyes: number;         // 0..100 (eye enlargement warp)
  beautySmooth: number;       // 0..100 (frequency-separation skin smoothing)
  beautyTexture: number;      // 0..100 (natural micro-pore texture retention, default 65)
  beautyBlemish: number;      // 0..100 (auto pimple/spot/freckle removal)
  beautyWrinkle: number;      // 0..100 (nasolabial fold & smile-line softening)
  beautyDarkCircle: number;   // 0..100 (under-eye tear-trough & dark circle lift)
  beautyWhiten: number;       // 0..100 (translucent skin tone evening & brightening)
  beautyRosy: number;         // 0..100 (natural rosy cheek glow)
  beautyTeeth: number;        // 0..100 (teeth whitening)
  beautyLipTint: number;      // 0..100 (natural healthy lip tint)
  beautyBrightEyes: number;   // 0..100 (brighten eyes & catchlight)
  beautyHealSpots: BeautyHealSpot[]; // interactive canvas tap-to-heal spots & wrinkle strokes
  hdEnhance: number;          // 0..100 (lightweight denoise + multi-scale clarity/HD)
};

export type BeautyHealSpot = {
  id: string;
  mode: 'spot' | 'wrinkle';
  /** Normalized 0..1 coordinates on the cropped image */
  x: number;
  y: number;
  /** Optional end point for wrinkle strokes (0..1) */
  x2?: number;
  y2?: number;
  /** Radius normalized to image short edge (e.g. 0.012..0.055) */
  radius: number;
  /** 0..1 strength */
  strength: number;
};

export type HalationMode = 'halation' | 'promist';

export const DEFAULT_SHADER_ADJUSTMENTS: ShaderAdjustments = {
  lutIntensity: 85,
  skinProtect: 0,
  exposure: 0,
  brightness: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  temperature: 0,
  tint: 0,
  saturation: 0,
  fade: 0,
  clarity: 0,
  sharpen: 0,
  hslBlueHue: 0,
  hslBlueSat: 0,
  hslGreenHue: 0,
  hslGreenSat: 0,
  hslOrangeHue: 0,
  hslOrangeSat: 0,
  hslRedHue: 0,
  hslRedSat: 0,
  relightEnabled: false,
  relightX: 0.5,
  relightY: 0.5,
  relightSubject: 35,
  relightDepth: 45,
  relightBg: -15,
  relightWarmth: 15,
  relightSize: 48,
  relightShape: 'portrait',
  relightFeather: 75,
  grain: 0,
  grainSize: 35,
  halation: 0,
  halationMode: 'halation',
  halationRadius: 50,
  vignette: 0,
  lightLeakStyle: 'none',
  lightLeakIntensity: 0,
  lightLeakFlipH: false,
  lightLeakFlipV: false,
  lightLeakSeed: 0.35,
  beautySlim: 0,
  beautyEyes: 0,
  beautySmooth: 0,
  beautyTexture: 65,
  beautyBlemish: 0,
  beautyWrinkle: 0,
  beautyDarkCircle: 0,
  beautyWhiten: 0,
  beautyRosy: 0,
  beautyTeeth: 0,
  beautyLipTint: 0,
  beautyBrightEyes: 0,
  beautyHealSpots: [],
  hdEnhance: 0,
};

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

// ---------------------------------------------------------------------------
// Monotone piecewise cubic Hermite curve (Fritsch-Carlson)
// ---------------------------------------------------------------------------

type BuiltCurve = {
  xs: number[];
  ys: number[];
  hs: number[];
  ms: number[];
};

function buildCurve(points: CurvePoint[]): BuiltCurve {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const n = xs.length;
  const hs: number[] = [];
  const deltas: number[] = [];
  for (let i = 0; i < n - 1; i += 1) {
    const h = Math.max(1e-6, xs[i + 1] - xs[i]);
    hs.push(h);
    deltas.push((ys[i + 1] - ys[i]) / h);
  }
  const ms = new Array<number>(n).fill(0);
  ms[0] = deltas[0];
  ms[n - 1] = deltas[n - 2];
  for (let i = 1; i < n - 1; i += 1) {
    if (deltas[i - 1] * deltas[i] <= 0) {
      ms[i] = 0;
    } else {
      const w1 = 2 * hs[i] + hs[i - 1];
      const w2 = hs[i] + 2 * hs[i - 1];
      ms[i] = (w1 + w2) / (w1 / deltas[i - 1] + w2 / deltas[i]);
    }
  }
  for (let i = 0; i < n - 1; i += 1) {
    if (Math.abs(deltas[i]) < 1e-12) {
      ms[i] = 0;
      ms[i + 1] = 0;
    } else {
      const a = ms[i] / deltas[i];
      const b = ms[i + 1] / deltas[i];
      const tau = a * a + b * b;
      if (tau > 9) {
        const s = 3 / Math.sqrt(tau);
        ms[i] = s * a * deltas[i];
        ms[i + 1] = s * b * deltas[i];
      }
    }
  }
  return { xs, ys, hs, ms };
}

function evalCurve(curve: BuiltCurve, x: number): number {
  const { xs, ys, hs, ms } = curve;
  const n = xs.length;
  const xc = x <= xs[0] ? xs[0] : x >= xs[n - 1] ? xs[n - 1] : x;
  let i = 0;
  while (i < n - 2 && xc > xs[i + 1]) i += 1;
  const t = (xc - xs[i]) / hs[i];
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  return clamp01(h00 * ys[i] + h10 * hs[i] * ms[i] + h01 * ys[i + 1] + h11 * hs[i] * ms[i + 1]);
}

// ---------------------------------------------------------------------------
// RGB <-> HSV helpers
// ---------------------------------------------------------------------------

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const maxc = Math.max(r, g, b);
  const minc = Math.min(r, g, b);
  const v = maxc;
  const d = maxc - minc;
  const s = maxc > 1e-7 ? d / maxc : 0;
  let h = 0;
  if (d > 1e-7) {
    if (maxc === r) h = ((g - b) / d) % 6;
    else if (maxc === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, s, v];
}

function hsvToRgb(hDeg: number, s: number, v: number): [number, number, number] {
  const h = (((hDeg % 360) + 360) % 360) / 60;
  const i = Math.floor(h) % 6;
  const f = h - Math.floor(h);
  const p = v * (1 - s);
  const q = v * (1 - s * f);
  const t = v * (1 - s * (1 - f));
  switch (i) {
    case 0: return [v, t, p];
    case 1: return [q, v, p];
    case 2: return [p, v, t];
    case 3: return [p, q, v];
    case 4: return [t, p, v];
    default: return [v, p, q];
  }
}

function hueWeight(hDeg: number, centerDeg: number, widthDeg: number): number {
  let diff = ((hDeg - centerDeg + 180) % 360 + 360) % 360 - 180;
  if (diff < -180) diff += 360;
  const ratio = diff / widthDeg;
  return Math.exp(-0.5 * ratio * ratio);
}

// ---------------------------------------------------------------------------
// Bake a LutRecipe into a 3D LUT
// ---------------------------------------------------------------------------

export function bakeRecipeToLut3D(recipe: LutRecipe, title: string, size = 17): Lut3D {
  const data = new Float32Array(size * size * size * 3);
  const masterC = recipe.masterCurve ? buildCurve(recipe.masterCurve) : null;
  const rC = recipe.rCurve ? buildCurve(recipe.rCurve) : null;
  const gC = recipe.gCurve ? buildCurve(recipe.gCurve) : null;
  const bC = recipe.bCurve ? buildCurve(recipe.bCurve) : null;
  const monoC = recipe.monochrome?.curve ? buildCurve(recipe.monochrome.curve) : null;

  const evScale = recipe.exposure ? 2 ** recipe.exposure : 1;
  const hasEv = !!recipe.exposure && Math.abs(recipe.exposure) > 1e-5;
  const hslList = recipe.hsl ?? [];
  const split = recipe.splitTone;
  const vib = recipe.vibrance ?? 0;
  const sat = recipe.saturation ?? 0;
  const mono = recipe.monochrome;

  let offset = 0;
  const inv = 1 / (size - 1);

  for (let bi = 0; bi < size; bi += 1) {
    const b0 = bi * inv;
    for (let gi = 0; gi < size; gi += 1) {
      const g0 = gi * inv;
      for (let ri = 0; ri < size; ri += 1) {
        let r = ri * inv;
        let g = g0;
        let b = b0;

        if (mono) {
          const [wr, wg, wb] = mono.weights;
          let m = clamp01(r * wr + g * wg + b * wb);
          if (hasEv) {
            let lin = Math.pow(m, 2.2) * evScale;
            if (lin > 0.85) lin = 0.85 + (1 - Math.exp(-(lin - 0.85) / 0.35)) * 0.15;
            m = Math.pow(clamp01(lin), 1 / 2.2);
          }
          if (monoC) m = evalCurve(monoC, m);
          const tint = mono.tint ?? [1, 1, 1];
          r = clamp01(m * tint[0]);
          g = clamp01(m * tint[1]);
          b = clamp01(m * tint[2]);
        } else {
          // 1. Exposure with soft highlight shoulder
          if (hasEv) {
            let rl = Math.pow(r, 2.2) * evScale;
            let gl = Math.pow(g, 2.2) * evScale;
            let bl = Math.pow(b, 2.2) * evScale;
            if (rl > 0.85) rl = 0.85 + (1 - Math.exp(-(rl - 0.85) / 0.35)) * 0.15;
            if (gl > 0.85) gl = 0.85 + (1 - Math.exp(-(gl - 0.85) / 0.35)) * 0.15;
            if (bl > 0.85) bl = 0.85 + (1 - Math.exp(-(bl - 0.85) / 0.35)) * 0.15;
            r = Math.pow(clamp01(rl), 1 / 2.2);
            g = Math.pow(clamp01(gl), 1 / 2.2);
            b = Math.pow(clamp01(bl), 1 / 2.2);
          }

          // 2. Tone curves (master + RGB)
          if (masterC) {
            r = evalCurve(masterC, r);
            g = evalCurve(masterC, g);
            b = evalCurve(masterC, b);
          }
          if (rC) r = evalCurve(rC, r);
          if (gC) g = evalCurve(gC, g);
          if (bC) b = evalCurve(bC, b);

          // 3. Selective HSL shifts
          if (hslList.length > 0) {
            let [h, s, v] = rgbToHsv(r, g, b);
            const satGate = clamp01((s - 0.04) / 0.16);
            if (satGate > 0) {
              let dh = 0;
              let ds = 1;
              let dv = 0;
              for (let k = 0; k < hslList.length; k += 1) {
                const spec = hslList[k];
                const w = hueWeight(h, spec.center, spec.width) * satGate;
                if (spec.hue) dh += spec.hue * w;
                if (spec.sat !== undefined) ds *= 1 + (spec.sat - 1) * w;
                if (spec.val) dv += spec.val * w * v;
              }
              h = (h + dh + 360) % 360;
              s = clamp01(s * ds);
              v = clamp01(v + dv);
              [r, g, b] = hsvToRgb(h, s, v);
            }
          }

          // 4. 3-way luminance-weighted split toning
          if (split) {
            const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            const wSh = Math.pow(1 - Y, 2.2);
            const wHi = Math.pow(Y, 1.8);
            const wMid = 4 * Y * (1 - Y);
            const sh = split.shadows ?? [0, 0, 0];
            const md = split.midtones ?? [0, 0, 0];
            const hi = split.highlights ?? [0, 0, 0];
            r = clamp01(r + wSh * sh[0] + wMid * md[0] + wHi * hi[0]);
            g = clamp01(g + wSh * sh[1] + wMid * md[1] + wHi * hi[1]);
            b = clamp01(b + wSh * sh[2] + wMid * md[2] + wHi * hi[2]);
          }

          // 5. Vibrance & saturation
          if (Math.abs(vib) > 1e-5 || Math.abs(sat) > 1e-5) {
            const [h, s0, v] = rgbToHsv(r, g, b);
            let s = s0;
            if (Math.abs(vib) > 1e-5) s = s + vib * (1 - s) * Math.sqrt(clamp01(s));
            if (Math.abs(sat) > 1e-5) s = s * (1 + sat);
            [r, g, b] = hsvToRgb(h, clamp01(s), v);
          }
        }

        data[offset] = r;
        data[offset + 1] = g;
        data[offset + 2] = b;
        offset += 3;
      }
    }
  }

  return { size, title, data };
}

// ---------------------------------------------------------------------------
// Identity 3D LUT & Trilinear Sampling (used for .cube export + CPU fallback)
// ---------------------------------------------------------------------------

export function createIdentityLut(size = 17): Lut3D {
  const data = new Float32Array(size * size * size * 3);
  const inv = 1 / (size - 1);
  let idx = 0;
  for (let b = 0; b < size; b += 1) {
    for (let g = 0; g < size; g += 1) {
      for (let r = 0; r < size; r += 1) {
        data[idx++] = r * inv;
        data[idx++] = g * inv;
        data[idx++] = b * inv;
      }
    }
  }
  return { size, title: 'Identity', data };
}

export function sampleLut3D(lut: Lut3D, r: number, g: number, b: number): [number, number, number] {
  const s = lut.size;
  const maxIdx = s - 1;
  const rx = clamp01(r) * maxIdx;
  const gx = clamp01(g) * maxIdx;
  const bx = clamp01(b) * maxIdx;

  const r0 = Math.floor(rx);
  const g0 = Math.floor(gx);
  const b0 = Math.floor(bx);
  const r1 = Math.min(maxIdx, r0 + 1);
  const g1 = Math.min(maxIdx, g0 + 1);
  const b1 = Math.min(maxIdx, b0 + 1);

  const fr = rx - r0;
  const fg = gx - g0;
  const fb = bx - b0;

  const d = lut.data;
  const idx = (ri: number, gi: number, bi: number) => ((bi * s + gi) * s + ri) * 3;

  const c000 = idx(r0, g0, b0);
  const c100 = idx(r1, g0, b0);
  const c010 = idx(r0, g1, b0);
  const c110 = idx(r1, g1, b0);
  const c001 = idx(r0, g0, b1);
  const c101 = idx(r1, g0, b1);
  const c011 = idx(r0, g1, b1);
  const c111 = idx(r1, g1, b1);

  const out: [number, number, number] = [0, 0, 0];
  for (let ch = 0; ch < 3; ch += 1) {
    const c00 = d[c000 + ch] * (1 - fr) + d[c100 + ch] * fr;
    const c10 = d[c010 + ch] * (1 - fr) + d[c110 + ch] * fr;
    const c01 = d[c001 + ch] * (1 - fr) + d[c101 + ch] * fr;
    const c11 = d[c011 + ch] * (1 - fr) + d[c111 + ch] * fr;
    const c0 = c00 * (1 - fg) + c10 * fg;
    const c1 = c01 * (1 - fg) + c11 * fg;
    out[ch] = c0 * (1 - fb) + c1 * fb;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Pack 3D LUT into a 2D RGBA Uint8Array strip (width = size*size, height = size)
// for universal WebGL1 & WebGL2 hardware sampling (works on iOS Safari too!)
// ---------------------------------------------------------------------------

export function packLutTo2DStrip(lut: Lut3D): { width: number; height: number; pixels: Uint8Array } {
  const s = lut.size;
  const width = s * s;
  const height = s;
  const pixels = new Uint8Array(width * height * 4);
  const d = lut.data;

  // Layout: X = bi * size + ri, Y = gi
  // Each B-slice is a size x size square laid out horizontally.
  for (let bi = 0; bi < s; bi += 1) {
    for (let gi = 0; gi < s; gi += 1) {
      for (let ri = 0; ri < s; ri += 1) {
        const srcIdx = ((bi * s + gi) * s + ri) * 3;
        const dstX = bi * s + ri;
        const dstY = gi;
        const dstIdx = (dstY * width + dstX) * 4;
        pixels[dstIdx] = Math.round(clamp01(d[srcIdx]) * 255);
        pixels[dstIdx + 1] = Math.round(clamp01(d[srcIdx + 1]) * 255);
        pixels[dstIdx + 2] = Math.round(clamp01(d[srcIdx + 2]) * 255);
        pixels[dstIdx + 3] = 255;
      }
    }
  }
  return { width, height, pixels };
}

// ---------------------------------------------------------------------------
// Parse & Export Adobe .cube files
// ---------------------------------------------------------------------------

export function parseCubeLut(content: string, fallbackTitle = 'Custom LUT'): Lut3D {
  const lines = content.split(/\r?\n/);
  let size = 0;
  let title = fallbackTitle;
  let domainMin: [number, number, number] = [0, 0, 0];
  let domainMax: [number, number, number] = [1, 1, 1];
  const values: number[] = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('TITLE')) {
      const m = line.match(/TITLE\s+"?([^"]+)"?/);
      if (m?.[1]) title = m[1].trim();
      continue;
    }
    if (line.startsWith('LUT_3D_SIZE')) {
      size = parseInt(line.split(/\s+/)[1], 10);
      continue;
    }
    if (line.startsWith('DOMAIN_MIN')) {
      const p = line.split(/\s+/).slice(1).map(Number);
      if (p.length === 3) domainMin = [p[0], p[1], p[2]];
      continue;
    }
    if (line.startsWith('DOMAIN_MAX')) {
      const p = line.split(/\s+/).slice(1).map(Number);
      if (p.length === 3) domainMax = [p[0], p[1], p[2]];
      continue;
    }
    if (/^[+-]?(\d+\.?\d*|\.\d+)/.test(line)) {
      const parts = line.split(/\s+/);
      if (parts.length >= 3) {
        const rawR = parseFloat(parts[0]);
        const rawG = parseFloat(parts[1]);
        const rawB = parseFloat(parts[2]);
        if (!Number.isFinite(rawR) || !Number.isFinite(rawG) || !Number.isFinite(rawB)) {
          throw new Error('INVALID_CUBE_FILE');
        }
        const r = (rawR - domainMin[0]) / Math.max(1e-6, domainMax[0] - domainMin[0]);
        const g = (rawG - domainMin[1]) / Math.max(1e-6, domainMax[1] - domainMin[1]);
        const b = (rawB - domainMin[2]) / Math.max(1e-6, domainMax[2] - domainMin[2]);
        values.push(clamp01(r), clamp01(g), clamp01(b));
      }
    }
  }

  if (size < 2 || size > 65 || values.length !== size * size * size * 3) {
    throw new Error('INVALID_CUBE_FILE');
  }

  return { size, title, data: new Float32Array(values) };
}

/**
 * Evaluate the same *color* adjustments as the WebGL shader on a single RGB triplet
 * (Exposure, Contrast, Highlights, Shadows, Temp, Tint, Saturation, Fade, LUT Intensity, HSL).
 * Spatial / film looks (grain, halation, vignette, light leak, beauty, clarity, sharpen) are
 * not representable in a 3D LUT and are omitted from exported .cube files.
 */
export function applyAdjustmentsToRgb(
  r0: number,
  g0: number,
  b0: number,
  lut: Lut3D,
  adj: ShaderAdjustments,
): [number, number, number] {
  let r = r0;
  let g = g0;
  let b = b0;

  const smooth = (edge0: number, edge1: number, x: number) => {
    const t = clamp01((x - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
  };
  const filmicShoulder = (x: number) =>
    x <= 0.78 ? clamp01(x) : 0.78 + 0.22 * (1 - Math.exp(-(x - 0.78) / 0.22));

  // 1. Exposure (with Filmic Highlight Shoulder above 0.78)
  const ev = (adj.exposure / 100) * 1.8;
  if (Math.abs(ev) > 1e-4) {
    const mult = 2 ** ev;
    if (ev > 0) {
      r = filmicShoulder(r * mult);
      g = filmicShoulder(g * mult);
      b = filmicShoulder(b * mult);
    } else {
      r = clamp01(r * mult);
      g = clamp01(g * mult);
      b = clamp01(b * mult);
    }
  }

  // 1b. Brightness (midtone Gamma curve with smooth highlight protection)
  const bright = (adj.brightness ?? 0) / 100;
  if (Math.abs(bright) > 1e-4) {
    const gamma = Math.exp(-bright * 0.85);
    const lr = Math.pow(Math.max(0, r), gamma);
    const lg = Math.pow(Math.max(0, g), gamma);
    const lb = Math.pow(Math.max(0, b), gamma);
    if (bright > 0) {
      const bLum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const hiProt = smooth(0.76, 1.0, bLum) * bright * 0.35;
      r = clamp01(lr + (r - lr) * hiProt);
      g = clamp01(lg + (g - lg) * hiProt);
      b = clamp01(lb + (b - lb) * hiProt);
    } else {
      r = clamp01(lr);
      g = clamp01(lg);
      b = clamp01(lb);
    }
  }

  // Temperature & Tint
  const temp = (adj.temperature / 100) * 0.16;
  const tint = (adj.tint / 100) * 0.20;
  r = clamp01(r + temp + tint * 0.45);
  g = clamp01(g - tint * 0.75);
  b = clamp01(b - temp + tint * 0.45);

  // Highlights & Enhanced Toe-Preserving Shadows
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const shAmt = adj.shadows / 100;
  if (shAmt > 0.0005) {
    const toeGuard = smooth(0.0, 0.06, lum);
    const shCurve = Math.pow(1 - lum, 2.2) * (0.25 + 0.75 * toeGuard);
    const gain = 1 + shAmt * 0.95 * shCurve;
    const lift = shAmt * 0.26 * shCurve * toeGuard;
    r = filmicShoulder(r * gain + lift);
    g = filmicShoulder(g * gain + lift);
    b = filmicShoulder(b * gain + lift);
  } else if (shAmt < -0.0005) {
    const shDelta = shAmt * 0.28 * Math.pow(1 - lum, 2.2);
    r = clamp01(r + shDelta);
    g = clamp01(g + shDelta);
    b = clamp01(b + shDelta);
  }
  const hiMask = smooth(0.32, 1.0, lum);
  const hiDelta = (adj.highlights / 100) * 0.38 * hiMask;
  if (Math.abs(hiDelta) > 1e-4) {
    r = clamp01(r + hiDelta);
    g = clamp01(g + hiDelta);
    b = clamp01(b + hiDelta);
  }

  // Contrast
  const contrast = 1 + (adj.contrast / 100) * 0.65;
  r = clamp01((r - 0.5) * contrast + 0.5);
  g = clamp01((g - 0.5) * contrast + 0.5);
  b = clamp01((b - 0.5) * contrast + 0.5);

  // 3D LUT lookup & intensity mix + Skin Protect
  const preR = r;
  const preG = g;
  const preB = b;
  const mix = clamp01(adj.lutIntensity / 100);
  if (mix > 0) {
    const [lr, lg, lb] = sampleLut3D(lut, r, g, b);
    r = r + (lr - r) * mix;
    g = g + (lg - g) * mix;
    b = b + (lb - b) * mix;
  }

  const skinProtect = clamp01((adj.skinProtect ?? 0) / 100);
  if (skinProtect > 0.001 && mix > 0) {
    const [hDeg, s, v] = rgbToHsv(preR, preG, preB);
    const h = hDeg / 360;
    let dh = Math.abs(h - 0.05);
    if (dh > 0.5) dh = 1 - dh;
    const smooth = (edge0: number, edge1: number, x: number) => {
      const t = clamp01((x - edge0) / (edge1 - edge0));
      return t * t * (3 - 2 * t);
    };
    const hueMask = 1 - smooth(0.025, 0.085, dh);
    const satMask = smooth(0.06, 0.16, s) * (1 - smooth(0.55, 0.76, s));
    const valMask = smooth(0.14, 0.28, v) * (1 - smooth(0.94, 1.0, v));
    const protect = hueMask * satMask * valMask * skinProtect * 0.85;
    if (protect > 0.0001) {
      const preLuma = 0.2126 * preR + 0.7152 * preG + 0.0722 * preB;
      const lutLuma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const ratio = lutLuma / Math.max(0.05, preLuma);
      const lumaBlend = 1 + (ratio - 1) * 0.3;
      const natR = clamp01(preR * lumaBlend);
      const natG = clamp01(preG * lumaBlend);
      const natB = clamp01(preB * lumaBlend);
      r = clamp01(r + (natR - r) * protect);
      g = clamp01(g + (natG - g) * protect);
      b = clamp01(b + (natB - b) * protect);
    }
  }

  // Saturation
  const sat = 1 + (adj.saturation / 100) * 0.9;
  if (Math.abs(sat - 1) > 1e-4) {
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    r = clamp01(y + (r - y) * sat);
    g = clamp01(y + (g - y) * sat);
    b = clamp01(y + (b - y) * sat);
  }

  // Selective 4-band HSL (Red 0°, Orange 30°, Green 115°, Blue/Aqua 205°)
  const hasHsl =
    adj.hslRedHue !== 0 ||
    adj.hslRedSat !== 0 ||
    adj.hslOrangeHue !== 0 ||
    adj.hslOrangeSat !== 0 ||
    adj.hslGreenHue !== 0 ||
    adj.hslGreenSat !== 0 ||
    adj.hslBlueHue !== 0 ||
    adj.hslBlueSat !== 0;
  if (hasHsl) {
    const [h0, s0, v] = rgbToHsv(r, g, b);
    const satGate = clamp01((s0 - 0.03) / 0.14);
    if (satGate > 0) {
      const wR = hueWeight(h0, 0, 22) * satGate;
      const wO = hueWeight(h0, 30, 24) * satGate;
      const wG = hueWeight(h0, 115, 36) * satGate;
      const wB = hueWeight(h0, 205, 36) * satGate;
      const dh =
        (adj.hslRedHue / 100) * 26 * wR +
        (adj.hslOrangeHue / 100) * 26 * wO +
        (adj.hslGreenHue / 100) * 32 * wG +
        (adj.hslBlueHue / 100) * 32 * wB;
      const ds =
        1 +
        (adj.hslRedSat / 100) * 0.75 * wR +
        (adj.hslOrangeSat / 100) * 0.75 * wO +
        (adj.hslGreenSat / 100) * 0.75 * wG +
        (adj.hslBlueSat / 100) * 0.75 * wB;
      const nextH = ((h0 + dh) % 360 + 360) % 360;
      const nextS = clamp01(s0 * Math.max(0, ds));
      [r, g, b] = hsvToRgb(nextH, nextS, v);
    }
  }

  // Matte Fade
  const fade = clamp01(adj.fade / 100) * 0.14;
  if (fade > 0) {
    r = clamp01(fade + r * (1 - fade * 0.65));
    g = clamp01(fade + g * (1 - fade * 0.65));
    b = clamp01(fade + b * (1 - fade * 0.65));
  }

  return [r, g, b];
}

export function exportCubeLutString(lut: Lut3D, adj: ShaderAdjustments, title: string, size = 33): string {
  const lines: string[] = [
    `TITLE "${title}"`,
    'DOMAIN_MIN 0.0 0.0 0.0',
    'DOMAIN_MAX 1.0 1.0 1.0',
    `LUT_3D_SIZE ${size}`,
    '',
  ];
  const inv = 1 / (size - 1);
  for (let bi = 0; bi < size; bi += 1) {
    const b0 = bi * inv;
    for (let gi = 0; gi < size; gi += 1) {
      const g0 = gi * inv;
      for (let ri = 0; ri < size; ri += 1) {
        const r0 = ri * inv;
        const [r, g, b] = applyAdjustmentsToRgb(r0, g0, b0, lut, adj);
        lines.push(`${r.toFixed(6)} ${g.toFixed(6)} ${b.toFixed(6)}`);
      }
    }
  }
  return lines.join('\n') + '\n';
}
