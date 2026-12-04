import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SHADER_ADJUSTMENTS,
  createIdentityLut,
  exportCubeLutString,
  parseCubeLut,
  applyAdjustmentsToRgb,
} from './lut-engine';

function miniCube(title = 'Test'): string {
  return [
    `TITLE "${title}"`,
    'LUT_3D_SIZE 2',
    '0 0 0',
    '1 0 0',
    '0 1 0',
    '1 1 0',
    '0 0 1',
    '1 0 1',
    '0 1 1',
    '1 1 1',
    '',
  ].join('\n');
}

describe('parseCubeLut', () => {
  it('parses a 2³ identity-like cube', () => {
    const lut = parseCubeLut(miniCube('Mini'), 'fallback');
    expect(lut.size).toBe(2);
    expect(lut.title).toBe('Mini');
    expect(lut.data.length).toBe(2 * 2 * 2 * 3);
    expect(lut.data[0]).toBe(0);
    expect(lut.data[lut.data.length - 1]).toBe(1);
  });

  it('rejects NaN samples', () => {
    const bad = miniCube().replace('1 1 1', 'NaN 0 0');
    expect(() => parseCubeLut(bad)).toThrow(/INVALID_CUBE_FILE/);
  });

  it('rejects size mismatch', () => {
    expect(() => parseCubeLut('LUT_3D_SIZE 3\n0 0 0\n')).toThrow(/INVALID_CUBE_FILE/);
  });
});

describe('applyAdjustmentsToRgb', () => {
  it('leaves mid-gray unchanged with identity LUT and default color sliders except intensity mix', () => {
    const lut = createIdentityLut(17);
    const [r, g, b] = applyAdjustmentsToRgb(0.5, 0.5, 0.5, lut, {
      ...DEFAULT_SHADER_ADJUSTMENTS,
      lutIntensity: 100,
    });
    expect(r).toBeCloseTo(0.5, 3);
    expect(g).toBeCloseTo(0.5, 3);
    expect(b).toBeCloseTo(0.5, 3);
  });
});

describe('exportCubeLutString', () => {
  it('writes a valid 33³ header', () => {
    const lut = createIdentityLut(17);
    const cube = exportCubeLutString(lut, DEFAULT_SHADER_ADJUSTMENTS, 'Filterroom_test', 33);
    expect(cube).toContain('LUT_3D_SIZE 33');
    expect(cube).toContain('TITLE "Filterroom_test"');
    expect(cube.trim().split('\n').length).toBeGreaterThan(33 * 33);
  });
});
