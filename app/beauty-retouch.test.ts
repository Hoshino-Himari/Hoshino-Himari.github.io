import { describe, expect, it } from 'vitest';
import {
  applyPortraitRetouchPixels,
  BEAUTY_PRESETS,
  getBeautyRetouchCacheKey,
  hasActiveCpuBeauty,
} from './beauty-retouch';
import { EMPTY_FACE_GEOMETRY, type FaceGeometry } from './face-beauty';
import { DEFAULT_SHADER_ADJUSTMENTS, type ShaderAdjustments } from './lut-engine';

function makeSkinImage(w: number, h: number, r = 215, g = 168, b = 142): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    buf[i * 4] = r;
    buf[i * 4 + 1] = g;
    buf[i * 4 + 2] = b;
    buf[i * 4 + 3] = 255;
  }
  return buf;
}

describe('beauty-retouch engine', () => {
  it('detects when CPU beauty retouch is active', () => {
    expect(hasActiveCpuBeauty(DEFAULT_SHADER_ADJUSTMENTS)).toBe(false);
    expect(hasActiveCpuBeauty({ ...DEFAULT_SHADER_ADJUSTMENTS, beautyBlemish: 50 })).toBe(true);
    expect(hasActiveCpuBeauty({ ...DEFAULT_SHADER_ADJUSTMENTS, beautySmooth: 30 })).toBe(true);
    expect(
      hasActiveCpuBeauty({
        ...DEFAULT_SHADER_ADJUSTMENTS,
        beautyHealSpots: [{ id: 's1', mode: 'spot', x: 0.5, y: 0.5, radius: 0.02, strength: 1 }],
      }),
    ).toBe(true);
  });

  it('produces distinct cache keys when sliders or manual spots change', () => {
    const k1 = getBeautyRetouchCacheKey('p1', 'c0', DEFAULT_SHADER_ADJUSTMENTS, EMPTY_FACE_GEOMETRY);
    const k2 = getBeautyRetouchCacheKey(
      'p1',
      'c0',
      { ...DEFAULT_SHADER_ADJUSTMENTS, beautyBlemish: 60 },
      EMPTY_FACE_GEOMETRY,
    );
    const k3 = getBeautyRetouchCacheKey(
      'p1',
      'c0',
      {
        ...DEFAULT_SHADER_ADJUSTMENTS,
        beautyHealSpots: [{ id: 's1', mode: 'spot', x: 0.4, y: 0.5, radius: 0.02, strength: 1 }],
      },
      EMPTY_FACE_GEOMETRY,
    );
    expect(k1).not.toBe(k2);
    expect(k2).not.toBe(k3);
  });

  it('heals an isolated red pimple on skin via auto blemish removal', () => {
    const w = 96;
    const h = 96;
    const rgba = makeSkinImage(w, h, 212, 166, 140);
    // Paint a small red pimple on the cheek at (34, 52)
    for (let y = 50; y <= 54; y++) {
      for (let x = 32; x <= 36; x++) {
        const idx = (y * w + x) * 4;
        rgba[idx] = 225;
        rgba[idx + 1] = 105;
        rgba[idx + 2] = 98;
      }
    }
    const beforeRedness = rgba[(52 * w + 34) * 4] - 0.5 * (rgba[(52 * w + 34) * 4 + 1] + rgba[(52 * w + 34) * 4 + 2]);
    const adj: ShaderAdjustments = { ...DEFAULT_SHADER_ADJUSTMENTS, beautyBlemish: 95 };
    const face: FaceGeometry = {
      ...EMPTY_FACE_GEOMETRY,
      detected: true,
      faceCenterX: 0.5,
      faceCenterY: 0.5,
      faceRx: 0.45,
      faceRy: 0.45,
      leftEyeX: 0.2,
      leftEyeY: 0.2,
      leftEyeR: 0.02,
      rightEyeX: 0.8,
      rightEyeY: 0.2,
      rightEyeR: 0.02,
      mouthX: 0.5,
      mouthY: 0.85,
      mouthRx: 0.04,
      mouthRy: 0.02,
    };
    applyPortraitRetouchPixels(rgba, w, h, adj, face);
    const afterRedness = rgba[(52 * w + 34) * 4] - 0.5 * (rgba[(52 * w + 34) * 4 + 1] + rgba[(52 * w + 34) * 4 + 2]);
    expect(afterRedness).toBeLessThan(beforeRedness * 0.78);
  });

  it('heals a manual tap spot cleanly without altering distant pixels', () => {
    const w = 80;
    const h = 80;
    const rgba = makeSkinImage(w, h, 210, 165, 140);
    // Paint a dark spot at (40, 40)
    for (let y = 39; y <= 41; y++) {
      for (let x = 39; x <= 41; x++) {
        const idx = (y * w + x) * 4;
        rgba[idx] = 95;
        rgba[idx + 1] = 65;
        rgba[idx + 2] = 55;
      }
    }
    const adj: ShaderAdjustments = {
      ...DEFAULT_SHADER_ADJUSTMENTS,
      beautyHealSpots: [{ id: 'tap1', mode: 'spot', x: 0.5, y: 0.5, radius: 0.06, strength: 1 }],
    };
    applyPortraitRetouchPixels(rgba, w, h, adj, EMPTY_FACE_GEOMETRY);
    // Center spot should be lifted close to surrounding skin
    expect(rgba[(40 * w + 40) * 4]).toBeGreaterThan(175);
    // Distant corner pixel must remain untouched
    expect(rgba[0]).toBe(210);
    expect(rgba[1]).toBe(165);
    expect(rgba[2]).toBe(140);
  });

  it('keeps all beauty presets within valid 0..100 slider ranges', () => {
    expect(BEAUTY_PRESETS.length).toBeGreaterThanOrEqual(4);
    for (const preset of BEAUTY_PRESETS) {
      for (const [, v] of Object.entries(preset.values)) {
        if (typeof v === 'number') {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(100);
        }
      }
    }
  });
});
