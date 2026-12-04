import { describe, expect, it } from 'vitest';
import { BUILTIN_PRESETS } from './lut-presets';
import { getSliderResetValue, isSliderChanged } from './slider-defaults';

describe('preset inventory', () => {
  it('has 46 built-in looks, 37 cubes, 11 portrait presets', () => {
    expect(BUILTIN_PRESETS).toHaveLength(46);
    expect(BUILTIN_PRESETS.filter((p) => Boolean(p.lutUrl)).length).toBe(37);
    expect(BUILTIN_PRESETS.filter((p) => Boolean(p.recipe) && !p.lutUrl).length).toBe(9);
    expect(BUILTIN_PRESETS.filter((p) => p.category === 'portrait').length).toBe(11);
  });
});

describe('getSliderResetValue', () => {
  const portra800 = BUILTIN_PRESETS.find((p) => p.id === 'kodak-portra-800');
  const classic = BUILTIN_PRESETS.find((p) => p.id === 'fuji-classic-chrome');

  it('uses Portra 800 preset intensity and grain, not hardcoded 90 / 0', () => {
    expect(portra800).toBeDefined();
    if (!portra800) return;
    expect(getSliderResetValue('lutIntensity', portra800, 90)).toBe(portra800.defaultIntensity);
    expect(getSliderResetValue('lutIntensity', portra800, 90)).toBe(95);
    expect(getSliderResetValue('grain', portra800, 0)).toBe(18);
    expect(isSliderChanged('lutIntensity', 90, portra800, 90)).toBe(true);
    expect(isSliderChanged('lutIntensity', 95, portra800, 90)).toBe(false);
  });

  it('uses Classic Chrome vignette default', () => {
    expect(classic).toBeDefined();
    if (!classic) return;
    expect(getSliderResetValue('vignette', classic, 0)).toBe(8);
    expect(getSliderResetValue('exposure', classic, 0)).toBe(0);
  });
});
