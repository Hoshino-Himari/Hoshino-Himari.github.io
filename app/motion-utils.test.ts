import { describe, expect, it } from 'vitest';
import { easeInOutCubic, easeOutCubic, transitionProgress } from './motion-utils';

describe('motion-utils', () => {
  it('easing curves start at 0, end at 1 and clamp outside 0..1', () => {
    for (const ease of [easeOutCubic, easeInOutCubic]) {
      expect(ease(0)).toBe(0);
      expect(ease(1)).toBe(1);
      expect(ease(-1)).toBe(0);
      expect(ease(2)).toBe(1);
    }
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5);
    // ease-out is ahead of linear early on (fast start, soft landing)
    expect(easeOutCubic(0.25)).toBeGreaterThan(0.25);
  });

  it('transitionProgress reports 1 when idle and clamps while running', () => {
    expect(transitionProgress(500, null, 200)).toBe(1);
    expect(transitionProgress(100, 100, 200)).toBe(0);
    expect(transitionProgress(200, 100, 200)).toBeCloseTo(0.5);
    expect(transitionProgress(999, 100, 200)).toBe(1);
    expect(transitionProgress(50, 100, 200)).toBe(0);
  });
});
