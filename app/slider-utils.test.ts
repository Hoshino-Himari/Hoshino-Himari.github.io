import { describe, expect, it } from 'vitest';
import {
  clampSliderValue,
  formatSliderBubble,
  parseSliderNumberInput,
  sliderStepValue,
  trackClickValue,
} from './slider-utils';

describe('sliderStepValue', () => {
  it('moves by 1 per Arrow press and by 10 with Shift', () => {
    expect(sliderStepValue(0, 1, -100, 100)).toBe(1);
    expect(sliderStepValue(0, 1, -100, 100, 1, true)).toBe(10);
    expect(sliderStepValue(0, -1, -100, 100, 1, true)).toBe(-10);
    // 0 -> 60 now takes 6 Shift+Arrow presses instead of 60 presses.
    expect(sliderStepValue(50, 1, -100, 100, 1, true)).toBe(60);
  });

  it('clamps at min/max and respects a 0.1 step', () => {
    expect(sliderStepValue(100, 1, -100, 100)).toBe(100);
    expect(sliderStepValue(0, 1, -45, 45, 0.1, true)).toBe(1);
    expect(sliderStepValue(0, 1, -45, 45, 0.1)).toBe(0.1);
  });
});

describe('trackClickValue', () => {
  it('jumps straight to a nearby click position', () => {
    // Exposure -100..100, click at 55% -> +10, only 10 away from 0.
    expect(trackClickValue(0, -100, 100, 0.55)).toBe(10);
  });

  it('moves at most 10 toward a far click instead of jumping all the way', () => {
    // Reported case: a centre-ish track click must not land the value at -26
    // (or anywhere far away) in one click.
    expect(trackClickValue(0, -100, 100, 0.37)).toBe(-10);
    expect(trackClickValue(0, -100, 100, 0.95)).toBe(10);
    expect(trackClickValue(50, 0, 100, 0)).toBe(40);
  });
});

describe('parseSliderNumberInput', () => {
  it('parses typed values and clamps them into range', () => {
    expect(parseSliderNumberInput('50', -100, 100, 0)).toBe(50);
    expect(parseSliderNumberInput('  -26 ', -100, 100, 0)).toBe(-26);
    expect(parseSliderNumberInput('999', -100, 100, 0)).toBe(100);
    expect(parseSliderNumberInput('abc', -100, 100, 7)).toBe(7);
    expect(parseSliderNumberInput('', -100, 100, 7)).toBe(7);
  });
});

describe('clampSliderValue', () => {
  it('rounds to the step without float artefacts', () => {
    expect(clampSliderValue(0.30000000000000004, -45, 45, 0.1)).toBe(0.3);
    expect(clampSliderValue(200, 0, 100)).toBe(100);
  });
});

describe('formatSliderBubble', () => {
  it('adds a + sign on bipolar sliders only', () => {
    expect(formatSliderBubble(20, -100)).toBe('+20');
    expect(formatSliderBubble(-20, -100)).toBe('-20');
    expect(formatSliderBubble(0, -100)).toBe('0');
    expect(formatSliderBubble(20, 0)).toBe('20');
  });

  it('follows the step for decimals', () => {
    expect(formatSliderBubble(0.3, 0, 0.1)).toBe('0.3');
    expect(formatSliderBubble(1, -5, 0.05)).toBe('+1.00');
    expect(formatSliderBubble(12.6, 0, 1)).toBe('13');
  });
});
