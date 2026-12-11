import {
  applyAdjustmentsToRgb,
  LIGHT_LEAK_STYLES,
  packLutTo2DStrip,
  type Lut3D,
  type RelightShape,
  type ShaderAdjustments,
} from './lut-engine';
import { EMPTY_FACE_GEOMETRY, type FaceGeometry } from './face-beauty';

export type FrameStyle = 'none' | 'gallery' | 'polaroid' | 'cinema';

export function getRelightRadii(
  width: number,
  height: number,
  size: number,
  shape: RelightShape,
): { rx: number; ry: number } {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const minDim = Math.min(w, h);
  const rPx = (Math.max(10, Math.min(100, size)) / 100) * 0.62 * minDim;
  if (shape === 'portrait') {
    return { rx: (rPx * 0.72) / w, ry: (rPx * 1.18) / h };
  }
  if (shape === 'landscape') {
    return { rx: (rPx * 1.22) / w, ry: (rPx * 0.74) / h };
  }
  return { rx: rPx / w, ry: rPx / h };
}

export type WatermarkType = 'text' | 'image';
export type WatermarkFont = 'sans' | 'serif' | 'mono';
export type WatermarkColor = 'white' | 'black' | 'gold';
export type WatermarkLayout = 'corner' | 'tiled';
export type WatermarkPosition = 'br' | 'bl' | 'tr' | 'tl' | 'center';

export type WatermarkSettings = {
  enabled: boolean;
  type: WatermarkType;
  text: string;
  font: WatermarkFont;
  color: WatermarkColor;
  imageCanvas?: HTMLCanvasElement | null;
  imageName?: string;
  layout: WatermarkLayout;
  position: WatermarkPosition;
  opacity: number; // 10..100
  scale: number;   // 10..100
  tileGap: number; // 20..100
};

export const DEFAULT_WATERMARK: WatermarkSettings = {
  enabled: false,
  type: 'text',
  text: '@filterroom',
  font: 'sans',
  color: 'white',
  imageCanvas: null,
  imageName: '',
  layout: 'corner',
  position: 'br',
  opacity: 65,
  scale: 38,
  tileGap: 50,
};

export type ExportFrameOptions = {
  frame: FrameStyle;
  dateStamp: boolean;
  caption?: string;
  dateText?: string;
  exifText?: string;
  watermark?: WatermarkSettings;
};

export type HistogramData = {
  r: number[];
  g: number[];
  b: number[];
  luma: number[];
};

const VERTEX_SHADER = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 1.0 - (aPos.y * 0.5 + 0.5));
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `
precision highp float;

varying vec2 vUv;

uniform sampler2D uImage;
uniform sampler2D uLut;
uniform float uLutSize;
// Filter-switch crossfade: the previous LUT and how far we are into the
// fade (0 = previous look, 1 = new look). uLutMix is 1 outside a fade.
uniform sampler2D uLutPrev;
uniform float uLutPrevSize;
uniform float uLutMix;
uniform vec2 uTexelSize;

uniform float uLutIntensity;
uniform float uSkinProtect;
uniform float uExposure;
uniform float uBrightness;
uniform float uContrast;
uniform float uHighlights;
uniform float uShadows;
uniform float uTemperature;
uniform float uTint;
uniform float uSaturation;
uniform float uFade;
uniform float uClarity;
uniform float uSharpen;
uniform vec4 uHslHue;
uniform vec4 uHslSat;
uniform float uRelightEnabled;
uniform vec2 uRelightCenter;
uniform vec2 uRelightRadii;
uniform vec4 uRelightParams;
uniform float uRelightDepth;
uniform float uGrain;
uniform float uGrainSize;
uniform float uHalation;
uniform float uHalationMode;
uniform float uHalationRadius;
uniform float uVignette;
uniform float uLeakStyle;
uniform float uLeakIntensity;
uniform vec2 uLeakFlip;
uniform float uLeakSeed;
uniform vec4 uBeautyParams;
uniform float uHdEnhance;
uniform float uFaceDetected;
uniform vec4 uFaceBounds;
uniform vec4 uEyesPos;
uniform vec2 uEyesRadius;
uniform vec4 uJawPos;
uniform vec4 uMouthBounds;

float getLuma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec3 filmicShoulder(vec3 c) {
  vec3 hi = 0.78 + 0.22 * (1.0 - exp(-max(c - 0.78, vec3(0.0)) / 0.22));
  return clamp(mix(c, hi, step(vec3(0.78), c)), 0.0, 1.0);
}

vec3 rgbToHsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  float e = 1.0e-10;
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
}

vec3 hsvToRgb(vec3 c) {
  vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}

float hueBandWeight(float hDeg, float centerDeg, float widthDeg) {
  float diff = mod(hDeg - centerDeg + 540.0, 360.0) - 180.0;
  float r = diff / widthDeg;
  return exp(-0.5 * r * r);
}

vec3 sampleLutTex(sampler2D lut, float s, vec3 c) {
  float blue = clamp(c.b, 0.0, 1.0) * (s - 1.0);
  float b0 = floor(blue);
  float b1 = min(s - 1.0, b0 + 1.0);
  float f = blue - b0;

  float rCoord = 0.5 + clamp(c.r, 0.0, 1.0) * (s - 1.0);
  float gCoord = 0.5 + clamp(c.g, 0.0, 1.0) * (s - 1.0);

  vec2 uv0 = vec2((b0 * s + rCoord) / (s * s), gCoord / s);
  vec2 uv1 = vec2((b1 * s + rCoord) / (s * s), gCoord / s);

  return mix(texture2D(lut, uv0).rgb, texture2D(lut, uv1).rgb, f);
}

vec3 sampleLut(vec3 c) {
  vec3 next = sampleLutTex(uLut, uLutSize, c);
  if (uLutMix > 0.999) return next;
  return mix(sampleLutTex(uLutPrev, uLutPrevSize, c), next, uLutMix);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// Smooth bilinear value noise (eliminates hard square edges at high zoom)
float smoothNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// 3-tap independent average approximates a Gaussian bell-curve distribution (no salt-and-pepper)
float gaussianSmoothNoise(vec2 p) {
  float n1 = smoothNoise(p);
  float n2 = smoothNoise(p * 1.13 + vec2(37.2, 17.9));
  float n3 = smoothNoise(p * 0.91 + vec2(91.7, 53.4));
  return ((n1 + n2 + n3) / 3.0 - 0.5) * 2.45;
}

vec3 gradeColor(vec3 col) {
  // 1. Exposure (with Filmic Highlight Shoulder above 0.78)
  if (abs(uExposure) > 0.0001) {
    vec3 expCol = col * pow(2.0, uExposure);
    col = uExposure > 0.0 ? filmicShoulder(expCol) : clamp(expCol, 0.0, 1.0);
  }

  // 1b. Brightness (midtone Gamma curve with smooth highlight protection)
  if (abs(uBrightness) > 0.0001) {
    float gamma = exp(-uBrightness * 0.85);
    vec3 lifted = pow(max(col, vec3(0.0001)), vec3(gamma));
    if (uBrightness > 0.0) {
      float bLum = getLuma(col);
      float hiProt = smoothstep(0.76, 1.0, bLum) * uBrightness * 0.35;
      col = clamp(mix(lifted, col, hiProt), 0.0, 1.0);
    } else {
      col = clamp(lifted, 0.0, 1.0);
    }
  }

  // 2. White balance (Temp & Tint)
  col.r = clamp(col.r + uTemperature + uTint * 0.45, 0.0, 1.0);
  col.g = clamp(col.g - uTint * 0.75, 0.0, 1.0);
  col.b = clamp(col.b - uTemperature + uTint * 0.45, 0.0, 1.0);

  // 3. Highlights & Enhanced Toe-Preserving Shadows
  float lum = getLuma(col);
  if (uShadows > 0.0005) {
    float toeGuard = smoothstep(0.0, 0.06, lum);
    float shCurve = pow(max(1.0 - lum, 0.0001), 2.2) * (0.25 + 0.75 * toeGuard);
    float gain = 1.0 + uShadows * 0.95 * shCurve;
    float lift = uShadows * 0.26 * shCurve * toeGuard;
    col = filmicShoulder(col * gain + vec3(lift));
  } else if (uShadows < -0.0005) {
    float shDelta = uShadows * 0.28 * pow(max(1.0 - lum, 0.0001), 2.2);
    col = clamp(col + vec3(shDelta), 0.0, 1.0);
  }
  float hiMask = smoothstep(0.32, 1.0, lum);
  if (abs(uHighlights) > 0.0001) {
    col = clamp(col + vec3(uHighlights * hiMask), 0.0, 1.0);
  }

  // 4. Contrast
  col = clamp((col - 0.5) * uContrast + 0.5, 0.0, 1.0);

  // 5. 3D LUT trilinear lookup + Smooth Skin Tone Protection
  vec3 preLut = col;
  if (uLutIntensity > 0.0001) {
    vec3 lutCol = sampleLut(col);
    col = mix(col, lutCol, uLutIntensity);

    if (uSkinProtect > 0.001) {
      vec3 hsv = rgbToHsv(preLut);
      float dh = abs(hsv.x - 0.05);
      dh = min(dh, 1.0 - dh);
      float hueMask = 1.0 - smoothstep(0.025, 0.085, dh);
      float satMask = smoothstep(0.06, 0.16, hsv.y) * (1.0 - smoothstep(0.55, 0.76, hsv.y));
      float valMask = smoothstep(0.14, 0.28, hsv.z) * (1.0 - smoothstep(0.94, 1.0, hsv.z));
      float protect = hueMask * satMask * valMask * uSkinProtect * 0.85;
      if (protect > 0.0001) {
        float preLuma = getLuma(preLut);
        float lutLuma = getLuma(col);
        float ratio = lutLuma / max(0.05, preLuma);
        vec3 naturalSkin = clamp(preLut * mix(1.0, ratio, 0.30), 0.0, 1.0);
        col = clamp(mix(col, naturalSkin, protect), 0.0, 1.0);
      }
    }
  }

  // 6. Saturation
  if (abs(uSaturation - 1.0) > 0.0001) {
    float y = getLuma(col);
    col = clamp(mix(vec3(y), col, uSaturation), 0.0, 1.0);
  }

  // 6b. Selective 4-band HSL (Red 0°, Orange 30°, Green 115°, Blue/Aqua 205°)
  float hslSum = dot(abs(uHslHue), vec4(1.0)) + dot(abs(uHslSat), vec4(1.0));
  if (hslSum > 0.0005) {
    vec3 hsv = rgbToHsv(col);
    float satGate = clamp((hsv.y - 0.03) / 0.14, 0.0, 1.0);
    if (satGate > 0.0) {
      float hDeg = hsv.x * 360.0;
      float wR = hueBandWeight(hDeg, 0.0, 22.0) * satGate;
      float wO = hueBandWeight(hDeg, 30.0, 24.0) * satGate;
      float wG = hueBandWeight(hDeg, 115.0, 36.0) * satGate;
      float wB = hueBandWeight(hDeg, 205.0, 36.0) * satGate;
      float dh = (uHslHue.x * 26.0 * wR + uHslHue.y * 26.0 * wO + uHslHue.z * 32.0 * wG + uHslHue.w * 32.0 * wB) / 360.0;
      float ds = 1.0 + uHslSat.x * 0.75 * wR + uHslSat.y * 0.75 * wO + uHslSat.z * 0.75 * wG + uHslSat.w * 0.75 * wB;
      hsv.x = fract(hsv.x + dh + 1.0);
      hsv.y = clamp(hsv.y * max(0.0, ds), 0.0, 1.0);
      col = clamp(hsvToRgb(hsv), 0.0, 1.0);
    }
  }

  // 7. Matte Fade
  if (uFade > 0.0001) {
    col = clamp(vec3(uFade) + col * (1.0 - uFade * 0.65), 0.0, 1.0);
  }

  return col;
}

void main() {
  vec2 uv = vUv;
  float aspectRatio = uTexelSize.y / max(uTexelSize.x, 1e-6);
  vec2 aspectVec = vec2(aspectRatio, 1.0);

  // 0a. Portrait Liquify Warp (Face Slimming + Eye Enlargement, strictly localized)
  if (uFaceDetected > 0.5) {
    float slimAmt = uBeautyParams.x;
    float eyesAmt = uBeautyParams.y;

    if (slimAmt > 0.001) {
      vec2 fc = uFaceBounds.xy;
      float rJaw = max(0.04, uFaceBounds.z * 0.92 * aspectRatio);

      // Left jawline slimming (pull sample outward from face center -> pulls jaw inward)
      vec2 dl = (uv - uJawPos.xy) * aspectVec;
      float distL = length(dl);
      if (distL < rJaw) {
        float wL = pow(1.0 - distL / rJaw, 2.2);
        vec2 dirL = normalize((uJawPos.xy - fc) * aspectVec + vec2(0.0001, 0.0));
        uv += (dirL / aspectVec) * (uFaceBounds.z * 0.068 * slimAmt * wL);
      }

      // Right jawline slimming
      vec2 dr = (uv - uJawPos.zw) * aspectVec;
      float distR = length(dr);
      if (distR < rJaw) {
        float wR = pow(1.0 - distR / rJaw, 2.2);
        vec2 dirR = normalize((uJawPos.zw - fc) * aspectVec + vec2(0.0001, 0.0));
        uv += (dirR / aspectVec) * (uFaceBounds.z * 0.068 * slimAmt * wR);
      }
    }

    if (eyesAmt > 0.001) {
      // Left eye subtle natural enlargement
      float rL = max(0.015, uEyesRadius.x * 2.15 * aspectRatio);
      vec2 el = (uv - uEyesPos.xy) * aspectVec;
      float dL = length(el);
      if (dL < rL && dL > 0.0001) {
        float tL = 1.0 - dL / rL;
        float kL = 0.175 * eyesAmt * tL * tL;
        uv -= (el / aspectVec) * kL;
      }

      // Right eye subtle natural enlargement
      float rR = max(0.015, uEyesRadius.y * 2.15 * aspectRatio);
      vec2 er = (uv - uEyesPos.zw) * aspectVec;
      float dR = length(er);
      if (dR < rR && dR > 0.0001) {
        float tR = 1.0 - dR / rR;
        float kR = 0.175 * eyesAmt * tR * tR;
        uv -= (er / aspectVec) * kR;
      }
    }
  }

  vec2 sUv = clamp(uv, 0.0, 1.0);
  vec4 tex = texture2D(uImage, sUv);
  vec3 baseRgb = tex.rgb;

  // 0b. Bilateral Edge-Preserving Natural Skin Smoothing (protects eyes, brows & lips)
  if (uBeautyParams.z > 0.001) {
    float smoothAmt = uBeautyParams.z;
    // Detect skin hue mask so hair, clothing & background stay sharp
    vec3 hsvS = rgbToHsv(baseRgb);
    float dhS = abs(hsvS.x - 0.055);
    dhS = min(dhS, 1.0 - dhS);
    float skinMask = (1.0 - smoothstep(0.032, 0.095, dhS))
      * smoothstep(0.05, 0.16, hsvS.y) * (1.0 - smoothstep(0.55, 0.80, hsvS.y))
      * smoothstep(0.14, 0.30, hsvS.z);

    float regionMask = skinMask * 0.72;
    if (uFaceDetected > 0.5) {
      float fDist = length((sUv - uFaceBounds.xy) / max(uFaceBounds.zw * 1.18, vec2(0.02)));
      float faceMask = 1.0 - smoothstep(0.65, 1.15, fDist);
      // Protect eyes & eyebrows
      float lEyeD = length((sUv - uEyesPos.xy) * aspectVec) / max(0.012, uEyesRadius.x * 1.55 * aspectRatio);
      float rEyeD = length((sUv - uEyesPos.zw) * aspectVec) / max(0.012, uEyesRadius.y * 1.55 * aspectRatio);
      float eyeProtect = smoothstep(0.65, 1.15, min(lEyeD, rEyeD));
      // Protect lips
      float mouthD = length((sUv - uMouthBounds.xy) / max(uMouthBounds.zw * 1.35, vec2(0.015)));
      float mouthProtect = smoothstep(0.65, 1.18, mouthD);
      regionMask = clamp(mix(skinMask * 0.45, max(skinMask, 0.35), faceMask) * eyeProtect * mouthProtect, 0.0, 1.0);
    }

    if (regionMask > 0.01) {
      // Resolution-independent short-edge normalized UV step so 2880px preview & full-res export match
      vec2 shortEdgeUnit = uTexelSize / max(max(uTexelSize.x, uTexelSize.y), 1e-6);
      vec2 stepInner = shortEdgeUnit * (0.0022 + smoothAmt * 0.0026);
      vec2 stepOuter = stepInner * 1.85;
      vec3 acc = baseRgb * 1.35;
      float wSum = 1.35;
      for (int i = 0; i < 8; i++) {
        float ang1 = float(i) * 0.78539816;
        vec2 off1 = vec2(cos(ang1), sin(ang1)) * stepInner;
        vec3 nCol1 = texture2D(uImage, clamp(sUv + off1, 0.0, 1.0)).rgb;
        vec3 diff1 = nCol1 - baseRgb;
        float w1 = exp(-dot(diff1, diff1) * 72.0);
        acc += nCol1 * w1;
        wSum += w1;

        float ang2 = ang1 + 0.39269908;
        vec2 off2 = vec2(cos(ang2), sin(ang2)) * stepOuter;
        vec3 nCol2 = texture2D(uImage, clamp(sUv + off2, 0.0, 1.0)).rgb;
        vec3 diff2 = nCol2 - baseRgb;
        float w2 = exp(-dot(diff2, diff2) * 72.0) * 0.62;
        acc += nCol2 * w2;
        wSum += w2;
      }
      vec3 smoothed = acc / wSum;
      baseRgb = mix(baseRgb, smoothed, smoothAmt * 0.80 * regionMask);
    }
  }

  vec3 col = gradeColor(baseRgb);

  // 0c. Bright Eyes & Under-Eye Lift (requires detected face)
  if (uFaceDetected > 0.5 && uBeautyParams.w > 0.001) {
    float beAmt = uBeautyParams.w;
    float rL = max(0.012, uEyesRadius.x * 1.45 * aspectRatio);
    float rR = max(0.012, uEyesRadius.y * 1.45 * aspectRatio);
    float dL = length((sUv - uEyesPos.xy) * aspectVec) / rL;
    float dR = length((sUv - uEyesPos.zw) * aspectVec) / rR;
    float eyeMask = max(1.0 - smoothstep(0.2, 1.0, dL), 1.0 - smoothstep(0.2, 1.0, dR));

    // Gentle under-eye shadow lift just below each eye
    vec2 underL = uEyesPos.xy + vec2(0.0, uEyesRadius.x * 1.05);
    vec2 underR = uEyesPos.zw + vec2(0.0, uEyesRadius.y * 1.05);
    float duL = length((sUv - underL) * aspectVec) / (rL * 1.25);
    float duR = length((sUv - underR) * aspectVec) / (rR * 1.25);
    float underMask = max(1.0 - smoothstep(0.15, 1.0, duL), 1.0 - smoothstep(0.15, 1.0, duR));

    if (eyeMask > 0.001) {
      float lumE = getLuma(col);
      vec3 crispEye = clamp((col - 0.42) * (1.0 + beAmt * 0.22) + 0.42 + vec3(beAmt * 0.09 * (0.4 + 0.6 * lumE)), 0.0, 1.0);
      col = mix(col, crispEye, eyeMask * 0.78);
    }
    if (underMask > 0.001) {
      float lumU = getLuma(col);
      float darkW = 1.0 - smoothstep(0.45, 0.85, lumU);
      col = clamp(col + vec3(beAmt * 0.085 * darkW * underMask), 0.0, 1.0);
    }
  }

  // 0d. Lightweight HD Enhance (denoise flat compression + dual-scale micro/medium detail clarity, no face needed)
  if (uHdEnhance > 0.001) {
    vec2 t1 = uTexelSize * 1.15;
    vec2 t2 = uTexelSize * 2.6;
    vec3 n1 = (
      texture2D(uImage, clamp(sUv + vec2( t1.x,  0.0), 0.0, 1.0)).rgb +
      texture2D(uImage, clamp(sUv + vec2(-t1.x,  0.0), 0.0, 1.0)).rgb +
      texture2D(uImage, clamp(sUv + vec2( 0.0,  t1.y), 0.0, 1.0)).rgb +
      texture2D(uImage, clamp(sUv + vec2( 0.0, -t1.y), 0.0, 1.0)).rgb
    ) * 0.25;
    vec3 n2 = (
      texture2D(uImage, clamp(sUv + vec2( t2.x,  t2.y), 0.0, 1.0)).rgb +
      texture2D(uImage, clamp(sUv + vec2(-t2.x,  t2.y), 0.0, 1.0)).rgb +
      texture2D(uImage, clamp(sUv + vec2( t2.x, -t2.y), 0.0, 1.0)).rgb +
      texture2D(uImage, clamp(sUv + vec2(-t2.x, -t2.y), 0.0, 1.0)).rgb
    ) * 0.25;
    float fineHp = getLuma(baseRgb) - getLuma(n1);
    float medHp = getLuma(n1) - getLuma(n2);
    // Suppress low-amplitude JPEG noise while enhancing true edges & micro-textures
    float detailMask = smoothstep(0.009, 0.042, abs(fineHp));
    float denoiseWeight = (1.0 - detailMask) * uHdEnhance * 0.22;
    vec3 denoised = mix(col, gradeColor(n1), denoiseWeight);
    float boost = (fineHp * 1.15 * detailMask + medHp * 0.55) * uHdEnhance;
    col = clamp(denoised + vec3(boost), 0.0, 1.0);
  }

  // 7a. 3D Softbox Relight (Bone-structure shadow preservation + Depth sculpting + Background separation)
  if (uRelightEnabled > 0.5) {
    float subj = uRelightParams.x;
    float bg = uRelightParams.y;
    float warmth = uRelightParams.z;
    float feather = uRelightParams.w;
    float depth = uRelightDepth;
    float dist = length((vUv - uRelightCenter) / max(uRelightRadii, vec2(0.01)));
    float inner = max(0.0, 1.0 - feather * 0.92);
    float outer = 1.0 + feather * 0.85;
    float mask = 1.0 - smoothstep(inner, outer, dist);
    float bgMask = 1.0 - mask;

    float litPlane = 0.0;
    if (abs(subj) > 0.001 && mask > 0.0005) {
      float sLum = getLuma(col);
      if (subj > 0.0) {
        // Lit-plane priority: brighten cheekbones, nose bridge & lit surfaces while preserving deep eye/jaw/fold shadows
        litPlane = smoothstep(0.06, 0.36, sLum) * (1.0 - smoothstep(0.76, 0.98, sLum) * 0.65);
        float liftGain = 1.0 + subj * 0.85 * mask * litPlane;
        vec3 lifted = max(col, filmicShoulder(col * liftGain));
        col = mix(col, lifted, mask);
      } else {
        float sGamma = exp(-subj * 0.78 * mask);
        col = clamp(pow(max(col, vec3(0.0001)), vec3(sGamma)), 0.0, 1.0);
      }
    }

    // 3D Softbox Depth: subtle local S-curve + local Clarity micro-contrast + natural skin saturation compensation
    if (mask > 0.0005 && (depth > 0.001 || subj > 0.001)) {
      if (depth > 0.001) {
        // Smooth S-curve anchored at 0, 0.5, 1
        col = clamp(col - sin(col * 6.2831853) * (0.042 * depth * mask), 0.0, 1.0);
        // Subtle 4-tap local Clarity inside subject mask for sculpted dimensional lighting
        float dr = 5.0;
        vec3 dMean = (
          texture2D(uImage, clamp(vUv + vec2( dr,  0.0) * uTexelSize, 0.0, 1.0)).rgb +
          texture2D(uImage, clamp(vUv + vec2(-dr,  0.0) * uTexelSize, 0.0, 1.0)).rgb +
          texture2D(uImage, clamp(vUv + vec2( 0.0,  dr) * uTexelSize, 0.0, 1.0)).rgb +
          texture2D(uImage, clamp(vUv + vec2( 0.0, -dr) * uTexelSize, 0.0, 1.0)).rgb
        ) * 0.25;
        float dDiff = getLuma(tex.rgb) - getLuma(dMean);
        float dLum = getLuma(col);
        float dMid = 4.0 * dLum * (1.0 - dLum);
        col = clamp(col + vec3(dDiff * depth * mask * 0.38 * dMid), 0.0, 1.0);
      }
      if (subj > 0.001) {
        // Natural saturation compensation so brightened skin stays healthy instead of chalky/pale
        float cLum = getLuma(col);
        float satComp = 1.0 + subj * (0.12 + 0.16 * depth) * mask * max(litPlane, 0.25);
        col = clamp(mix(vec3(cLum), col, satComp), 0.0, 1.0);
      }
    }

    if (warmth > 0.0005 && mask > 0.0005) {
      float wLum = getLuma(col);
      float midW = 4.0 * wLum * (1.0 - wLum);
      float wAmt = mask * warmth * midW;
      col.r = clamp(col.r + wAmt * 0.14, 0.0, 1.0);
      col.g = clamp(col.g + wAmt * 0.042, 0.0, 1.0);
      col.b = clamp(col.b - wAmt * 0.125, 0.0, 1.0);
    }

    if (abs(bg) > 0.001 && bgMask > 0.0005) {
      float bGamma = exp(-bg * 0.95 * bgMask);
      vec3 bAdj = pow(max(col, vec3(0.0001)), vec3(bGamma));
      float bLum = getLuma(col);
      float bHiProt = smoothstep(0.78, 1.0, bLum) * max(0.0, bg) * 0.35 * bgMask;
      col = clamp(mix(bAdj, col, bHiProt), 0.0, 1.0);
      if (bg < -0.001) {
        // Subtle 20% background saturation convergence when darkening to enhance 3D spatial separation
        float bgLum = getLuma(col);
        float bgSat = max(0.0, 1.0 + bg * 0.20 * bgMask);
        col = clamp(mix(vec3(bgLum), col, bgSat), 0.0, 1.0);
      }
    }
  }

  vec2 uvScale = aspectRatio >= 1.0 ? vec2(1.0 / aspectRatio, 1.0) : vec2(1.0, aspectRatio);

  // 7b. Clarity (resolution-independent midtone local micro-contrast)
  if (abs(uClarity) > 0.001) {
    vec3 blurSum = vec3(0.0);
    vec2 cr1 = uvScale * 0.004;
    vec2 cr2 = uvScale * 0.011;
    blurSum += texture2D(uImage, clamp(sUv + vec2( cr1.x,  0.0), 0.0, 1.0)).rgb;
    blurSum += texture2D(uImage, clamp(sUv + vec2(-cr1.x,  0.0), 0.0, 1.0)).rgb;
    blurSum += texture2D(uImage, clamp(sUv + vec2( 0.0,  cr1.y), 0.0, 1.0)).rgb;
    blurSum += texture2D(uImage, clamp(sUv + vec2( 0.0, -cr1.y), 0.0, 1.0)).rgb;
    blurSum += texture2D(uImage, clamp(sUv + vec2( cr2.x,  cr2.y), 0.0, 1.0)).rgb;
    blurSum += texture2D(uImage, clamp(sUv + vec2(-cr2.x,  cr2.y), 0.0, 1.0)).rgb;
    blurSum += texture2D(uImage, clamp(sUv + vec2( cr2.x, -cr2.y), 0.0, 1.0)).rgb;
    blurSum += texture2D(uImage, clamp(sUv + vec2(-cr2.x, -cr2.y), 0.0, 1.0)).rgb;
    vec3 localMean = blurSum * 0.125;
    float lDiff = getLuma(tex.rgb) - getLuma(localMean);
    float lum = getLuma(col);
    float midWeight = 4.0 * lum * (1.0 - lum);
    col = clamp(col + vec3(lDiff * uClarity * 1.15 * midWeight), 0.0, 1.0);
  }

  // 7c. Sharpen (resolution-aware edge-preserving Unsharp Mask)
  if (uSharpen > 0.001) {
    float shortEdgePx = 1.0 / max(max(uTexelSize.x, uTexelSize.y), 1e-6);
    float sr = clamp(shortEdgePx / 1100.0, 1.15, 3.2);
    vec3 nSum =
      texture2D(uImage, clamp(sUv + vec2( sr,  0.0) * uTexelSize, 0.0, 1.0)).rgb +
      texture2D(uImage, clamp(sUv + vec2(-sr,  0.0) * uTexelSize, 0.0, 1.0)).rgb +
      texture2D(uImage, clamp(sUv + vec2( 0.0,  sr) * uTexelSize, 0.0, 1.0)).rgb +
      texture2D(uImage, clamp(sUv + vec2( 0.0, -sr) * uTexelSize, 0.0, 1.0)).rgb;
    float hp = getLuma(tex.rgb) - getLuma(nSum * 0.25);
    float edgeMask = smoothstep(0.008, 0.045, abs(hp));
    col = clamp(col + vec3(hp * uSharpen * 1.85 * edgeMask), 0.0, 1.0);
  }

  // 8. Dual-Mode Optical Glow: Film Red Halation (0) & Black Pro-Mist (1) with 3-ring staggered 24-tap gather
  if (uHalation > 0.001) {
    float baseSpan = 0.008 + clamp(uHalationRadius, 0.2, 1.0) * 0.052;
    float isProMist = step(0.5, uHalationMode);
    float thLow = mix(0.50, 0.40, isProMist);
    float thHigh = mix(0.88, 0.84, isProMist);

    vec3 ring1 = vec3(0.0);
    vec3 ring2 = vec3(0.0);
    vec3 ring3 = vec3(0.0);

    for (int i = 0; i < 8; i++) {
      float fi = float(i);
      // Ring 1 (inner, tight core)
      float a1 = fi * 0.78539816;
      vec2 d1 = vec2(cos(a1), sin(a1)) * (baseSpan * 0.26) * uvScale;
      vec3 s1 = texture2D(uImage, clamp(vUv + d1, 0.0, 1.0)).rgb;
      ring1 += s1 * smoothstep(thLow, thHigh, getLuma(s1));

      // Ring 2 (mid, staggered by pi/8)
      float a2 = fi * 0.78539816 + 0.39269908;
      vec2 d2 = vec2(cos(a2), sin(a2)) * (baseSpan * 0.58) * uvScale;
      vec3 s2 = texture2D(uImage, clamp(vUv + d2, 0.0, 1.0)).rgb;
      ring2 += s2 * smoothstep(thLow, thHigh, getLuma(s2));

      // Ring 3 (outer, staggered by pi/16 for smooth wide scatter without ring ghosting)
      float a3 = fi * 0.78539816 + 0.19634954;
      vec2 d3 = vec2(cos(a3), sin(a3)) * baseSpan * uvScale;
      vec3 s3 = texture2D(uImage, clamp(vUv + d3, 0.0, 1.0)).rgb;
      ring3 += s3 * smoothstep(thLow, thHigh, getLuma(s3));
    }

    ring1 *= 0.125;
    ring2 *= 0.125;
    ring3 *= 0.125;

    if (isProMist < 0.5) {
      // Film Red Halation (CineStill 800T / Kodak 2383): warm amber core + deep crimson-red outer scatter
      vec3 coreBloom = ring1 * vec3(1.24, 0.64, 0.30);
      vec3 redScatter = (ring2 * 0.64 + ring3 * 0.36) * vec3(1.38, 0.24, 0.11);
      vec3 halationGlow = coreBloom * 0.48 + redScatter * 0.58;
      col = 1.0 - (1.0 - col) * (1.0 - clamp(halationGlow * uHalation * 1.45, 0.0, 0.85));
    } else {
      // Black Pro-Mist 1/4: dreamy neutral-white highlight bloom preserving source color + soft veil
      vec3 mistRaw = ring1 * 0.46 + ring2 * 0.35 + ring3 * 0.19;
      vec3 mistNeutral = vec3(getLuma(mistRaw)) * vec3(1.02, 1.0, 0.97);
      vec3 mistBloom = mix(mistRaw, mistNeutral, 0.36);
      col = 1.0 - (1.0 - col) * (1.0 - clamp(mistBloom * uHalation * 1.35, 0.0, 0.78));
      col = clamp(col + vec3(0.042 * uHalation * (1.0 - getLuma(col))), 0.0, 1.0);
    }
  }

  // 9. Procedural Film Light Leaks (Screen blend, zero external assets)
  if (uLeakStyle > 0.5 && uLeakIntensity > 0.001) {
    vec2 luv = vec2(
      mix(vUv.x, 1.0 - vUv.x, uLeakFlip.x),
      mix(vUv.y, 1.0 - vUv.y, uLeakFlip.y)
    );
    float sft = (uLeakSeed - 0.5) * 0.14;
    // Smooth low-frequency organic value noise
    vec2 np = luv * vec2(3.2, 2.4) + vec2(uLeakSeed * 7.3, uLeakSeed * 4.1);
    vec2 ni = floor(np);
    vec2 nf = fract(np);
    vec2 nu = nf * nf * (3.0 - 2.0 * nf);
    float n1 = mix(
      mix(hash12(ni), hash12(ni + vec2(1.0, 0.0)), nu.x),
      mix(hash12(ni + vec2(0.0, 1.0)), hash12(ni + vec2(1.0, 1.0)), nu.x),
      nu.y
    );
    vec2 np2 = luv * vec2(6.5, 5.2) + vec2(uLeakSeed * 13.1, 2.7);
    vec2 ni2 = floor(np2);
    vec2 nf2 = fract(np2);
    vec2 nu2 = nf2 * nf2 * (3.0 - 2.0 * nf2);
    float n2 = mix(
      mix(hash12(ni2), hash12(ni2 + vec2(1.0, 0.0)), nu2.x),
      mix(hash12(ni2 + vec2(0.0, 1.0)), hash12(ni2 + vec2(1.0, 1.0)), nu2.x),
      nu2.y
    );
    float organic = 0.72 + 0.36 * (n1 * 0.68 + n2 * 0.32);

    vec3 leak = vec3(0.0);
    if (uLeakStyle < 1.5) {
      // 1. 側邊橘紅條 (Classic 35mm film-back vertical orange-red stripe)
      float xDist = abs(luv.x - (0.08 + sft * 0.4));
      float core = exp(-pow(xDist / 0.075, 2.0));
      float halo = exp(-pow(max(0.0, luv.x - 0.02) / 0.26, 2.0));
      float vMod = 0.68 + 0.32 * exp(-pow((luv.y - (0.48 + sft)) / 0.46, 2.0));
      leak = (vec3(1.0, 0.26, 0.06) * halo * 0.78 + vec3(1.0, 0.62, 0.16) * core * 0.65) * vMod * organic;
    } else if (uLeakStyle < 2.5) {
      // 2. 雙側燃燒紅 (Lomography dual-edge red-orange burn)
      float leftEdge = exp(-pow(luv.x / 0.22, 2.0)) * (0.65 + 0.35 * exp(-pow((luv.y - (0.36 + sft)) / 0.45, 2.0)));
      float rightEdge = exp(-pow((1.0 - luv.x) / 0.24, 2.0)) * (0.65 + 0.35 * exp(-pow((luv.y - (0.64 - sft)) / 0.45, 2.0)));
      leak = (vec3(1.0, 0.18, 0.06) * leftEdge * 0.92 + vec3(1.0, 0.42, 0.10) * rightEdge * 0.85) * organic;
    } else if (uLeakStyle < 3.5) {
      // 3. 斜角暖陽 (Warm diagonal amber sunbeam from corner)
      vec2 d = (luv - vec2(-0.04 + sft * 0.3, -0.04)) * vec2(0.85, 1.15);
      float diag = exp(-pow(length(d) / 0.62, 2.0));
      float ray = exp(-pow(abs((luv.x * 0.72 - luv.y * 0.58) + sft * 0.3) / 0.28, 2.0)) * smoothstep(1.0, 0.05, luv.x + luv.y * 0.6);
      leak = (vec3(1.0, 0.76, 0.32) * diag * 0.76 + vec3(1.0, 0.44, 0.14) * ray * 0.48) * organic;
    } else if (uLeakStyle < 4.5) {
      // 4. 片頭燒灼 (Intense cinema film-leader burn)
      float edge = exp(-pow(max(0.0, luv.x + luv.y * 0.22 - (0.06 + sft * 0.35)) / 0.28, 2.0));
      float hot = exp(-pow(max(0.0, luv.x + luv.y * 0.18 - 0.02) / 0.11, 2.0));
      float crimson = exp(-pow(max(0.0, luv.x - 0.05) / 0.48, 2.0)) * 0.55;
      leak = (vec3(0.82, 0.09, 0.04) * crimson + vec3(1.0, 0.28, 0.05) * edge * 0.88 + vec3(1.0, 0.86, 0.42) * hot * 0.68) * organic;
    } else if (uLeakStyle < 5.5) {
      // 5. 夢幻青粉 (Dreamy vintage magenta-rose & cool cyan veil)
      float pink = exp(-pow(length((luv - vec2(0.14 + sft * 0.5, 0.18)) * vec2(1.0, 0.85)) / 0.52, 2.0));
      float cyan = exp(-pow(length((luv - vec2(0.88 - sft * 0.4, 0.78)) * vec2(0.95, 1.0)) / 0.56, 2.0));
      leak = (vec3(1.0, 0.36, 0.66) * pink * 0.78 + vec3(0.22, 0.82, 0.96) * cyan * 0.68) * organic;
    } else {
      // 6. 老相機光斑 (Irregular warm vintage camera orbs & soft flares)
      float orb1 = exp(-pow(length((luv - vec2(0.22 + sft, 0.74 - sft * 0.5)) * vec2(1.15, 0.95)) / 0.26, 2.0));
      float orb2 = exp(-pow(length((luv - vec2(0.46 - sft * 0.6, 0.52 + sft * 0.5)) * vec2(1.0, 1.25)) / 0.19, 2.0));
      float orb3 = exp(-pow(length((luv - vec2(0.76 + sft * 0.4, 0.24)) * vec2(0.9, 1.1)) / 0.30, 2.0));
      leak = (vec3(1.0, 0.72, 0.24) * orb1 * 0.82 + vec3(1.0, 0.46, 0.16) * orb2 * 0.56 + vec3(1.0, 0.84, 0.46) * orb3 * 0.52) * organic;
    }

    // Subtle hue warmth variation driven by seed
    vec3 seedTint = mix(vec3(1.06, 0.97, 0.92), vec3(0.96, 1.02, 1.08), uLeakSeed);
    leak = clamp(leak * seedTint * uLeakIntensity * 0.92, 0.0, 0.92);
    // Screen blend mode (preserves darks cleanly without muddying the image)
    col = 1.0 - (1.0 - col) * (1.0 - leak);
  }

  // 10. Real Silver-Halide Organic Film Grain (resolution-independent, dual-frequency Gaussian)
  if (uGrain > 0.001) {
    float lum = getLuma(col);
    // Protect pure blacks from turning muddy grey and attenuate bright skies / highlights
    float shadowMask = smoothstep(0.02, 0.22, lum);
    float highlightMask = 1.0 - smoothstep(0.62, 0.96, lum) * 0.72;
    float toneMask = shadowMask * highlightMask;

    // Short-edge normalized coordinates so 2880px preview & 6000px export match identically
    float aspect = uTexelSize.y / max(uTexelSize.x, 0.00001);
    vec2 normUv = aspect >= 1.0
      ? vec2(vUv.x * aspect, vUv.y)
      : vec2(vUv.x, vUv.y / max(aspect, 0.0001));

    // Grain size: 0 = ultra-fine ISO 100 (1350), 0.35 = fine 35mm (~840), 0.5 = ISO 400 (~680), 1.0 = coarse (340)
    float density = mix(1350.0, 340.0, pow(clamp(uGrainSize, 0.0, 1.0), 0.78));
    vec2 gp = normUv * density;

    // Dual-frequency stacking: primary silver-halide crystals (68%) + fine micro-texture (32%)
    float primary = gaussianSmoothNoise(gp);
    float fine = gaussianSmoothNoise(gp * 2.15 + vec2(127.1, 311.7));
    float gLuma = primary * 0.68 + fine * 0.32;

    // Subtle 15% natural color silver-halide chroma variation
    vec3 gChroma = vec3(
      smoothNoise(gp * 0.92 + vec2(19.4, 71.2)) - 0.5,
      smoothNoise(gp * 0.92 + vec2(63.1, 29.8)) - 0.5,
      smoothNoise(gp * 0.92 + vec2(41.7, 94.3)) - 0.5
    ) * 2.0;
    vec3 grainVec = vec3(gLuma) + gChroma * 0.15;

    // Soft-light / multiplicative organic emulsion modulation
    float strength = uGrain * 0.115 * toneMask;
    vec3 softMod = col * (1.0 + grainVec * strength * 1.45) + grainVec * strength * 0.28 * (1.0 - col);
    col = clamp(softMod, 0.0, 1.0);
  }

  // 11. Optical Vignette (rich cinematic lens falloff with clear 0..100 dynamic range)
  if (uVignette > 0.001) {
    vec2 d = vUv - 0.5;
    float dist = length(d) * 1.4142;
    float vig = smoothstep(0.28, 0.98, dist);
    float vigCurve = mix(vig * vig, vig, 0.45);
    col *= max(0.04, 1.0 - vigCurve * uVignette * 0.92);
  }

  gl_FragColor = vec4(col, tex.a);
}
`;

/**
 * A filter switch in the live preview: fade from `fromLut` to the newly
 * selected LUT. `mix` runs 0 → 1 (0 = old look, 1 = new look).
 */
export type LutCrossfade = {
  fromLut: Lut3D;
  fromKey: string;
  mix: number;
};

export class WebGLLutRenderer {
  private canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private imgTex: WebGLTexture | null = null;
  private lutTex: WebGLTexture | null = null;
  private lutPrevTex: WebGLTexture | null = null;
  private currentLutKey = '';
  private currentLutSize = 17;
  private prevLutKey = '';
  private prevLutSize = 17;
  private currentSource: CanvasImageSource | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private disposed = false;
  private readonly onContextLost = (e: Event) => {
    e.preventDefault();
    this.gl = null;
    this.program = null;
    this.imgTex = null;
    this.lutTex = null;
    this.lutPrevTex = null;
    this.currentSource = null;
    this.currentLutKey = '';
    this.prevLutKey = '';
    this.uniforms = {};
  };
  private readonly onContextRestored = () => {
    if (!this.disposed) this.initGL();
  };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.canvas.addEventListener('webglcontextlost', this.onContextLost, false);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestored, false);
    this.initGL();
  }

  public dispose() {
    this.disposed = true;
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost, false);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored, false);
    const gl = this.gl;
    if (gl) {
      if (this.imgTex) gl.deleteTexture(this.imgTex);
      if (this.lutTex) gl.deleteTexture(this.lutTex);
      if (this.lutPrevTex) gl.deleteTexture(this.lutPrevTex);
      if (this.program) gl.deleteProgram(this.program);
      const lose = gl.getExtension('WEBGL_lose_context');
      lose?.loseContext();
    }
    this.gl = null;
    this.program = null;
    this.imgTex = null;
    this.lutTex = null;
    this.lutPrevTex = null;
    this.currentSource = null;
    this.currentLutKey = '';
    this.prevLutKey = '';
    this.uniforms = {};
  }

  public isWebGLReady(): boolean {
    return this.gl !== null && this.program !== null;
  }

  public getMaxTextureSize(): number {
    if (!this.gl) return 2880;
    const maxTex = Number(this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE));
    return Number.isFinite(maxTex) && maxTex > 0 ? maxTex : 2880;
  }

  public getCanvas(): HTMLCanvasElement {
    return this.canvas;
  }

  private initGL() {
    const gl = this.canvas.getContext('webgl', {
      preserveDrawingBuffer: true,
      premultipliedAlpha: false,
      antialias: false,
    });
    if (!gl) return;

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return;
    }

    const prog = gl.createProgram();
    if (!prog) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return;
    }

    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const posLoc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const makeTex = () => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return t;
    };

    this.imgTex = makeTex();
    this.lutTex = makeTex();
    this.lutPrevTex = makeTex();
    // Give the crossfade texture a 1×1 placeholder so the sampler is always
    // "complete" (an empty texture makes browsers log a warning every draw).
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    this.prevLutKey = '';
    this.gl = gl;
    this.program = prog;

    const names = [
      'uImage', 'uLut', 'uLutSize', 'uLutPrev', 'uLutPrevSize', 'uLutMix', 'uTexelSize',
      'uLutIntensity', 'uSkinProtect', 'uExposure', 'uBrightness', 'uContrast', 'uHighlights', 'uShadows',
      'uTemperature', 'uTint', 'uSaturation', 'uFade',
      'uClarity', 'uSharpen', 'uHslHue', 'uHslSat',
      'uRelightEnabled', 'uRelightCenter', 'uRelightRadii', 'uRelightParams', 'uRelightDepth',
      'uGrain', 'uGrainSize', 'uHalation', 'uHalationMode', 'uHalationRadius', 'uVignette',
      'uLeakStyle', 'uLeakIntensity', 'uLeakFlip', 'uLeakSeed',
      'uBeautyParams', 'uHdEnhance', 'uFaceDetected',
      'uFaceBounds', 'uEyesPos', 'uEyesRadius', 'uJawPos', 'uMouthBounds',
    ];
    for (const name of names) {
      this.uniforms[name] = gl.getUniformLocation(prog, name);
    }
    gl.uniform1i(this.uniforms.uImage, 0);
    gl.uniform1i(this.uniforms.uLut, 1);
    gl.uniform1i(this.uniforms.uLutPrev, 2);
    gl.uniform1f(this.uniforms.uLutMix, 1);
  }

  public setSource(source: CanvasImageSource, width: number, height: number) {
    if (!this.gl || !this.imgTex) return;
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    if (this.currentSource === source) return;
    this.currentSource = source;
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.imgTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source as TexImageSource);
  }

  public invalidateSource() {
    this.currentSource = null;
  }

  public setLut(lut: Lut3D, cacheKey: string) {
    if (!this.gl || !this.lutTex) return;
    if (this.currentLutKey === cacheKey) return;
    this.currentLutKey = cacheKey;
    this.currentLutSize = lut.size;
    this.uploadLut(this.lutTex, 1, lut);
  }

  /** Upload the LUT a filter-switch crossfade fades away from (texture unit 2). */
  private setPrevLut(lut: Lut3D, cacheKey: string) {
    if (!this.gl || !this.lutPrevTex) return;
    if (this.prevLutKey === cacheKey) return;
    this.prevLutKey = cacheKey;
    this.prevLutSize = lut.size;
    this.uploadLut(this.lutPrevTex, 2, lut);
  }

  private uploadLut(tex: WebGLTexture, unit: number, lut: Lut3D) {
    const gl = this.gl;
    if (!gl) return;
    const packed = packLutTo2DStrip(lut);
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      packed.width,
      packed.height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      packed.pixels,
    );
  }

  public render(
    source: CanvasImageSource,
    width: number,
    height: number,
    lut: Lut3D,
    lutKey: string,
    adj: ShaderAdjustments,
    face?: FaceGeometry | null,
    lutFade?: LutCrossfade | null,
  ) {
    if (!this.gl || !this.program) {
      renderFallback2D(this.canvas, source, width, height, lut, adj, face);
      return;
    }

    this.setSource(source, width, height);
    this.setLut(lut, lutKey);
    // Only the live preview passes lutFade; exports/thumbnails never do, so
    // they always render the selected look at 100%.
    const fading = !!lutFade && lutFade.mix < 1 && lutFade.fromKey !== lutKey;
    if (fading && lutFade) this.setPrevLut(lutFade.fromLut, lutFade.fromKey);

    const gl = this.gl;
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.imgTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.lutTex);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.lutPrevTex);

    gl.uniform1f(this.uniforms.uLutSize, this.currentLutSize);
    gl.uniform1f(this.uniforms.uLutPrevSize, this.prevLutSize);
    gl.uniform1f(this.uniforms.uLutMix, fading && lutFade ? Math.max(0, lutFade.mix) : 1);
    gl.uniform2f(this.uniforms.uTexelSize, 1 / Math.max(1, width), 1 / Math.max(1, height));
    gl.uniform1f(this.uniforms.uLutIntensity, adj.lutIntensity / 100);
    gl.uniform1f(this.uniforms.uSkinProtect, (adj.skinProtect ?? 0) / 100);
    gl.uniform1f(this.uniforms.uExposure, (adj.exposure / 100) * 1.8);
    gl.uniform1f(this.uniforms.uBrightness, (adj.brightness ?? 0) / 100);
    gl.uniform1f(this.uniforms.uContrast, 1 + (adj.contrast / 100) * 0.65);
    gl.uniform1f(this.uniforms.uHighlights, (adj.highlights / 100) * 0.38);
    gl.uniform1f(this.uniforms.uShadows, adj.shadows / 100);
    gl.uniform1f(this.uniforms.uTemperature, (adj.temperature / 100) * 0.16);
    gl.uniform1f(this.uniforms.uTint, (adj.tint / 100) * 0.20);
    gl.uniform1f(this.uniforms.uSaturation, 1 + (adj.saturation / 100) * 0.9);
    gl.uniform1f(this.uniforms.uFade, (adj.fade / 100) * 0.14);
    gl.uniform1f(this.uniforms.uClarity, (adj.clarity ?? 0) / 100);
    gl.uniform1f(this.uniforms.uSharpen, (adj.sharpen ?? 0) / 100);
    gl.uniform4f(
      this.uniforms.uHslHue,
      (adj.hslRedHue ?? 0) / 100,
      (adj.hslOrangeHue ?? 0) / 100,
      (adj.hslGreenHue ?? 0) / 100,
      (adj.hslBlueHue ?? 0) / 100,
    );
    gl.uniform4f(
      this.uniforms.uHslSat,
      (adj.hslRedSat ?? 0) / 100,
      (adj.hslOrangeSat ?? 0) / 100,
      (adj.hslGreenSat ?? 0) / 100,
      (adj.hslBlueSat ?? 0) / 100,
    );
    const relightOn = !!adj.relightEnabled;
    const { rx, ry } = getRelightRadii(width, height, adj.relightSize ?? 48, adj.relightShape ?? 'portrait');
    gl.uniform1f(this.uniforms.uRelightEnabled, relightOn ? 1 : 0);
    gl.uniform2f(this.uniforms.uRelightCenter, adj.relightX ?? 0.5, adj.relightY ?? 0.5);
    gl.uniform2f(this.uniforms.uRelightRadii, rx, ry);
    gl.uniform4f(
      this.uniforms.uRelightParams,
      (adj.relightSubject ?? 0) / 100,
      (adj.relightBg ?? 0) / 100,
      (adj.relightWarmth ?? 0) / 100,
      (adj.relightFeather ?? 75) / 100,
    );
    gl.uniform1f(this.uniforms.uRelightDepth, (adj.relightDepth ?? 45) / 100);
    gl.uniform1f(this.uniforms.uGrain, adj.grain / 100);
    gl.uniform1f(this.uniforms.uGrainSize, (adj.grainSize ?? 35) / 100);
    gl.uniform1f(this.uniforms.uHalation, adj.halation / 100);
    gl.uniform1f(this.uniforms.uHalationMode, adj.halationMode === 'promist' ? 1 : 0);
    gl.uniform1f(this.uniforms.uHalationRadius, (adj.halationRadius ?? 50) / 100);
    gl.uniform1f(this.uniforms.uVignette, adj.vignette / 100);
    const leakMeta = LIGHT_LEAK_STYLES.find((s) => s.id === adj.lightLeakStyle);
    gl.uniform1f(this.uniforms.uLeakStyle, leakMeta ? leakMeta.index : 0);
    gl.uniform1f(this.uniforms.uLeakIntensity, (adj.lightLeakIntensity ?? 0) / 100);
    gl.uniform2f(this.uniforms.uLeakFlip, adj.lightLeakFlipH ? 1 : 0, adj.lightLeakFlipV ? 1 : 0);
    gl.uniform1f(this.uniforms.uLeakSeed, adj.lightLeakSeed ?? 0.35);

    const fg = face ?? EMPTY_FACE_GEOMETRY;
    gl.uniform4f(
      this.uniforms.uBeautyParams,
      (adj.beautySlim ?? 0) / 100,
      (adj.beautyEyes ?? 0) / 100,
      (adj.beautySmooth ?? 0) / 100,
      (adj.beautyBrightEyes ?? 0) / 100,
    );
    gl.uniform1f(this.uniforms.uHdEnhance, (adj.hdEnhance ?? 0) / 100);
    gl.uniform1f(this.uniforms.uFaceDetected, fg.detected ? 1 : 0);
    gl.uniform4f(this.uniforms.uFaceBounds, fg.faceCenterX, fg.faceCenterY, fg.faceRx, fg.faceRy);
    gl.uniform4f(this.uniforms.uEyesPos, fg.leftEyeX, fg.leftEyeY, fg.rightEyeX, fg.rightEyeY);
    gl.uniform2f(this.uniforms.uEyesRadius, fg.leftEyeR, fg.rightEyeR);
    gl.uniform4f(this.uniforms.uJawPos, fg.leftJawX, fg.leftJawY, fg.rightJawX, fg.rightJawY);
    gl.uniform4f(this.uniforms.uMouthBounds, fg.mouthX, fg.mouthY, fg.mouthRx, fg.mouthRy);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}

// ---------------------------------------------------------------------------
// 2D CPU Fallback (if WebGL is disabled in browser)
// ---------------------------------------------------------------------------

function clampLeak(v: number) {
  return v < 0 ? 0 : v > 0.92 ? 0.92 : v;
}

function computeLightLeakCpu(
  u: number,
  v: number,
  styleIdx: number,
  intensity: number,
  flipH: boolean,
  flipV: boolean,
  seed: number,
): [number, number, number] {
  const lx = flipH ? 1 - u : u;
  const ly = flipV ? 1 - v : v;
  const sft = (seed - 0.5) * 0.14;
  const organic = 0.85 + 0.15 * Math.sin(lx * 9.2 + seed * 6.28) * Math.cos(ly * 7.4 + seed * 4.1);
  let lr = 0;
  let lg = 0;
  let lb = 0;

  if (styleIdx === 1) {
    const core = Math.exp(-(((lx - (0.08 + sft * 0.4)) / 0.075) ** 2));
    const halo = Math.exp(-((Math.max(0, lx - 0.02) / 0.26) ** 2));
    const vMod = 0.68 + 0.32 * Math.exp(-(((ly - (0.48 + sft)) / 0.46) ** 2));
    lr = (1.0 * halo * 0.78 + 1.0 * core * 0.65) * vMod * organic;
    lg = (0.26 * halo * 0.78 + 0.62 * core * 0.65) * vMod * organic;
    lb = (0.06 * halo * 0.78 + 0.16 * core * 0.65) * vMod * organic;
  } else if (styleIdx === 2) {
    const lE = Math.exp(-((lx / 0.22) ** 2)) * (0.65 + 0.35 * Math.exp(-(((ly - (0.36 + sft)) / 0.45) ** 2)));
    const rE = Math.exp(-(((1 - lx) / 0.24) ** 2)) * (0.65 + 0.35 * Math.exp(-(((ly - (0.64 - sft)) / 0.45) ** 2)));
    lr = (1.0 * lE * 0.92 + 1.0 * rE * 0.85) * organic;
    lg = (0.18 * lE * 0.92 + 0.42 * rE * 0.85) * organic;
    lb = (0.06 * lE * 0.92 + 0.10 * rE * 0.85) * organic;
  } else if (styleIdx === 3) {
    const dx = (lx - (-0.04 + sft * 0.3)) * 0.85;
    const dy = (ly + 0.04) * 1.15;
    const diag = Math.exp(-((Math.hypot(dx, dy) / 0.62) ** 2));
    const ray =
      Math.exp(-(((lx * 0.72 - ly * 0.58 + sft * 0.3) / 0.28) ** 2)) *
      Math.max(0, Math.min(1, (1 - (lx + ly * 0.6)) / 0.95));
    lr = (1.0 * diag * 0.76 + 1.0 * ray * 0.48) * organic;
    lg = (0.76 * diag * 0.76 + 0.44 * ray * 0.48) * organic;
    lb = (0.32 * diag * 0.76 + 0.14 * ray * 0.48) * organic;
  } else if (styleIdx === 4) {
    const edge = Math.exp(-((Math.max(0, lx + ly * 0.22 - (0.06 + sft * 0.35)) / 0.28) ** 2));
    const hot = Math.exp(-((Math.max(0, lx + ly * 0.18 - 0.02) / 0.11) ** 2));
    const crimson = Math.exp(-((Math.max(0, lx - 0.05) / 0.48) ** 2)) * 0.55;
    lr = (0.82 * crimson + 1.0 * edge * 0.88 + 1.0 * hot * 0.68) * organic;
    lg = (0.09 * crimson + 0.28 * edge * 0.88 + 0.86 * hot * 0.68) * organic;
    lb = (0.04 * crimson + 0.05 * edge * 0.88 + 0.42 * hot * 0.68) * organic;
  } else if (styleIdx === 5) {
    const pink = Math.exp(-((Math.hypot(lx - (0.14 + sft * 0.5), (ly - 0.18) * 0.85) / 0.52) ** 2));
    const cyan = Math.exp(-((Math.hypot((lx - (0.88 - sft * 0.4)) * 0.95, ly - 0.78) / 0.56) ** 2));
    lr = (1.0 * pink * 0.78 + 0.22 * cyan * 0.68) * organic;
    lg = (0.36 * pink * 0.78 + 0.82 * cyan * 0.68) * organic;
    lb = (0.66 * pink * 0.78 + 0.96 * cyan * 0.68) * organic;
  } else if (styleIdx === 6) {
    const o1 = Math.exp(-((Math.hypot((lx - (0.22 + sft)) * 1.15, (ly - (0.74 - sft * 0.5)) * 0.95) / 0.26) ** 2));
    const o2 = Math.exp(-((Math.hypot(lx - (0.46 - sft * 0.6), (ly - (0.52 + sft * 0.5)) * 1.25) / 0.19) ** 2));
    const o3 = Math.exp(-((Math.hypot((lx - (0.76 + sft * 0.4)) * 0.9, (ly - 0.24) * 1.1) / 0.30) ** 2));
    lr = (1.0 * o1 * 0.82 + 1.0 * o2 * 0.56 + 1.0 * o3 * 0.52) * organic;
    lg = (0.72 * o1 * 0.82 + 0.46 * o2 * 0.56 + 0.84 * o3 * 0.52) * organic;
    lb = (0.24 * o1 * 0.82 + 0.16 * o2 * 0.56 + 0.46 * o3 * 0.52) * organic;
  }

  const tr = 1.06 + (0.96 - 1.06) * seed;
  const tg = 0.97 + (1.02 - 0.97) * seed;
  const tb = 0.92 + (1.08 - 0.92) * seed;
  const k = intensity * 0.92;
  return [clampLeak(lr * tr * k), clampLeak(lg * tg * k), clampLeak(lb * tb * k)];
}

function fractCpu(x: number) {
  return x - Math.floor(x);
}

function hash12Cpu(px: number, py: number) {
  let p3x = fractCpu(px * 0.1031);
  let p3y = fractCpu(py * 0.1031);
  let p3z = fractCpu(px * 0.1031);
  const d = p3x * (p3y + 33.33) + p3y * (p3z + 33.33) + p3z * (p3x + 33.33);
  p3x += d;
  p3y += d;
  p3z += d;
  return fractCpu((p3x + p3y) * p3z);
}

function smoothNoiseCpu(x: number, y: number) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash12Cpu(ix, iy);
  const b = hash12Cpu(ix + 1, iy);
  const c = hash12Cpu(ix, iy + 1);
  const d = hash12Cpu(ix + 1, iy + 1);
  const ab = a + (b - a) * ux;
  const cd = c + (d - c) * ux;
  return ab + (cd - ab) * uy;
}

function gaussianSmoothNoiseCpu(x: number, y: number) {
  const n1 = smoothNoiseCpu(x, y);
  const n2 = smoothNoiseCpu(x * 1.13 + 37.2, y * 1.13 + 17.9);
  const n3 = smoothNoiseCpu(x * 0.91 + 91.7, y * 0.91 + 53.4);
  return ((n1 + n2 + n3) / 3 - 0.5) * 2.45;
}

function smoothstepCpu(edge0: number, edge1: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function renderFallback2D(
  canvas: HTMLCanvasElement,
  source: CanvasImageSource,
  width: number,
  height: number,
  lut: Lut3D,
  adj: ShaderAdjustments,
  face?: FaceGeometry | null,
) {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  ctx.drawImage(source, 0, 0, width, height);
  const imgData = ctx.getImageData(0, 0, width, height);
  const px = imgData.data;
  const leakMeta = LIGHT_LEAK_STYLES.find((s) => s.id === adj.lightLeakStyle);
  const leakIdx = leakMeta ? leakMeta.index : 0;
  const leakInt = (adj.lightLeakIntensity ?? 0) / 100;
  const hasLeak = leakIdx > 0 && leakInt > 0.001;
  const flipH = !!adj.lightLeakFlipH;
  const flipV = !!adj.lightLeakFlipV;
  const seed = adj.lightLeakSeed ?? 0.35;

  const grainAmt = (adj.grain ?? 0) / 100;
  const hasGrain = grainAmt > 0.001;
  const grainSizeNorm = Math.max(0, Math.min(1, (adj.grainSize ?? 35) / 100));
  const grainDensity = 1350 + (340 - 1350) * Math.pow(grainSizeNorm, 0.78);
  const grainAspect = width / Math.max(1, height);

  const hdAmt = (adj.hdEnhance ?? 0) / 100;
  const smoothAmt = (adj.beautySmooth ?? 0) / 100;
  const brightEyesAmt = (adj.beautyBrightEyes ?? 0) / 100;
  const fg = face ?? EMPTY_FACE_GEOMETRY;
  const clarity = (adj.clarity ?? 0) / 100 + hdAmt * 0.45;
  const sharpen = (adj.sharpen ?? 0) / 100 + hdAmt * 0.75;
  void smoothAmt;
  void brightEyesAmt;
  void fg;
  const relightOn = !!adj.relightEnabled;
  const rCx = adj.relightX ?? 0.5;
  const rCy = adj.relightY ?? 0.5;
  const { rx: rRx, ry: rRy } = getRelightRadii(
    width,
    height,
    adj.relightSize ?? 48,
    adj.relightShape ?? 'portrait',
  );
  const rSubj = (adj.relightSubject ?? 0) / 100;
  const rDepth = (adj.relightDepth ?? 45) / 100;
  const rBg = (adj.relightBg ?? 0) / 100;
  const rWarmth = (adj.relightWarmth ?? 0) / 100;
  const rFeather = (adj.relightFeather ?? 75) / 100;
  const rInner = Math.max(0, 1 - rFeather * 0.92);
  const rOuter = 1 + rFeather * 0.85;
  const smoothstep = (e0: number, e1: number, val: number) => {
    const t = Math.max(0, Math.min(1, (val - e0) / Math.max(1e-5, e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  const shoulder = (val: number) =>
    val <= 0.78 ? Math.max(0, Math.min(1, val)) : 0.78 + 0.22 * (1 - Math.exp(-(val - 0.78) / 0.22));

  const needsLuma = Math.abs(clarity) > 0.001 || sharpen > 0.001 || (relightOn && rDepth > 0.001);
  const srcLuma = needsLuma ? new Float32Array(width * height) : null;
  if (srcLuma) {
    for (let p = 0; p < width * height; p += 1) {
      const i = p * 4;
      srcLuma[p] = (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
    }
  }

  for (let y = 0; y < height; y += 1) {
    const v = y / Math.max(1, height - 1);
    for (let x = 0; x < width; x += 1) {
      const u = x / Math.max(1, width - 1);
      const i = (y * width + x) * 4;
      let [r, g, b] = applyAdjustmentsToRgb(px[i] / 255, px[i + 1] / 255, px[i + 2] / 255, lut, adj);
      if (relightOn) {
        const dist = Math.hypot((u - rCx) / Math.max(0.01, rRx), (v - rCy) / Math.max(0.01, rRy));
        const mask = 1 - smoothstep(rInner, rOuter, dist);
        const bgMask = 1 - mask;
        let litPlane = 0;
        if (Math.abs(rSubj) > 0.001 && mask > 0.0005) {
          const sLum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          if (rSubj > 0) {
            litPlane = smoothstep(0.06, 0.36, sLum) * (1 - smoothstep(0.76, 0.98, sLum) * 0.65);
            const liftGain = 1 + rSubj * 0.85 * mask * litPlane;
            r = shoulder(r * liftGain);
            g = shoulder(g * liftGain);
            b = shoulder(b * liftGain);
          } else {
            const sGamma = Math.exp(-rSubj * 0.78 * mask);
            r = Math.max(0, Math.min(1, Math.pow(Math.max(0.0001, r), sGamma)));
            g = Math.max(0, Math.min(1, Math.pow(Math.max(0.0001, g), sGamma)));
            b = Math.max(0, Math.min(1, Math.pow(Math.max(0.0001, b), sGamma)));
          }
        }
        if (mask > 0.0005 && (rDepth > 0.001 || rSubj > 0.001)) {
          if (rDepth > 0.001) {
            const sAmp = 0.042 * rDepth * mask;
            r = Math.max(0, Math.min(1, r - Math.sin(r * 6.2831853) * sAmp));
            g = Math.max(0, Math.min(1, g - Math.sin(g * 6.2831853) * sAmp));
            b = Math.max(0, Math.min(1, b - Math.sin(b * 6.2831853) * sAmp));
            if (srcLuma) {
              const y0 = Math.max(0, y - 3);
              const y1 = Math.min(height - 1, y + 3);
              const x0 = Math.max(0, x - 3);
              const x1 = Math.min(width - 1, x + 3);
              const avg4 =
                (srcLuma[y * width + x0] +
                  srcLuma[y * width + x1] +
                  srcLuma[y0 * width + x] +
                  srcLuma[y1 * width + x]) *
                0.25;
              const dDiff = srcLuma[y * width + x] - avg4;
              const dLum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
              const dDelta = dDiff * rDepth * mask * 0.38 * 4 * dLum * (1 - dLum);
              r = Math.max(0, Math.min(1, r + dDelta));
              g = Math.max(0, Math.min(1, g + dDelta));
              b = Math.max(0, Math.min(1, b + dDelta));
            }
          }
          if (rSubj > 0.001) {
            const cLum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            const satComp = 1 + rSubj * (0.12 + 0.16 * rDepth) * mask * Math.max(litPlane, 0.25);
            r = Math.max(0, Math.min(1, cLum + (r - cLum) * satComp));
            g = Math.max(0, Math.min(1, cLum + (g - cLum) * satComp));
            b = Math.max(0, Math.min(1, cLum + (b - cLum) * satComp));
          }
        }
        if (rWarmth > 0.0005 && mask > 0.0005) {
          const wLum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          const wAmt = mask * rWarmth * 4 * wLum * (1 - wLum);
          r = Math.max(0, Math.min(1, r + wAmt * 0.14));
          g = Math.max(0, Math.min(1, g + wAmt * 0.042));
          b = Math.max(0, Math.min(1, b - wAmt * 0.125));
        }
        if (Math.abs(rBg) > 0.001 && bgMask > 0.0005) {
          const bGamma = Math.exp(-rBg * 0.95 * bgMask);
          const br = Math.pow(Math.max(0.0001, r), bGamma);
          const bgc = Math.pow(Math.max(0.0001, g), bGamma);
          const bb = Math.pow(Math.max(0.0001, b), bGamma);
          const bLum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          const bHiProt = smoothstep(0.78, 1, bLum) * Math.max(0, rBg) * 0.35 * bgMask;
          r = Math.max(0, Math.min(1, br + (r - br) * bHiProt));
          g = Math.max(0, Math.min(1, bgc + (g - bgc) * bHiProt));
          b = Math.max(0, Math.min(1, bb + (b - bb) * bHiProt));
          if (rBg < -0.001) {
            const bgLum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            const bgSat = Math.max(0, 1 + rBg * 0.2 * bgMask);
            r = Math.max(0, Math.min(1, bgLum + (r - bgLum) * bgSat));
            g = Math.max(0, Math.min(1, bgLum + (g - bgLum) * bgSat));
            b = Math.max(0, Math.min(1, bgLum + (b - bgLum) * bgSat));
          }
        }
      }
      if (srcLuma) {
        const minDim = Math.min(width, height);
        const centerL = srcLuma[y * width + x];
        let delta = 0;
        if (Math.abs(clarity) > 0.001) {
          const c1 = Math.max(2, Math.round(minDim * 0.004));
          const c2 = Math.max(4, Math.round(minDim * 0.011));
          const cx0 = Math.max(0, x - c1);
          const cx1 = Math.min(width - 1, x + c1);
          const cy0 = Math.max(0, y - c1);
          const cy1 = Math.min(height - 1, y + c1);
          const dx0 = Math.max(0, x - c2);
          const dx1 = Math.min(width - 1, x + c2);
          const dy0 = Math.max(0, y - c2);
          const dy1 = Math.min(height - 1, y + c2);
          const avg8 =
            (srcLuma[y * width + cx0] +
              srcLuma[y * width + cx1] +
              srcLuma[cy0 * width + x] +
              srcLuma[cy1 * width + x] +
              srcLuma[dy0 * width + dx0] +
              srcLuma[dy0 * width + dx1] +
              srcLuma[dy1 * width + dx0] +
              srcLuma[dy1 * width + dx1]) *
            0.125;
          const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          const midW = 4 * lum * (1 - lum);
          delta += (centerL - avg8) * clarity * 1.15 * midW;
        }
        if (sharpen > 0.001) {
          const sStep = Math.max(1, Math.round(Math.min(3.2, Math.max(1.15, minDim / 1100))));
          const sx0 = Math.max(0, x - sStep);
          const sx1 = Math.min(width - 1, x + sStep);
          const sy0 = Math.max(0, y - sStep);
          const sy1 = Math.min(height - 1, y + sStep);
          const avg4 =
            (srcLuma[y * width + sx0] +
              srcLuma[y * width + sx1] +
              srcLuma[sy0 * width + x] +
              srcLuma[sy1 * width + x]) *
            0.25;
          const hp = centerL - avg4;
          const edgeMask = smoothstep(0.008, 0.045, Math.abs(hp));
          delta += hp * sharpen * 1.85 * edgeMask;
        }
        if (delta !== 0) {
          r = Math.max(0, Math.min(1, r + delta));
          g = Math.max(0, Math.min(1, g + delta));
          b = Math.max(0, Math.min(1, b + delta));
        }
      }
      if (adj.halationMode === 'promist' && (adj.halation ?? 0) > 0.5) {
        const halAmt = Math.min(1, adj.halation / 100);
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const veil = 0.042 * halAmt * (1 - lum);
        r = Math.min(1, r + veil);
        g = Math.min(1, g + veil);
        b = Math.min(1, b + veil);
      }
      if (hasLeak) {
        const [lr, lg, lb] = computeLightLeakCpu(u, v, leakIdx, leakInt, flipH, flipV, seed);
        r = 1 - (1 - r) * (1 - lr);
        g = 1 - (1 - g) * (1 - lg);
        b = 1 - (1 - b) * (1 - lb);
      }
      if (hasGrain) {
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const shadowMask = smoothstepCpu(0.02, 0.22, lum);
        const highlightMask = 1 - smoothstepCpu(0.62, 0.96, lum) * 0.72;
        const toneMask = shadowMask * highlightMask;
        const nu = grainAspect >= 1 ? u * grainAspect : u;
        const nv = grainAspect >= 1 ? v : v / Math.max(grainAspect, 0.0001);
        const gx = nu * grainDensity;
        const gy = nv * grainDensity;
        const primary = gaussianSmoothNoiseCpu(gx, gy);
        const fine = gaussianSmoothNoiseCpu(gx * 2.15 + 127.1, gy * 2.15 + 311.7);
        const gLuma = primary * 0.68 + fine * 0.32;
        const cr = (smoothNoiseCpu(gx * 0.92 + 19.4, gy * 0.92 + 71.2) - 0.5) * 2;
        const cg = (smoothNoiseCpu(gx * 0.92 + 63.1, gy * 0.92 + 29.8) - 0.5) * 2;
        const cb = (smoothNoiseCpu(gx * 0.92 + 41.7, gy * 0.92 + 94.3) - 0.5) * 2;
        const gr = gLuma + cr * 0.15;
        const gg = gLuma + cg * 0.15;
        const gb = gLuma + cb * 0.15;
        const strength = grainAmt * 0.115 * toneMask;
        r = Math.max(0, Math.min(1, r * (1 + gr * strength * 1.45) + gr * strength * 0.28 * (1 - r)));
        g = Math.max(0, Math.min(1, g * (1 + gg * strength * 1.45) + gg * strength * 0.28 * (1 - g)));
        b = Math.max(0, Math.min(1, b * (1 + gb * strength * 1.45) + gb * strength * 0.28 * (1 - b)));
      }
      if ((adj.vignette ?? 0) > 0.1) {
        const vigAmt = Math.min(1, (adj.vignette ?? 0) / 100);
        const dist = Math.hypot(u - 0.5, v - 0.5) * 1.4142;
        const vig = smoothstepCpu(0.28, 0.98, dist);
        const vigCurve = vig * vig * 0.55 + vig * 0.45;
        const mult = Math.max(0.04, 1 - vigCurve * vigAmt * 0.92);
        r *= mult;
        g *= mult;
        b *= mult;
      }
      px[i] = Math.round(r * 255);
      px[i + 1] = Math.round(g * 255);
      px[i + 2] = Math.round(b * 255);
    }
  }
  ctx.putImageData(imgData, 0, 0);

  // 2D CPU fallback dual-mode Optical Glow (Film Red Halation | Black Pro-Mist)
  if ((adj.halation ?? 0) > 0.5) {
    const halAmt = Math.min(1, adj.halation / 100);
    const isProMist = adj.halationMode === 'promist';
    const radiusNorm = Math.max(0.2, Math.min(1, (adj.halationRadius ?? 50) / 100));
    const scale = Math.min(1, 360 / Math.max(width, height));
    const bw = Math.max(16, Math.round(width * scale));
    const bh = Math.max(16, Math.round(height * scale));
    const bloomCanvas = document.createElement('canvas');
    bloomCanvas.width = bw;
    bloomCanvas.height = bh;
    const bCtx = bloomCanvas.getContext('2d');
    if (bCtx) {
      bCtx.drawImage(canvas, 0, 0, bw, bh);
      const bImg = bCtx.getImageData(0, 0, bw, bh);
      const bpx = bImg.data;
      const thLow = isProMist ? 0.40 : 0.50;
      const thHigh = isProMist ? 0.84 : 0.88;
      for (let i = 0; i < bpx.length; i += 4) {
        const r = bpx[i] / 255;
        const g = bpx[i + 1] / 255;
        const b = bpx[i + 2] / 255;
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const m = smoothstepCpu(thLow, thHigh, lum);
        if (m <= 0.001) {
          bpx[i] = 0;
          bpx[i + 1] = 0;
          bpx[i + 2] = 0;
        } else if (isProMist) {
          const nw = lum * 1.01;
          bpx[i] = Math.min(255, Math.round((r * 0.64 + nw * 0.36) * m * 255));
          bpx[i + 1] = Math.min(255, Math.round((g * 0.64 + nw * 0.36) * m * 255));
          bpx[i + 2] = Math.min(255, Math.round((b * 0.64 + lum * 0.97 * 0.36) * m * 255));
        } else {
          bpx[i] = Math.min(255, Math.round(r * 1.38 * m * 255));
          bpx[i + 1] = Math.min(255, Math.round(g * 0.42 * m * 255));
          bpx[i + 2] = Math.min(255, Math.round(b * 0.18 * m * 255));
        }
      }
      bCtx.putImageData(bImg, 0, 0);
      const blurPx = Math.max(4, Math.round(Math.min(width, height) * (0.008 + radiusNorm * 0.048)));
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = Math.min(isProMist ? 0.78 : 0.85, halAmt * (isProMist ? 0.92 : 0.95));
      ctx.filter = `blur(${blurPx}px)`;
      ctx.drawImage(bloomCanvas, 0, 0, width, height);
      ctx.restore();
    }
  }
}

// ---------------------------------------------------------------------------
// Live Histogram computation (48 bins, downsampled for <1ms speed)
// ---------------------------------------------------------------------------

let histCanvas: HTMLCanvasElement | null = null;

export function computeHistogram(sourceCanvas: HTMLCanvasElement, bins = 48): HistogramData {
  if (!histCanvas) {
    histCanvas = document.createElement('canvas');
    histCanvas.width = 96;
    histCanvas.height = 96;
  }
  const ctx = histCanvas.getContext('2d', { willReadFrequently: true });
  const empty = {
    r: new Array(bins).fill(0),
    g: new Array(bins).fill(0),
    b: new Array(bins).fill(0),
    luma: new Array(bins).fill(0),
  };
  if (!ctx || sourceCanvas.width === 0 || sourceCanvas.height === 0) return empty;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sourceCanvas, 0, 0, 96, 96);
  const data = ctx.getImageData(0, 0, 96, 96).data;
  const r = new Array<number>(bins).fill(0);
  const g = new Array<number>(bins).fill(0);
  const b = new Array<number>(bins).fill(0);
  const luma = new Array<number>(bins).fill(0);
  const scale = (bins - 1) / 255;

  for (let i = 0; i < data.length; i += 4) {
    const rv = data[i];
    const gv = data[i + 1];
    const bv = data[i + 2];
    const lv = 0.2126 * rv + 0.7152 * gv + 0.0722 * bv;
    r[Math.round(rv * scale)] += 1;
    g[Math.round(gv * scale)] += 1;
    b[Math.round(bv * scale)] += 1;
    luma[Math.round(lv * scale)] += 1;
  }

  let maxVal = 1;
  for (let i = 0; i < bins; i += 1) {
    maxVal = Math.max(maxVal, r[i], g[i], b[i], luma[i]);
  }
  const norm = (arr: number[]) => arr.map((v) => Math.min(1, v / maxVal));
  return { r: norm(r), g: norm(g), b: norm(b), luma: norm(luma) };
}

// ---------------------------------------------------------------------------
// Film Frame & Classic Quartz Date Stamp Composer
// ---------------------------------------------------------------------------

export function formatQuartzDate(date = new Date()): string {
  const yy = String(date.getFullYear()).slice(-2);
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `'${yy} ${mm} ${dd}`;
}

const SEVEN_SEG_MAP: Record<string, readonly ('a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g')[]> = {
  '0': ['a', 'b', 'c', 'd', 'e', 'f'],
  '1': ['b', 'c'],
  '2': ['a', 'b', 'g', 'e', 'd'],
  '3': ['a', 'b', 'g', 'c', 'd'],
  '4': ['f', 'g', 'b', 'c'],
  '5': ['a', 'f', 'g', 'c', 'd'],
  '6': ['a', 'f', 'g', 'e', 'c', 'd'],
  '7': ['a', 'b', 'c'],
  '8': ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
  '9': ['a', 'b', 'c', 'd', 'f', 'g'],
  '-': ['g'],
};

function traceHSegment(ctx: CanvasRenderingContext2D, x1: number, x2: number, cy: number, halfT: number) {
  const bevel = Math.min(halfT * 0.92, (x2 - x1) * 0.25);
  ctx.beginPath();
  ctx.moveTo(x1, cy);
  ctx.lineTo(x1 + bevel, cy - halfT);
  ctx.lineTo(x2 - bevel, cy - halfT);
  ctx.lineTo(x2, cy);
  ctx.lineTo(x2 - bevel, cy + halfT);
  ctx.lineTo(x1 + bevel, cy + halfT);
  ctx.closePath();
}

function traceVSegment(ctx: CanvasRenderingContext2D, cx: number, y1: number, y2: number, halfT: number) {
  const bevel = Math.min(halfT * 0.92, (y2 - y1) * 0.25);
  ctx.beginPath();
  ctx.moveTo(cx, y1);
  ctx.lineTo(cx + halfT, y1 + bevel);
  ctx.lineTo(cx + halfT, y2 - bevel);
  ctx.lineTo(cx, y2);
  ctx.lineTo(cx - halfT, y2 - bevel);
  ctx.lineTo(cx - halfT, y1 + bevel);
  ctx.closePath();
}

function drawQuartz7SegmentDate(
  ctx: CanvasRenderingContext2D,
  text: string,
  rightX: number,
  bottomY: number,
  digitH: number,
) {
  const chars = Array.from(text);
  if (chars.length === 0) return;

  const digitW = digitH * 0.54;
  const charGap = digitH * 0.17;
  const baseThick = Math.max(1.5, digitH * 0.115);
  const segGap = Math.max(0.9, digitH * 0.042);

  const charAdvance = (ch: string) => {
    if (ch === ' ') return digitW * 0.56;
    if (ch === "'" || ch === ':' || ch === '.') return digitW * 0.34;
    if (ch === '-' || ch === '/') return digitW * 0.68;
    return digitW;
  };

  let totalW = 0;
  chars.forEach((ch, idx) => {
    totalW += charAdvance(ch);
    if (idx < chars.length - 1) totalW += charGap;
  });

  const renderPass = (thicknessScale: number) => {
    const halfT = baseThick * thicknessScale * 0.5;
    let cursorX = -totalW;
    const topY = -digitH;
    const midY = -digitH * 0.5;
    const botY = 0;

    for (const ch of chars) {
      const adv = charAdvance(ch);
      if (ch === ' ') {
        cursorX += adv + charGap;
        continue;
      }

      if (ch === "'") {
        const cx = cursorX + adv * 0.52;
        traceVSegment(ctx, cx, topY, topY + digitH * 0.31, halfT * 0.92);
        ctx.fill();
      } else if (ch === ':') {
        const cx = cursorX + adv * 0.5;
        const r = Math.max(1, halfT * 1.15);
        ctx.beginPath();
        ctx.arc(cx, topY + digitH * 0.32, r, 0, Math.PI * 2);
        ctx.arc(cx, topY + digitH * 0.68, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (ch === '.') {
        const cx = cursorX + adv * 0.5;
        const r = Math.max(1, halfT * 1.18);
        ctx.beginPath();
        ctx.arc(cx, botY - r, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (ch === '/') {
        const xLeft = cursorX + adv * 0.18;
        const xRight = cursorX + adv * 0.82;
        ctx.beginPath();
        ctx.moveTo(xRight - halfT * 0.85, topY + segGap);
        ctx.lineTo(xRight + halfT * 0.85, topY + segGap);
        ctx.lineTo(xLeft + halfT * 0.85, botY - segGap);
        ctx.lineTo(xLeft - halfT * 0.85, botY - segGap);
        ctx.closePath();
        ctx.fill();
      } else {
        const segs = SEVEN_SEG_MAP[ch];
        if (segs) {
          const leftX = cursorX + baseThick * 0.5;
          const rightSegX = cursorX + adv - baseThick * 0.5;
          const hLeft = leftX + segGap;
          const hRight = rightSegX - segGap;
          const vTopStart = topY + baseThick * 0.5 + segGap;
          const vTopEnd = midY - segGap;
          const vBotStart = midY + segGap;
          const vBotEnd = botY - baseThick * 0.5 - segGap;

          for (const seg of segs) {
            if (seg === 'a') traceHSegment(ctx, hLeft, hRight, topY + baseThick * 0.5, halfT);
            else if (seg === 'g') traceHSegment(ctx, hLeft, hRight, midY, halfT);
            else if (seg === 'd') traceHSegment(ctx, hLeft, hRight, botY - baseThick * 0.5, halfT);
            else if (seg === 'f') traceVSegment(ctx, leftX, vTopStart, vTopEnd, halfT);
            else if (seg === 'b') traceVSegment(ctx, rightSegX, vTopStart, vTopEnd, halfT);
            else if (seg === 'e') traceVSegment(ctx, leftX, vBotStart, vBotEnd, halfT);
            else if (seg === 'c') traceVSegment(ctx, rightSegX, vBotStart, vBotEnd, halfT);
            ctx.fill();
          }
        }
      }

      cursorX += adv + charGap;
    }
  };

  ctx.save();
  ctx.translate(rightX, bottomY);
  // Subtle 5° italic slant like 90s quartz date-back LED optics
  ctx.transform(1, 0, -Math.tan((5 * Math.PI) / 180), 1, 0, 0);
  ctx.globalCompositeOperation = 'screen';

  // Layer 1: Outer soft deep orange-red halation bloom
  ctx.shadowColor = 'rgba(255, 52, 0, 0.85)';
  ctx.shadowBlur = Math.max(5, digitH * 0.42);
  ctx.fillStyle = 'rgba(255, 52, 0, 0.72)';
  renderPass(1.18);

  // Layer 2: Mid amber-orange LED body
  ctx.shadowColor = 'rgba(255, 122, 24, 0.78)';
  ctx.shadowBlur = Math.max(2.5, digitH * 0.16);
  ctx.fillStyle = '#ff7a18';
  renderPass(1.0);

  // Layer 3: Ultra-thin bright warm yellow core filament
  ctx.shadowColor = 'rgba(255, 236, 180, 0.55)';
  ctx.shadowBlur = Math.max(1, digitH * 0.05);
  ctx.fillStyle = 'rgba(255, 236, 180, 0.92)';
  renderPass(0.42);

  ctx.restore();
}

function drawWatermark(
  ctx: CanvasRenderingContext2D,
  photoX: number,
  photoY: number,
  photoW: number,
  photoH: number,
  wm: WatermarkSettings,
  hasDateStamp: boolean,
) {
  if (!wm.enabled) return;
  const isImage = wm.type === 'image' && wm.imageCanvas && wm.imageCanvas.width > 0 && wm.imageCanvas.height > 0;
  const text = (wm.text || '').trim();
  if (!isImage && !text) return;

  const shortEdge = Math.min(photoW, photoH);
  const alpha = Math.max(0.1, Math.min(1, (wm.opacity ?? 65) / 100));
  const scaleNorm = Math.max(0.1, Math.min(1, (wm.scale ?? 38) / 100));
  const gapNorm = Math.max(0.2, Math.min(1, (wm.tileGap ?? 50) / 100));

  const fontSize = Math.max(12, Math.round(shortEdge * (0.018 + scaleNorm * 0.052)));
  const fontCss =
    wm.font === 'serif'
      ? `500 ${fontSize}px Georgia, "Playfair Display", "Noto Serif TC", serif`
      : wm.font === 'mono'
        ? `600 ${fontSize}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`
        : `600 ${fontSize}px -apple-system, BlinkMacSystemFont, "Noto Sans TC", sans-serif`;

  const fillColor =
    wm.color === 'black' ? '#111216' : wm.color === 'gold' ? '#f2c777' : '#ffffff';
  const shadowColor =
    wm.color === 'black' ? 'rgba(255, 255, 255, 0.28)' : 'rgba(0, 0, 0, 0.42)';

  let itemW = 0;
  let itemH = 0;
  if (isImage && wm.imageCanvas) {
    const targetLong = Math.max(20, shortEdge * (0.07 + scaleNorm * 0.24));
    const ratio = wm.imageCanvas.width / Math.max(1, wm.imageCanvas.height);
    if (ratio >= 1) {
      itemW = targetLong;
      itemH = targetLong / ratio;
    } else {
      itemH = targetLong;
      itemW = targetLong * ratio;
    }
  } else {
    ctx.save();
    ctx.font = fontCss;
    itemW = Math.max(12, ctx.measureText(text).width);
    itemH = fontSize * 1.15;
    ctx.restore();
  }

  const drawSingleCentered = (cx: number, cy: number) => {
    if (isImage && wm.imageCanvas) {
      ctx.drawImage(wm.imageCanvas, cx - itemW * 0.5, cy - itemH * 0.5, itemW, itemH);
    } else {
      ctx.fillText(text, cx, cy);
    }
  };

  ctx.save();
  // Clip strictly inside the photo bounds so watermark never bleeds onto Polaroid/Gallery borders
  ctx.beginPath();
  ctx.rect(photoX, photoY, photoW, photoH);
  ctx.clip();

  ctx.globalAlpha = alpha;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (!isImage) {
    ctx.font = fontCss;
    ctx.fillStyle = fillColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = shadowColor;
    ctx.shadowBlur = Math.max(2, Math.round(fontSize * 0.14));
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.max(1, Math.round(fontSize * 0.04));
  }

  if (wm.layout === 'tiled') {
    const centerX = photoX + photoW * 0.5;
    const centerY = photoY + photoH * 0.5;
    const diag = Math.hypot(photoW, photoH) * 0.68;
    const stepX = Math.max(itemW + shortEdge * (0.06 + gapNorm * 0.24), shortEdge * 0.18);
    const stepY = Math.max(itemH + shortEdge * (0.08 + gapNorm * 0.22), shortEdge * 0.16);

    ctx.translate(centerX, centerY);
    ctx.rotate((-30 * Math.PI) / 180);

    let rowIdx = 0;
    for (let y = -diag; y <= diag; y += stepY) {
      const stagger = rowIdx % 2 === 1 ? stepX * 0.5 : 0;
      for (let x = -diag - stepX; x <= diag + stepX; x += stepX) {
        drawSingleCentered(x + stagger, y);
      }
      rowIdx += 1;
    }
  } else {
    const padX = Math.round(shortEdge * 0.04);
    const padY = Math.round(shortEdge * 0.038);
    const dateLift = hasDateStamp && wm.position === 'br' ? Math.round(shortEdge * 0.062) : 0;
    let cx = photoX + photoW - padX - itemW * 0.5;
    let cy = photoY + photoH - padY - dateLift - itemH * 0.5;

    if (wm.position === 'bl') {
      cx = photoX + padX + itemW * 0.5;
      cy = photoY + photoH - padY - itemH * 0.5;
    } else if (wm.position === 'tr') {
      cx = photoX + photoW - padX - itemW * 0.5;
      cy = photoY + padY + itemH * 0.5;
    } else if (wm.position === 'tl') {
      cx = photoX + padX + itemW * 0.5;
      cy = photoY + padY + itemH * 0.5;
    } else if (wm.position === 'center') {
      cx = photoX + photoW * 0.5;
      cy = photoY + photoH * 0.5;
    }

    drawSingleCentered(cx, cy);
  }

  ctx.restore();
}

export function composeFramedCanvas(
  gradedCanvas: HTMLCanvasElement,
  options: ExportFrameOptions,
): HTMLCanvasElement {
  const w = gradedCanvas.width;
  const h = gradedCanvas.height;
  const shortEdge = Math.min(w, h);
  const out = document.createElement('canvas');

  let padTop = 0;
  let padSide = 0;
  let padBottom = 0;
  let bg = '#ffffff';

  if (options.frame === 'gallery') {
    padTop = Math.round(shortEdge * 0.055);
    padSide = padTop;
    padBottom = Math.round(shortEdge * 0.085);
    bg = '#f6f5f0';
  } else if (options.frame === 'polaroid') {
    padSide = Math.round(shortEdge * 0.058);
    padTop = Math.round(shortEdge * 0.062);
    padBottom = Math.round(shortEdge * 0.22);
    bg = '#faf8f3';
  } else if (options.frame === 'cinema') {
    padSide = Math.round(shortEdge * 0.03);
    padTop = Math.round(shortEdge * 0.085);
    padBottom = Math.round(shortEdge * 0.085);
    bg = '#0d0d0e';
  }

  out.width = w + padSide * 2;
  out.height = h + padTop + padBottom;
  const ctx = out.getContext('2d');
  if (!ctx) return gradedCanvas;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (options.frame !== 'none') {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, out.width, out.height);
  }

  ctx.drawImage(gradedCanvas, padSide, padTop, w, h);

  // Custom Watermark (Text or PNG/WebP Logo, Corner or -30° Tiled)
  if (options.watermark?.enabled) {
    drawWatermark(ctx, padSide, padTop, w, h, options.watermark, options.dateStamp);
  }

  // Subtle inner hairline for light frames
  if (options.frame === 'gallery' || options.frame === 'polaroid') {
    ctx.strokeStyle = 'rgba(0,0,0,0.08)';
    ctx.lineWidth = Math.max(1, Math.round(shortEdge * 0.0015));
    ctx.strokeRect(padSide, padTop, w, h);
  }

  // Authentic 90s 7-segment quartz LED glowing date stamp burned into the photo
  if (options.dateStamp) {
    const dateStr = options.dateText || formatQuartzDate();
    const digitH = Math.max(15, Math.round(shortEdge * 0.036));
    const rightX = padSide + w - Math.round(shortEdge * 0.042);
    const bottomY = padTop + h - Math.round(shortEdge * 0.038);
    drawQuartz7SegmentDate(ctx, dateStr, rightX, bottomY, digitH);
  }

  // Frame typography captions + optional EXIF metadata
  const caption = options.caption?.trim() || 'FILTERROOM';
  const exifText = options.exifText?.trim() || '';
  if (options.frame === 'gallery') {
    const fs = Math.max(11, Math.round(shortEdge * 0.022));
    ctx.textBaseline = 'middle';
    const baseY = padTop + h + padBottom * 0.54;
    if (exifText) {
      const exifFs = Math.max(10, Math.round(shortEdge * 0.0185));
      ctx.fillStyle = '#4a4844';
      ctx.font = `500 ${exifFs}px ui-monospace, "SF Mono", Menlo, monospace`;
      ctx.textAlign = 'left';
      ctx.fillText(exifText, padSide, baseY);
    }
    ctx.fillStyle = '#6f6c66';
    ctx.font = `500 ${fs}px -apple-system, BlinkMacSystemFont, "Noto Sans TC", sans-serif`;
    ctx.textAlign = 'right';
    ctx.fillText(caption.toUpperCase(), padSide + w, baseY);
  } else if (options.frame === 'polaroid') {
    const fs = Math.max(14, Math.round(shortEdge * 0.034));
    const titleY = exifText ? padTop + h + padBottom * 0.38 : padTop + h + padBottom * 0.48;
    ctx.fillStyle = '#2d2b28';
    ctx.font = `500 ${fs}px Georgia, "Playfair Display", serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(caption, padSide, titleY);

    const subFs = Math.max(11, Math.round(shortEdge * 0.022));
    ctx.fillStyle = '#8b867d';
    ctx.font = `400 ${subFs}px ui-monospace, Menlo, monospace`;
    ctx.textAlign = 'right';
    ctx.fillText(options.dateText || formatQuartzDate(), padSide + w, titleY);

    if (exifText) {
      const exifFs = Math.max(10, Math.round(shortEdge * 0.019));
      ctx.fillStyle = '#757068';
      ctx.font = `500 ${exifFs}px ui-monospace, "SF Mono", Menlo, monospace`;
      ctx.textAlign = 'left';
      ctx.fillText(exifText, padSide, padTop + h + padBottom * 0.72);
    }
  } else if (options.frame === 'cinema') {
    const fs = Math.max(10, Math.round(shortEdge * 0.02));
    ctx.fillStyle = '#d89b48';
    ctx.font = `600 ${fs}px ui-monospace, Menlo, monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`35MM  •  ${caption.toUpperCase()}`, padSide, padTop * 0.52);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#7c7b78';
    ctx.fillText('24A  ▸', padSide + w, padTop + h + padBottom * 0.5);
  }

  return out;
}

export function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality = 0.94): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('EXPORT_FAILED'))),
      mimeType,
      quality,
    );
  });
}

export function isMobilePhotoShareEnv(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const uaMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const coarseTouch =
    ('ontouchstart' in window || navigator.maxTouchPoints > 0) && window.innerWidth <= 1024;
  return uaMobile || coarseTouch;
}

/**
 * Save one or more exported image blobs:
 * - On mobile (iOS Safari / Android Chrome) with Web Share File API, opens the native
 *   system share sheet so users can tap "儲存影像 / Save Image" directly into the Photo Library.
 * - Falls back cleanly to standard <a download> on desktop or unsupported browsers.
 */
export async function saveImageBlobsToDevice(
  items: { blob: Blob; filename: string }[],
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (items.length === 0) return 'cancelled';

  if (
    isMobilePhotoShareEnv() &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function'
  ) {
    try {
      const files = items.map(
        ({ blob, filename }) =>
          new File([blob], filename, { type: blob.type || 'image/jpeg' }),
      );
      if (navigator.canShare({ files })) {
        await navigator.share({
          files,
          title: items.length === 1 ? items[0].filename : `Filterroom (${items.length} 張)`,
        });
        return 'shared';
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to standard anchor download if share failed (e.g. gesture timeout)
    }
  }

  for (let i = 0; i < items.length; i += 1) {
    const { blob, filename } = items[i];
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    if (i < items.length - 1) {
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  return 'downloaded';
}

export async function loadImageFile(file: File): Promise<{ bitmap: ImageBitmap; width: number; height: number }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  return { bitmap, width: bitmap.width, height: bitmap.height };
}

/** Fast alpha probe on a (usually already downscaled) canvas. */
export function canvasHasAlpha(canvas: HTMLCanvasElement, threshold = 250): boolean {
  const ctx = canvas.getContext('2d');
  if (!ctx || canvas.width === 0 || canvas.height === 0) return false;
  try {
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const step = Math.max(4, Math.floor(data.length / 80_000) * 4);
    for (let i = 3; i < data.length; i += step) {
      if (data[i] < threshold) return true;
    }
  } catch {
    return false;
  }
  return false;
}

let sharedExportCanvas: HTMLCanvasElement | null = null;
let sharedExportRenderer: WebGLLutRenderer | null = null;

export function getSharedExportRenderer(): { canvas: HTMLCanvasElement; renderer: WebGLLutRenderer } {
  if (!sharedExportCanvas) sharedExportCanvas = document.createElement('canvas');
  if (!sharedExportRenderer) sharedExportRenderer = new WebGLLutRenderer(sharedExportCanvas);
  return { canvas: sharedExportCanvas, renderer: sharedExportRenderer };
}

export function disposeSharedExportRenderer() {
  sharedExportRenderer?.dispose();
  sharedExportRenderer = null;
  sharedExportCanvas = null;
}
