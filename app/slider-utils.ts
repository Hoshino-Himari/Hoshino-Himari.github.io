/**
 * Shared slider behaviour for every numeric slider in the app.
 *
 * Reported problems this fixes:
 * - A slider value could only be changed by dragging or by Arrow keys at
 *   +/-1 per press (0 -> 60 took 60 presses).
 * - Clicking the track jumped the value straight to the click position,
 *   so one click could darken/brighten the photo by a large amount
 *   (e.g. exposure ending up at -26 after a centre click + 5 Arrow presses).
 * - The "double-click the name to reset" rule was only in a small footnote.
 *
 * Keyboard: Arrow keys move by `step` (1 by default), Shift+Arrow moves by
 * 10x, PageUp/PageDown move by 10x, Home/End jump to min/max.
 * Track click: a click far from the current value moves at most `maxJump`
 * (default 10 units) toward the click position instead of jumping all the
 * way there, so a single click can never cause a large jump.
 */

export function clampSliderValue(value: number, min: number, max: number, step = 1): number {
  const clamped = Math.max(min, Math.min(max, value));
  if (step <= 0) return clamped;
  const rounded = Math.round(clamped / step) * step;
  // Avoid float artefacts like 0.30000000000000004 for step 0.1.
  const decimals = step < 1 ? Math.ceil(-Math.log10(step)) : 0;
  const fixed = decimals > 0 ? Number(rounded.toFixed(decimals)) : rounded;
  return Math.max(min, Math.min(max, fixed));
}

export function sliderKeyboardDelta(shiftKey: boolean, step = 1): number {
  return shiftKey ? step * 10 : step;
}

/** Next value after one keyboard step in `direction` (+1 / -1). */
export function sliderStepValue(
  current: number,
  direction: 1 | -1,
  min: number,
  max: number,
  step = 1,
  shiftKey = false,
): number {
  return clampSliderValue(current + direction * sliderKeyboardDelta(shiftKey, step), min, max, step);
}

/**
 * Value after clicking the track at `fraction` (0..1 across the track).
 * A click within `maxJump` of the current value jumps straight there;
 * a farther click only moves `maxJump` toward it, so one click can never
 * cause a large unexpected jump.
 */
export function trackClickValue(
  current: number,
  min: number,
  max: number,
  fraction: number,
  step = 1,
  maxJump = 10,
): number {
  const target = clampSliderValue(min + Math.max(0, Math.min(1, fraction)) * (max - min), min, max, step);
  if (Math.abs(target - current) <= maxJump) return target;
  const jumped = current + Math.sign(target - current) * maxJump;
  return clampSliderValue(jumped, min, max, step);
}

/** Parse a typed-in slider value; falls back to `fallback` when invalid. */
export function parseSliderNumberInput(raw: string, min: number, max: number, fallback: number, step = 1): number {
  const trimmed = raw.trim();
  if (trimmed === '') return fallback;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return fallback;
  return clampSliderValue(parsed, min, max, step);
}

/**
 * Text for the floating value bubble above a slider thumb. Bipolar sliders
 * (min < 0, e.g. exposure -100…100) show an explicit "+" for positive values
 * so "+20" and "-20" read as clearly opposite; decimals follow the step.
 */
export function formatSliderBubble(value: number, min: number, step = 1): string {
  const decimals = step > 0 && step < 1 ? Math.ceil(-Math.log10(step)) : 0;
  const text = decimals > 0 ? value.toFixed(decimals) : String(Math.round(value));
  return min < 0 && value > 0 ? `+${text}` : text;
}
