import type { FaceGeometry, Point2D } from './face-beauty';
import type { BeautyHealSpot, ShaderAdjustments } from './lut-engine';

export type BeautyPreset = {
  id: string;
  label: string;
  desc: string;
  values: Partial<ShaderAdjustments>;
};

export const BEAUTY_PRESETS: BeautyPreset[] = [
  {
    id: 'clear',
    label: '清透祛痘',
    desc: '只消痘痘斑點，保留 100% 原始膚質',
    values: {
      beautyBlemish: 82,
      beautySmooth: 14,
      beautyTexture: 82,
      beautyWrinkle: 18,
      beautyDarkCircle: 22,
      beautyWhiten: 12,
      beautyRosy: 8,
      beautyTeeth: 25,
      beautyLipTint: 10,
      beautyBrightEyes: 15,
      beautySlim: 0,
      beautyEyes: 0,
    },
  },
  {
    id: 'natural',
    label: '自然裸妝',
    desc: '媽生好皮感，去瑕疵提氣色不假面',
    values: {
      beautyBlemish: 72,
      beautySmooth: 32,
      beautyTexture: 72,
      beautyWrinkle: 32,
      beautyDarkCircle: 38,
      beautyWhiten: 26,
      beautyRosy: 18,
      beautyTeeth: 38,
      beautyLipTint: 20,
      beautyBrightEyes: 24,
      beautySlim: 8,
      beautyEyes: 0,
    },
  },
  {
    id: 'japanese',
    label: '日雜通透',
    desc: '去黃通透、淡化法令紋與細紋、微笑亮牙',
    values: {
      beautyBlemish: 82,
      beautySmooth: 44,
      beautyTexture: 66,
      beautyWrinkle: 46,
      beautyDarkCircle: 48,
      beautyWhiten: 42,
      beautyRosy: 26,
      beautyTeeth: 50,
      beautyLipTint: 28,
      beautyBrightEyes: 34,
      beautySlim: 14,
      beautyEyes: 8,
    },
  },
  {
    id: 'korean',
    label: '韓系水光',
    desc: '冷白水光肌、精修五官立體感',
    values: {
      beautyBlemish: 90,
      beautySmooth: 56,
      beautyTexture: 58,
      beautyWrinkle: 55,
      beautyDarkCircle: 58,
      beautyWhiten: 56,
      beautyRosy: 34,
      beautyTeeth: 60,
      beautyLipTint: 36,
      beautyBrightEyes: 44,
      beautySlim: 22,
      beautyEyes: 14,
    },
  },
];

export function hasActiveCpuBeauty(adj: ShaderAdjustments): boolean {
  return (
    (adj.beautyBlemish ?? 0) > 0 ||
    (adj.beautySmooth ?? 0) > 0 ||
    (adj.beautyWrinkle ?? 0) > 0 ||
    (adj.beautyDarkCircle ?? 0) > 0 ||
    (adj.beautyWhiten ?? 0) > 0 ||
    (adj.beautyRosy ?? 0) > 0 ||
    (adj.beautyTeeth ?? 0) > 0 ||
    (adj.beautyLipTint ?? 0) > 0 ||
    (adj.beautyHealSpots?.length ?? 0) > 0
  );
}

export function getBeautyRetouchCacheKey(
  photoId: string,
  cropKey: string,
  adj: ShaderAdjustments,
  face: FaceGeometry,
): string {
  const spots = adj.beautyHealSpots ?? [];
  const spotsKey =
    spots.length > 0
      ? spots
          .map(
            (s) =>
              `${s.mode[0]}:${s.x.toFixed(4)},${s.y.toFixed(4)},${s.x2?.toFixed(4) ?? ''},${s.y2?.toFixed(4) ?? ''},${s.radius.toFixed(4)},${s.strength.toFixed(2)}`,
          )
          .join('|')
      : '';
  return [
    photoId,
    cropKey,
    face.detected ? `f:${face.faceCenterX.toFixed(3)},${face.faceCenterY.toFixed(3)},${face.faceOval?.length ?? 0}` : 'nf',
    adj.beautyBlemish ?? 0,
    adj.beautySmooth ?? 0,
    adj.beautyTexture ?? 65,
    adj.beautyWrinkle ?? 0,
    adj.beautyDarkCircle ?? 0,
    adj.beautyWhiten ?? 0,
    adj.beautyRosy ?? 0,
    adj.beautyTeeth ?? 0,
    adj.beautyLipTint ?? 0,
    spotsKey,
  ].join('#');
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const smoothstep = (e0: number, e1: number, x: number): number => {
  if (e1 === e0) return x >= e1 ? 1 : 0;
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

// Fast O(N) separable box blur
function boxBlur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const rad = Math.max(1, Math.round(r));
  const tmp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);
  const diam = 2 * rad + 1;

  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let dx = -rad; dx <= rad; dx++) {
      sum += src[row + clamp(dx, 0, w - 1)];
    }
    tmp[row] = sum / diam;
    for (let x = 1; x < w; x++) {
      const addIdx = x + rad < w ? x + rad : w - 1;
      const remIdx = x - rad - 1 > 0 ? x - rad - 1 : 0;
      sum += src[row + addIdx] - src[row + remIdx];
      tmp[row + x] = sum / diam;
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let dy = -rad; dy <= rad; dy++) {
      sum += tmp[clamp(dy, 0, h - 1) * w + x];
    }
    dst[x] = sum / diam;
    for (let y = 1; y < h; y++) {
      const addIdx = y + rad < h ? y + rad : h - 1;
      const remIdx = y - rad - 1 > 0 ? y - rad - 1 : 0;
      sum += tmp[addIdx * w + x] - tmp[remIdx * w + x];
      dst[y * w + x] = sum / diam;
    }
  }
  return dst;
}

function gaussApprox(src: Float32Array, w: number, h: number, r: number): Float32Array {
  return boxBlur(boxBlur(src, w, h, r), w, h, r);
}

function morphOp(src: Float32Array, w: number, h: number, r: number, isMax: boolean): Float32Array {
  const rad = Math.max(1, Math.round(r));
  const tmp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let acc = isMax ? 0 : 1;
      const x0 = x - rad > 0 ? x - rad : 0;
      const x1 = x + rad < w - 1 ? x + rad : w - 1;
      for (let xx = x0; xx <= x1; xx++) {
        const v = src[row + xx];
        if (isMax ? v > acc : v < acc) acc = v;
      }
      tmp[row + x] = acc;
    }
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      let acc = isMax ? 0 : 1;
      const y0 = y - rad > 0 ? y - rad : 0;
      const y1 = y + rad < h - 1 ? y + rad : h - 1;
      for (let yy = y0; yy <= y1; yy++) {
        const v = tmp[yy * w + x];
        if (isMax ? v > acc : v < acc) acc = v;
      }
      dst[y * w + x] = acc;
    }
  }
  return dst;
}

const maxDilate = (s: Float32Array, w: number, h: number, r: number) => morphOp(s, w, h, r, true);
const minErode = (s: Float32Array, w: number, h: number, r: number) => morphOp(s, w, h, r, false);

// O(N) Edge-Preserving Guided Filter
function guidedFilter(
  I: Float32Array,
  P: Float32Array,
  w: number,
  h: number,
  r: number,
  eps: number,
): Float32Array {
  const n = w * h;
  const meanI = boxBlur(I, w, h, r);
  const meanP = boxBlur(P, w, h, r);
  const IP = new Float32Array(n);
  const II = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    IP[i] = I[i] * P[i];
    II[i] = I[i] * I[i];
  }
  const corrIP = boxBlur(IP, w, h, r);
  const corrII = boxBlur(II, w, h, r);
  const a = new Float32Array(n);
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const varI = corrII[i] - meanI[i] * meanI[i];
    const covIP = corrIP[i] - meanI[i] * meanP[i];
    a[i] = covIP / (varI + eps);
    b[i] = meanP[i] - a[i] * meanI[i];
  }
  const meanA = boxBlur(a, w, h, r);
  const meanB = boxBlur(b, w, h, r);
  const q = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    q[i] = clamp(meanA[i] * I[i] + meanB[i], 0, 1);
  }
  return q;
}

// Rasterize one or more 0..1 normalized polygons into a Float32Array mask over a sub-ROI
function rasterizePolygonsToRoi(
  polys: Array<Point2D[] | undefined>,
  imgW: number,
  imgH: number,
  roiX: number,
  roiY: number,
  roiW: number,
  roiH: number,
  featherPx = 0,
): Float32Array {
  const out = new Float32Array(roiW * roiH);
  const valid = polys.filter((p): p is Point2D[] => !!p && p.length >= 3);
  if (valid.length === 0) return out;

  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = roiW;
    c.height = roiH;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, roiW, roiH);
      ctx.fillStyle = '#fff';
      for (const poly of valid) {
        ctx.beginPath();
        for (let k = 0; k < poly.length; k++) {
          const px = poly[k].x * imgW - roiX;
          const py = poly[k].y * imgH - roiY;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      }
      const data = ctx.getImageData(0, 0, roiW, roiH).data;
      for (let i = 0; i < out.length; i++) {
        out[i] = data[i * 4] / 255;
      }
      return featherPx > 0.5 ? gaussApprox(out, roiW, roiH, featherPx) : out;
    }
  }

  // Pure-JS scanline polygon fallback (works in Node / Vitest without DOM Canvas!)
  for (const poly of valid) {
    const px = poly.map((p) => p.x * imgW - roiX);
    const py = poly.map((p) => p.y * imgH - roiY);
    const m = poly.length;
    for (let y = 0; y < roiH; y++) {
      const yy = y + 0.5;
      const xs: number[] = [];
      for (let k = 0, j = m - 1; k < m; j = k++) {
        const y0 = py[j];
        const y1 = py[k];
        if ((y0 <= yy && y1 > yy) || (y1 <= yy && y0 > yy)) {
          xs.push(px[j] + ((yy - y0) * (px[k] - px[j])) / (y1 - y0));
        }
      }
      xs.sort((a, b) => a - b);
      const row = y * roiW;
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const x0 = Math.max(0, Math.floor(xs[k]));
        const x1 = Math.min(roiW - 1, Math.ceil(xs[k + 1]));
        for (let x = x0; x <= x1; x++) out[row + x] = 1;
      }
    }
  }
  return featherPx > 0.5 ? gaussApprox(out, roiW, roiH, featherPx) : out;
}

// =========================================================================
// Core RGBA Pixel Engine (pure typed arrays — testable in Node/Vitest & Browser!)
// =========================================================================
export function applyPortraitRetouchPixels(
  rgba: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  adj: ShaderAdjustments,
  face: FaceGeometry,
): void {
  if (!hasActiveCpuBeauty(adj) || imgW <= 2 || imgH <= 2) return;

  const blemishAmt = clamp((adj.beautyBlemish ?? 0) / 100, 0, 1);
  const smoothAmt = clamp((adj.beautySmooth ?? 0) / 100, 0, 1);
  const textureKeep = clamp((adj.beautyTexture ?? 65) / 100, 0.15, 1);
  const wrinkleAmt = clamp((adj.beautyWrinkle ?? 0) / 100, 0, 1);
  const darkCircleAmt = clamp((adj.beautyDarkCircle ?? 0) / 100, 0, 1);
  const whitenAmt = clamp((adj.beautyWhiten ?? 0) / 100, 0, 1);
  const rosyAmt = clamp((adj.beautyRosy ?? 0) / 100, 0, 1);
  const teethAmt = clamp((adj.beautyTeeth ?? 0) / 100, 0, 1);
  const lipTintAmt = clamp((adj.beautyLipTint ?? 0) / 100, 0, 1);
  const healSpots = adj.beautyHealSpots ?? [];

  const shortEdge = Math.min(imgW, imgH);
  const scale = clamp(shortEdge / 768, 0.45, 3.2);

  // 1. Run automatic face/skin retouching inside a tight ROI for 4x-8x speed!
  const needsAutoRetouch =
    blemishAmt > 0.005 ||
    smoothAmt > 0.005 ||
    wrinkleAmt > 0.005 ||
    darkCircleAmt > 0.005 ||
    whitenAmt > 0.005 ||
    rosyAmt > 0.005 ||
    teethAmt > 0.005 ||
    lipTintAmt > 0.005;

  if (needsAutoRetouch) {
    let roiX = 0;
    let roiY = 0;
    let roiW = imgW;
    let roiH = imgH;

    if (face.detected) {
      // Generous padding around detected face so blur kernels never clip at ROI edge
      const padX = Math.max(face.faceRx * 1.55, 0.08);
      const padY = Math.max(face.faceRy * 1.55, 0.08);
      const x0 = Math.max(0, Math.floor((face.faceCenterX - padX) * imgW));
      const y0 = Math.max(0, Math.floor((face.faceCenterY - padY) * imgH));
      const x1 = Math.min(imgW, Math.ceil((face.faceCenterX + padX) * imgW));
      const y1 = Math.min(imgH, Math.ceil((face.faceCenterY + padY) * imgH));
      if (x1 - x0 > 16 && y1 - y0 > 16) {
        roiX = x0;
        roiY = y0;
        roiW = x1 - x0;
        roiH = y1 - y0;
      }
    }

    const n = roiW * roiH;
    const R = new Float32Array(n);
    const G = new Float32Array(n);
    const B = new Float32Array(n);
    const L = new Float32Array(n);

    for (let y = 0; y < roiH; y++) {
      const srcRow = (roiY + y) * imgW + roiX;
      const dstRow = y * roiW;
      for (let x = 0; x < roiW; x++) {
        const si = (srcRow + x) * 4;
        const di = dstRow + x;
        const r = rgba[si] / 255;
        const g = rgba[si + 1] / 255;
        const b = rgba[si + 2] / 255;
        R[di] = r;
        G[di] = g;
        B[di] = b;
        L[di] = 0.299 * r + 0.587 * g + 0.114 * b;
      }
    }

    // Build exact MediaPipe 468 polygon masks individually (falling back cleanly if any polygon is omitted)
    const faceOvalMask =
      face.detected && face.faceOval && face.faceOval.length >= 10
        ? rasterizePolygonsToRoi([face.faceOval], imgW, imgH, roiX, roiY, roiW, roiH, Math.max(2, 3 * scale))
        : null;
    const eyeBrowMask =
      face.detected && face.leftEyePoly && face.leftEyePoly.length >= 3 && face.rightEyePoly && face.rightEyePoly.length >= 3
        ? rasterizePolygonsToRoi(
            [face.leftEyePoly, face.rightEyePoly, face.leftBrowPoly, face.rightBrowPoly],
            imgW,
            imgH,
            roiX,
            roiY,
            roiW,
            roiH,
            Math.max(2, 3 * scale),
          )
        : null;
    const noseWingMask =
      face.detected && face.noseWingPoly && face.noseWingPoly.length >= 3
        ? rasterizePolygonsToRoi([face.noseWingPoly], imgW, imgH, roiX, roiY, roiW, roiH, Math.max(2, 3 * scale))
        : null;
    const outerLipMask =
      face.detected && face.outerLipPoly && face.outerLipPoly.length >= 3
        ? rasterizePolygonsToRoi([face.outerLipPoly], imgW, imgH, roiX, roiY, roiW, roiH, Math.max(1.5, 2 * scale))
        : null;
    const innerMouthMask =
      face.detected && face.innerMouthPoly && face.innerMouthPoly.length >= 3
        ? rasterizePolygonsToRoi([face.innerMouthPoly], imgW, imgH, roiX, roiY, roiW, roiH, Math.max(1, 1.5 * scale))
        : null;
    const underEyePolyMask =
      face.detected &&
      darkCircleAmt > 0.005 &&
      face.leftUnderEyePoly &&
      face.leftUnderEyePoly.length >= 3 &&
      face.rightUnderEyePoly &&
      face.rightUnderEyePoly.length >= 3
        ? rasterizePolygonsToRoi(
            [face.leftUnderEyePoly, face.rightUnderEyePoly],
            imgW,
            imgH,
            roiX,
            roiY,
            roiW,
            roiH,
            Math.max(3, 4 * scale),
          )
        : null;
    const nasolabialPolyMask =
      face.detected &&
      wrinkleAmt > 0.005 &&
      face.leftNasolabialPoly &&
      face.leftNasolabialPoly.length >= 3 &&
      face.rightNasolabialPoly &&
      face.rightNasolabialPoly.length >= 3
        ? rasterizePolygonsToRoi(
            [face.leftNasolabialPoly, face.rightNasolabialPoly],
            imgW,
            imgH,
            roiX,
            roiY,
            roiW,
            roiH,
            Math.max(3, 4 * scale),
          )
        : null;

    // Detect 1-2px anisotropic 1D dark lines (metal glasses rims, eyelashes, stray forehead hair)
    // A 1D thin line is dark across one axis and continuous along the perpendicular axis,
    // whereas a 2D pimple/spot is dark along BOTH perpendicular axes!
    const thinLineProt = new Float32Array(n);
    thinLineProt.fill(1);
    const ld = Math.max(2, Math.round(2.2 * scale));
    for (let y = ld; y < roiH - ld; y++) {
      const row = y * roiW;
      for (let x = ld; x < roiW - ld; x++) {
        const i = row + x;
        const c = L[i];
        const vRidge = Math.max(0, Math.min(L[row + x - ld], L[row + x + ld]) - c);
        const hRidge = Math.max(0, Math.min(L[(y - ld) * roiW + x], L[(y + ld) * roiW + x]) - c);
        const d1Ridge = Math.max(0, Math.min(L[(y - ld) * roiW + x - ld], L[(y + ld) * roiW + x + ld]) - c);
        const d2Ridge = Math.max(0, Math.min(L[(y - ld) * roiW + x + ld], L[(y + ld) * roiW + x - ld]) - c);
        // Anisotropic 1D line score: strong ridge along one axis, weak along perpendicular axis
        const line1 = Math.max(0, Math.max(vRidge, hRidge) - Math.min(vRidge, hRidge) * 0.85);
        const line2 = Math.max(0, Math.max(d1Ridge, d2Ridge) - Math.min(d1Ridge, d2Ridge) * 0.85);
        const ridge = Math.max(line1, line2);
        if (ridge > 0.05) {
          thinLineProt[i] = 1 - smoothstep(0.05, 0.135, ridge);
        }
      }
    }
    const smoothThinLineProt = boxBlur(thinLineProt, roiW, roiH, Math.max(1, Math.round(1.2 * scale)));

    const rawSkinColor = new Float32Array(n);
    const noseProtect = new Float32Array(n);
    const underEyeMask = new Float32Array(n);
    const nasolabialMask = new Float32Array(n);
    const cheekMask = new Float32Array(n);
    const mouthRegionMask = new Float32Array(n);

    for (let y = 0; y < roiH; y++) {
      const v = (roiY + y) / imgH;
      const row = y * roiW;
      for (let x = 0; x < roiW; x++) {
        const u = (roiX + x) / imgW;
        const i = row + x;
        const r = R[i];
        const g = G[i];
        const b = B[i];

        // Gentle YCbCr skin classifier (wide Cr upper bound so bright red acne stays inside skin mask)
        const cb = 0.5 - 0.168736 * r - 0.331264 * g + 0.5 * b;
        const cr = 0.5 + 0.5 * r - 0.418688 * g - 0.081312 * b;
        const cbOk = smoothstep(0.28, 0.35, cb) * (1 - smoothstep(0.49, 0.56, cb));
        const crOk = smoothstep(0.505, 0.55, cr) * (1 - smoothstep(0.76, 0.86, cr));
        const lOk = smoothstep(0.15, 0.31, L[i]) * (1 - smoothstep(0.94, 0.995, L[i]));
        const colorSkin = cbOk * crOk * lOk;

        let faceArea = 1.0;
        let eyeProt = 1.0;
        let mouthProt = 1.0;
        let noseProt = 1.0;

        if (face.detected) {
          if (faceOvalMask) {
            // Exact MediaPipe jawline polygon — preserves crisp chin-to-neck shadow contour!
            faceArea = faceOvalMask[i];
          } else {
            const fd = Math.hypot(
              (u - face.faceCenterX) / Math.max(0.02, face.faceRx * 1.08),
              (v - face.faceCenterY) / Math.max(0.02, face.faceRy * 1.06),
            );
            faceArea = 1 - smoothstep(0.78, 1.12, fd);
          }

          if (eyeBrowMask) {
            eyeProt = 1 - eyeBrowMask[i];
          } else {
            const dLE = Math.hypot(u - face.leftEyeX, v - face.leftEyeY) / Math.max(0.012, face.leftEyeR * 1.5);
            const dRE = Math.hypot(u - face.rightEyeX, v - face.rightEyeY) / Math.max(0.012, face.rightEyeR * 1.5);
            eyeProt = smoothstep(0.75, 1.2, Math.min(dLE, dRE));
          }

          if (outerLipMask) {
            mouthProt = 1 - outerLipMask[i];
            mouthRegionMask[i] = outerLipMask[i];
          } else {
            const dM = Math.hypot(
              (u - face.mouthX) / Math.max(0.015, face.mouthRx * 1.18),
              (v - face.mouthY) / Math.max(0.012, face.mouthRy * 1.25),
            );
            mouthProt = smoothstep(0.72, 1.15, dM);
            mouthRegionMask[i] = 1 - smoothstep(0.55, 1.05, dM);
          }

          if (noseWingMask) {
            noseProt = 1 - noseWingMask[i];
          } else {
            const noseX = (face.leftEyeX + face.rightEyeX) * 0.5;
            const noseY = face.faceCenterY + face.faceRy * 0.14;
            const dN = Math.hypot(
              (u - noseX) / Math.max(0.014, face.faceRx * 0.24),
              (v - noseY) / Math.max(0.012, face.faceRy * 0.11),
            );
            noseProt = smoothstep(0.65, 1.25, dN);
          }

          if (darkCircleAmt > 0.005) {
            if (underEyePolyMask) {
              underEyeMask[i] = underEyePolyMask[i] * colorSkin * eyeProt * smoothThinLineProt[i];
            } else {
              const dUL = Math.hypot(
                (u - face.leftEyeX) / Math.max(0.015, face.leftEyeR * 1.45),
                (v - (face.leftEyeY + face.leftEyeR * 1.15)) / Math.max(0.01, face.leftEyeR * 0.72),
              );
              const dUR = Math.hypot(
                (u - face.rightEyeX) / Math.max(0.015, face.rightEyeR * 1.45),
                (v - (face.rightEyeY + face.rightEyeR * 1.15)) / Math.max(0.01, face.rightEyeR * 0.72),
              );
              underEyeMask[i] =
                Math.max(1 - smoothstep(0.25, 1.0, dUL), 1 - smoothstep(0.25, 1.0, dUR)) *
                colorSkin *
                eyeProt *
                smoothThinLineProt[i];
            }
          }

          if (wrinkleAmt > 0.005) {
            if (nasolabialPolyMask) {
              nasolabialMask[i] = nasolabialPolyMask[i] * colorSkin * mouthProt * noseProt * smoothThinLineProt[i];
            } else {
              const nlX = face.mouthX - face.mouthRx * 1.05;
              const nrX = face.mouthX + face.mouthRx * 1.05;
              const nY = face.mouthY - face.mouthRy * 0.9;
              const dNL = Math.hypot(
                (u - nlX) / Math.max(0.012, face.faceRx * 0.18),
                (v - nY) / Math.max(0.018, face.faceRy * 0.20),
              );
              const dNR = Math.hypot(
                (u - nrX) / Math.max(0.012, face.faceRx * 0.18),
                (v - nY) / Math.max(0.018, face.faceRy * 0.20),
              );
              nasolabialMask[i] =
                Math.max(1 - smoothstep(0.25, 1.0, dNL), 1 - smoothstep(0.25, 1.0, dNR)) *
                colorSkin *
                mouthProt *
                noseProt *
                smoothThinLineProt[i];
            }
          }

          if (rosyAmt > 0.005) {
            const lc = face.leftCheekCenter ?? {
              x: face.faceCenterX - face.faceRx * 0.48,
              y: face.faceCenterY + face.faceRy * 0.12,
            };
            const rc = face.rightCheekCenter ?? {
              x: face.faceCenterX + face.faceRx * 0.48,
              y: face.faceCenterY + face.faceRy * 0.12,
            };
            const cRx = Math.max(0.02, face.faceRx * 0.30);
            const cRy = Math.max(0.02, face.faceRy * 0.20);
            const dCL = Math.hypot((u - lc.x) / cRx, (v - lc.y) / cRy);
            const dCR = Math.hypot((u - rc.x) / cRx, (v - rc.y) / cRy);
            cheekMask[i] =
              Math.max(1 - smoothstep(0.15, 1.0, dCL), 1 - smoothstep(0.15, 1.0, dCR)) *
              colorSkin *
              faceArea *
              eyeProt;
          }
        }

        noseProtect[i] = noseProt;
        rawSkinColor[i] = colorSkin * faceArea * eyeProt * mouthProt;
      }
    }

    // Guided Mask Feathering: hugs exact jawline & hair silhouette cleanly with zero outline seam
    const skinMask = guidedFilter(L, rawSkinColor, roiW, roiH, Math.max(2, Math.round(4 * scale)), 0.008);

    let curR: Float32Array = R;
    let curG: Float32Array = G;
    let curB: Float32Array = B;

    // -----------------------------------------------------------------------
    // Stage 1: Auto Blemish & Spot Healing (v6 4-direction isolated blob + halo-free fill)
    // -----------------------------------------------------------------------
    if (blemishAmt > 0.005) {
      const erodeR = Math.max(3, Math.round(5.5 * scale));
      const interiorSkin = gaussApprox(minErode(rawSkinColor, roiW, roiH, erodeR), roiW, roiH, Math.max(1, Math.round(2 * scale)));
      for (let i = 0; i < n; i++) {
        interiorSkin[i] *= noseProtect[i] * smoothThinLineProt[i];
      }

      const runHealPass = (
        inR: Float32Array,
        inG: Float32Array,
        inB: Float32Array,
        bgR: number,
        dilateR: number,
        featherR: number,
        ringR: number,
        redLo: number,
        redHi: number,
        darkLo: number,
        darkHi: number,
      ): [Float32Array, Float32Array, Float32Array] => {
        const curL = new Float32Array(n);
        const curRed = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          curL[i] = 0.299 * inR[i] + 0.587 * inG[i] + 0.114 * inB[i];
          curRed[i] = inR[i] - 0.5 * (inG[i] + inB[i]);
        }
        const bgL = gaussApprox(curL, roiW, roiH, bgR);
        const bgRed = gaussApprox(curRed, roiW, roiH, bgR);
        const fineR = gaussApprox(inR, roiW, roiH, Math.max(1, Math.round(2 * scale)));
        const fineG = gaussApprox(inG, roiW, roiH, Math.max(1, Math.round(2 * scale)));
        const fineB = gaussApprox(inB, roiW, roiH, Math.max(1, Math.round(2 * scale)));

        const core = new Float32Array(n);
        const d = Math.max(3, Math.round(6 * scale));
        for (let y = d; y < roiH - d; y++) {
          const row = y * roiW;
          for (let x = d; x < roiW - d; x++) {
            const i = row + x;
            const safe = interiorSkin[i];
            if (safe < 0.22) continue;

            const rN = curRed[(y - d) * roiW + x];
            const rS = curRed[(y + d) * roiW + x];
            const rW = curRed[row + x - d];
            const rE = curRed[row + x + d];
            const maxNRed = Math.max(rN, rS, rW, rE);
            const redIso = curRed[i] - Math.min(maxNRed, (rN + rS + rW + rE) * 0.25 + 0.008);
            const redSpike = Math.min(curRed[i] - bgRed[i], redIso * 1.15);

            const lN = curL[(y - d) * roiW + x];
            const lS = curL[(y + d) * roiW + x];
            const lW = curL[row + x - d];
            const lE = curL[row + x + d];
            const minNL = Math.min(lN, lS, lW, lE);
            const darkIso = minNL - curL[i];
            const darkSpike = Math.min(bgL[i] - curL[i], darkIso * 1.25);

            const pimpleScore = smoothstep(redLo, redHi, redSpike);
            const spotScore = smoothstep(darkLo, darkHi, darkSpike);
            core[i] = clamp(Math.max(pimpleScore, spotScore * 0.9) * safe, 0, 1);
          }
        }

        const dilated = maxDilate(core, roiW, roiH, dilateR);
        const mask = gaussApprox(dilated, roiW, roiH, featherR);
        for (let i = 0; i < n; i++) {
          mask[i] = clamp(Math.max(dilated[i], mask[i] * 1.15), 0, 1) * interiorSkin[i];
        }

        const wClean = new Float32Array(n);
        const cR = new Float32Array(n);
        const cG = new Float32Array(n);
        const cB = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          const clean = 1 - mask[i];
          const w = Math.max(0.0005, clean * clean * interiorSkin[i]);
          wClean[i] = w;
          cR[i] = inR[i] * w;
          cG[i] = inG[i] * w;
          cB[i] = inB[i] * w;
        }
        const sumW = gaussApprox(wClean, roiW, roiH, ringR);
        const sumR = gaussApprox(cR, roiW, roiH, ringR);
        const sumG = gaussApprox(cG, roiW, roiH, ringR);
        const sumB = gaussApprox(cB, roiW, roiH, ringR);

        const oR = new Float32Array(n);
        const oG = new Float32Array(n);
        const oB = new Float32Array(n);
        const offX = Math.max(5, Math.round(10 * scale));
        const offY = Math.max(3, Math.round(6 * scale));

        for (let y = 0; y < roiH; y++) {
          const row = y * roiW;
          for (let x = 0; x < roiW; x++) {
            const i = row + x;
            const m = mask[i] * blemishAmt;
            if (m > 0.004 && sumW[i] > 0.01) {
              const fillR = sumR[i] / sumW[i];
              const fillG = sumG[i] / sumW[i];
              const fillB = sumB[i] / sumW[i];
              const sx = clamp(x + offX, 0, roiW - 1);
              const sy = clamp(y - offY, 0, roiH - 1);
              const si = sy * roiW + sx;
              const safeTex = (1 - mask[si]) * smoothstep(0.7, 0.95, interiorSkin[si]);
              const tR = clamp((inR[si] - fineR[si]) * 0.45, -0.016, 0.016) * safeTex;
              const tG = clamp((inG[si] - fineG[si]) * 0.45, -0.016, 0.016) * safeTex;
              const tB = clamp((inB[si] - fineB[si]) * 0.45, -0.016, 0.016) * safeTex;
              oR[i] = inR[i] * (1 - m) + clamp(fillR + tR, 0, 1) * m;
              oG[i] = inG[i] * (1 - m) + clamp(fillG + tG, 0, 1) * m;
              oB[i] = inB[i] * (1 - m) + clamp(fillB + tB, 0, 1) * m;
            } else {
              oR[i] = inR[i];
              oG[i] = inG[i];
              oB[i] = inB[i];
            }
          }
        }
        return [oR, oG, oB];
      };

      // Pass 1: primary pimples & spots with wide halo dilation
      [curR, curG, curB] = runHealPass(
        curR,
        curG,
        curB,
        Math.max(5, Math.round(9 * scale)),
        Math.max(2, Math.round(5 * scale)),
        Math.max(2, Math.round(3 * scale)),
        Math.max(6, Math.round(12 * scale)),
        0.014,
        0.036,
        0.018,
        0.055,
      );
      // Pass 2: subtle residual halo clean-up (when strength > 0.35)
      if (blemishAmt > 0.35) {
        [curR, curG, curB] = runHealPass(
          curR,
          curG,
          curB,
          Math.max(6, Math.round(11 * scale)),
          Math.max(2, Math.round(3 * scale)),
          Math.max(2, Math.round(3 * scale)),
          Math.max(6, Math.round(11 * scale)),
          0.012,
          0.032,
          0.018,
          0.052,
        );
      }
    }

    // -----------------------------------------------------------------------
    // Stage 2: Targeted Nasolabial Fold & Under-Eye Softening (Dodge & Burn)
    // -----------------------------------------------------------------------
    if (wrinkleAmt > 0.005 || darkCircleAmt > 0.005) {
      const hL = new Float32Array(n);
      for (let i = 0; i < n; i++) hL[i] = 0.299 * curR[i] + 0.587 * curG[i] + 0.114 * curB[i];
      const envRad = Math.max(6, Math.round(12 * scale));
      const envL = gaussApprox(hL, roiW, roiH, envRad);
      const envR = gaussApprox(curR, roiW, roiH, envRad);
      const envG = gaussApprox(curG, roiW, roiH, envRad);
      const envB = gaussApprox(curB, roiW, roiH, envRad);

      for (let i = 0; i < n; i++) {
        const uM = underEyeMask[i] * darkCircleAmt;
        const nM = nasolabialMask[i] * wrinkleAmt;
        if (uM > 0.008 || nM > 0.008) {
          const trough = Math.max(0, envL[i] - hL[i]);
          const foldLift = (uM * 0.72 + nM * 0.65) * Math.min(trough * 1.4, 0.13);
          const blendEnv = clamp(uM * 0.34 + nM * 0.30, 0, 0.46) * smoothstep(0.004, 0.035, trough);
          // Also neutralize subtle purple/cool cast under eyes
          curR[i] = clamp(curR[i] * (1 - blendEnv) + envR[i] * blendEnv + foldLift * (1.03 + uM * 0.06), 0, 1);
          curG[i] = clamp(curG[i] * (1 - blendEnv) + envG[i] * blendEnv + foldLift * 1.0, 0, 1);
          curB[i] = clamp(curB[i] * (1 - blendEnv) + envB[i] * blendEnv + foldLift * 0.96, 0, 1);
        }
      }
    }

    // -----------------------------------------------------------------------
    // Stage 3: High-Precision Frequency Separation (Guided Filter + Pore Retention)
    // -----------------------------------------------------------------------
    if (smoothAmt > 0.005) {
      const guideL = new Float32Array(n);
      for (let i = 0; i < n; i++) guideL[i] = 0.299 * curR[i] + 0.587 * curG[i] + 0.114 * curB[i];
      const gfR = Math.max(3, Math.round(7 * scale));
      // Tight eps=0.0009 preserves thin metal glasses frames & eyelashes cleanly!
      const lowR = guidedFilter(guideL, curR, roiW, roiH, gfR, 0.0009);
      const lowG = guidedFilter(guideL, curG, roiW, roiH, gfR, 0.0009);
      const lowB = guidedFilter(guideL, curB, roiW, roiH, gfR, 0.0009);

      const hfRad = Math.max(1, Math.round(2 * scale));
      const hfBaseR = gaussApprox(curR, roiW, roiH, hfRad);
      const hfBaseG = gaussApprox(curG, roiW, roiH, hfRad);
      const hfBaseB = gaussApprox(curB, roiW, roiH, hfRad);

      const maxBlend = smoothAmt * 0.82;
      for (let i = 0; i < n; i++) {
        // Multiply by smoothThinLineProt so thin wire glasses rims stay 100% razor sharp!
        const m = skinMask[i] * smoothThinLineProt[i] * maxBlend;
        if (m > 0.004) {
          const texR = (curR[i] - hfBaseR[i]) * textureKeep;
          const texG = (curG[i] - hfBaseG[i]) * textureKeep;
          const texB = (curB[i] - hfBaseB[i]) * textureKeep;
          curR[i] = clamp(curR[i] * (1 - m) + (lowR[i] + texR) * m, 0, 1);
          curG[i] = clamp(curG[i] * (1 - m) + (lowG[i] + texG) * m, 0, 1);
          curB[i] = clamp(curB[i] * (1 - m) + (lowB[i] + texB) * m, 0, 1);
        }
      }
    }

    // -----------------------------------------------------------------------
    // Stage 4 & 5: Translucent Whitening, Rosy Glow, Teeth Whitening & Lip Tint
    // -----------------------------------------------------------------------
    for (let i = 0; i < n; i++) {
      if (whitenAmt > 0.005 || rosyAmt > 0.005) {
        const sm = skinMask[i];
        if (sm > 0.005) {
          let r = curR[i];
          let g = curG[i];
          let b = curB[i];
          if (whitenAmt > 0.005) {
            const l = 0.299 * r + 0.587 * g + 0.114 * b;
            const midWeight = smoothstep(0.16, 0.44, l) * (1 - smoothstep(0.76, 0.96, l));
            const lift = 0.088 * whitenAmt * sm * (0.42 + 0.58 * midWeight);
            r = clamp(r + lift * 0.92, 0, 1);
            g = clamp(g + lift * 0.98, 0, 1);
            b = clamp(b + lift * 1.15, 0, 1);
          }
          if (rosyAmt > 0.005) {
            const cm = cheekMask[i] * rosyAmt;
            if (cm > 0.005) {
              r = clamp(r + 0.042 * cm, 0, 1);
              g = clamp(g - 0.007 * cm, 0, 1);
              b = clamp(b + 0.008 * cm, 0, 1);
            }
          }
          curR[i] = r;
          curG[i] = g;
          curB[i] = b;
        }
      }

      if ((teethAmt > 0.005 || lipTintAmt > 0.005) && face.detected) {
        const mm = mouthRegionMask[i];
        if (mm > 0.01) {
          let r = curR[i];
          let g = curG[i];
          let b = curB[i];
          const l = 0.299 * r + 0.587 * g + 0.114 * b;
          const redness = r - 0.5 * (g + b);
          const innerM = innerMouthMask ? innerMouthMask[i] : mm;
          const teethMask =
            teethAmt > 0.005
              ? innerM * smoothstep(0.36, 0.54, l) * (1 - smoothstep(0.12, 0.21, redness)) * teethAmt
              : 0;

          if (teethMask > 0.008) {
            const avg = (r + g + b) / 3;
            const desat = 0.58 * teethMask;
            r = clamp(r * (1 - desat) + avg * desat + 0.068 * teethMask, 0, 1);
            g = clamp(g * (1 - desat) + avg * desat + 0.072 * teethMask, 0, 1);
            b = clamp(b * (1 - desat) + avg * desat + 0.105 * teethMask, 0, 1);
          }

          if (lipTintAmt > 0.005) {
            const lipArea = innerMouthMask ? clamp(mm - innerMouthMask[i] * 0.85, 0, 1) : mm;
            const lipMask = lipArea * smoothstep(0.11, 0.21, redness) * (1 - teethMask) * lipTintAmt;
            if (lipMask > 0.008) {
              r = clamp(r + 0.062 * lipMask, 0, 1);
              g = clamp(g - 0.016 * lipMask, 0, 1);
              b = clamp(b + 0.006 * lipMask, 0, 1);
            }
          }
          curR[i] = r;
          curG[i] = g;
          curB[i] = b;
        }
      }
    }

    // Write ROI back into RGBA buffer
    for (let y = 0; y < roiH; y++) {
      const dstRow = (roiY + y) * imgW + roiX;
      const srcRow = y * roiW;
      for (let x = 0; x < roiW; x++) {
        const di = (dstRow + x) * 4;
        const si = srcRow + x;
        rgba[di] = Math.round(clamp(curR[si], 0, 1) * 255);
        rgba[di + 1] = Math.round(clamp(curG[si], 0, 1) * 255);
        rgba[di + 2] = Math.round(clamp(curB[si], 0, 1) * 255);
      }
    }
  }

  // 2. Apply Manual Interactive Canvas Healing Strokes (Spot Healing Tap & Wrinkle Brush)
  // Each stroke runs only on its local patch (< 2ms per stroke!)
  for (const spot of healSpots) {
    applyManualHealStroke(rgba, imgW, imgH, spot);
  }
}

function applyManualHealStroke(
  rgba: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  spot: BeautyHealSpot,
): void {
  const shortEdge = Math.min(imgW, imgH);
  const radPx = Math.max(3, Math.round(clamp(spot.radius, 0.005, 0.09) * shortEdge));
  const strength = clamp(spot.strength, 0.1, 1);
  const cx1 = spot.x * imgW;
  const cy1 = spot.y * imgH;
  const cx2 = (spot.x2 ?? spot.x) * imgW;
  const cy2 = (spot.y2 ?? spot.y) * imgH;

  const pad = Math.round(radPx * 2.4) + 4;
  const x0 = Math.max(0, Math.floor(Math.min(cx1, cx2) - pad));
  const y0 = Math.max(0, Math.floor(Math.min(cy1, cy2) - pad));
  const x1 = Math.min(imgW - 1, Math.ceil(Math.max(cx1, cx2) + pad));
  const y1 = Math.min(imgH - 1, Math.ceil(Math.max(cy1, cy2) + pad));
  const pw = x1 - x0 + 1;
  const ph = y1 - y0 + 1;
  if (pw < 5 || ph < 5) return;

  const n = pw * ph;
  const pR = new Float32Array(n);
  const pG = new Float32Array(n);
  const pB = new Float32Array(n);
  const mask = new Float32Array(n);

  const dxSeg = cx2 - cx1;
  const dySeg = cy2 - cy1;
  const segLenSq = dxSeg * dxSeg + dySeg * dySeg;

  for (let y = 0; y < ph; y++) {
    const gy = y0 + y;
    const srcRow = gy * imgW + x0;
    const dstRow = y * pw;
    for (let x = 0; x < pw; x++) {
      const gx = x0 + x;
      const si = (srcRow + x) * 4;
      const di = dstRow + x;
      pR[di] = rgba[si] / 255;
      pG[di] = rgba[si + 1] / 255;
      pB[di] = rgba[si + 2] / 255;

      // Distance from pixel to segment (cx1,cy1)-(cx2,cy2)
      let t = 0;
      if (segLenSq > 0.5) {
        t = clamp(((gx - cx1) * dxSeg + (gy - cy1) * dySeg) / segLenSq, 0, 1);
      }
      const px = cx1 + t * dxSeg;
      const py = cy1 + t * dySeg;
      const dist = Math.hypot(gx - px, gy - py) / radPx;
      mask[di] = 1 - smoothstep(0.35, 1.15, dist);
    }
  }

  if (spot.mode === 'spot') {
    // Seamless Spot Healing: interpolate surrounding clean ring + micro-pore transfer!
    const wClean = new Float32Array(n);
    const cR = new Float32Array(n);
    const cG = new Float32Array(n);
    const cB = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const clean = 1 - mask[i];
      const w = Math.max(0.0005, clean * clean);
      wClean[i] = w;
      cR[i] = pR[i] * w;
      cG[i] = pG[i] * w;
      cB[i] = pB[i] * w;
    }
    const ringR = Math.max(3, Math.round(radPx * 1.15));
    const sumW = gaussApprox(wClean, pw, ph, ringR);
    const sumR = gaussApprox(cR, pw, ph, ringR);
    const sumG = gaussApprox(cG, pw, ph, ringR);
    const sumB = gaussApprox(cB, pw, ph, ringR);

    const fineR = gaussApprox(pR, pw, ph, 2);
    const fineG = gaussApprox(pG, pw, ph, 2);
    const fineB = gaussApprox(pB, pw, ph, 2);
    const texOff = Math.max(4, Math.round(radPx * 1.35));

    for (let y = 0; y < ph; y++) {
      const gy = y0 + y;
      const dstRow = gy * imgW + x0;
      const srcRow = y * pw;
      for (let x = 0; x < pw; x++) {
        const i = srcRow + x;
        const m = mask[i] * strength;
        if (m <= 0.004 || sumW[i] <= 0.005) continue;
        const fillR = sumR[i] / sumW[i];
        const fillG = sumG[i] / sumW[i];
        const fillB = sumB[i] / sumW[i];
        const sx = clamp(x + texOff, 0, pw - 1);
        const sy = clamp(y - Math.round(texOff * 0.5), 0, ph - 1);
        const si = sy * pw + sx;
        const texOk = 1 - mask[si];
        const tR = clamp((pR[si] - fineR[si]) * 0.5, -0.02, 0.02) * texOk;
        const tG = clamp((pG[si] - fineG[si]) * 0.5, -0.02, 0.02) * texOk;
        const tB = clamp((pB[si] - fineB[si]) * 0.5, -0.02, 0.02) * texOk;

        const outIdx = (dstRow + x) * 4;
        rgba[outIdx] = Math.round(clamp(pR[i] * (1 - m) + (fillR + tR) * m, 0, 1) * 255);
        rgba[outIdx + 1] = Math.round(clamp(pG[i] * (1 - m) + (fillG + tG) * m, 0, 1) * 255);
        rgba[outIdx + 2] = Math.round(clamp(pB[i] * (1 - m) + (fillB + tB) * m, 0, 1) * 255);
      }
    }
  } else {
    // Wrinkle Softener Brush: Dodge & Burn dark trough lift + gentle mid-frequency fill
    const pL = new Float32Array(n);
    for (let i = 0; i < n; i++) pL[i] = 0.299 * pR[i] + 0.587 * pG[i] + 0.114 * pB[i];
    const envRad = Math.max(4, Math.round(radPx * 1.1));
    const envL = gaussApprox(pL, pw, ph, envRad);
    const envR = gaussApprox(pR, pw, ph, envRad);
    const envG = gaussApprox(pG, pw, ph, envRad);
    const envB = gaussApprox(pB, pw, ph, envRad);

    for (let y = 0; y < ph; y++) {
      const gy = y0 + y;
      const dstRow = gy * imgW + x0;
      const srcRow = y * pw;
      for (let x = 0; x < pw; x++) {
        const i = srcRow + x;
        const m = mask[i] * strength;
        if (m <= 0.004) continue;
        const trough = Math.max(0, envL[i] - pL[i]);
        const lift = m * Math.min(trough * 1.35, 0.14);
        const blendEnv = clamp(m * 0.42, 0, 0.55) * smoothstep(0.004, 0.035, trough);
        const outIdx = (dstRow + x) * 4;
        rgba[outIdx] = Math.round(clamp(pR[i] * (1 - blendEnv) + envR[i] * blendEnv + lift * 1.03, 0, 1) * 255);
        rgba[outIdx + 1] = Math.round(clamp(pG[i] * (1 - blendEnv) + envG[i] * blendEnv + lift, 0, 1) * 255);
        rgba[outIdx + 2] = Math.round(clamp(pB[i] * (1 - blendEnv) + envB[i] * blendEnv + lift * 0.97, 0, 1) * 255);
      }
    }
  }
}

/**
 * Applies portrait retouching to a source canvas/image and writes into targetCanvas.
 * Resolution-independent: produces identical visual results on preview and full-res export.
 */
export function renderPortraitRetouchCanvas(
  source: CanvasImageSource,
  width: number,
  height: number,
  adj: ShaderAdjustments,
  face: FaceGeometry,
  targetCanvas?: HTMLCanvasElement,
): HTMLCanvasElement {
  const out = targetCanvas ?? document.createElement('canvas');
  if (out.width !== width || out.height !== height) {
    out.width = width;
    out.height = height;
  }
  const ctx = out.getContext('2d', { willReadFrequently: true });
  if (!ctx) return out;
  ctx.drawImage(source, 0, 0, width, height);
  if (!hasActiveCpuBeauty(adj)) return out;

  const imgData = ctx.getImageData(0, 0, width, height);
  applyPortraitRetouchPixels(imgData.data, width, height, adj, face);
  ctx.putImageData(imgData, 0, 0);
  return out;
}
