import type { LutPreset } from './lut-presets';

/** Reset target for a numeric slider: preset film defaults, otherwise the control's spec default. */
export function getSliderResetValue(
  key: string,
  preset: Pick<
    LutPreset,
    'defaultIntensity' | 'defaultGrain' | 'defaultHalation' | 'defaultVignette' | 'recipe'
  >,
  specDefault: number,
): number {
  if (key === 'lutIntensity') return preset.defaultIntensity;
  if (key === 'grain') return preset.defaultGrain ?? preset.recipe?.defaultGrain ?? 0;
  if (key === 'halation') return preset.defaultHalation ?? preset.recipe?.defaultHalation ?? 0;
  if (key === 'vignette') return preset.defaultVignette ?? preset.recipe?.defaultVignette ?? 0;
  return specDefault;
}

export function isSliderChanged(
  key: string,
  value: number,
  preset: Pick<
    LutPreset,
    'defaultIntensity' | 'defaultGrain' | 'defaultHalation' | 'defaultVignette' | 'recipe'
  >,
  specDefault: number,
): boolean {
  return value !== getSliderResetValue(key, preset, specDefault);
}
