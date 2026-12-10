import { describe, expect, it } from 'vitest';
import { clampPan, computePanBounds } from './pan-utils';

describe('computePanBounds', () => {
  it('returns zero bounds at zoom <= 1 (image fits the stage)', () => {
    expect(computePanBounds(1, 600, 400, 600, 400)).toEqual({ maxX: 0, maxY: 0 });
    expect(computePanBounds(0.5, 600, 400, 600, 400)).toEqual({ maxX: 0, maxY: 0 });
  });

  it('allows half the overflow at 150% zoom', () => {
    // 600px image at 1.5x = 900px in a 600px stage: 300px overflow, half = 150px.
    expect(computePanBounds(1.5, 600, 400, 600, 400)).toEqual({ maxX: 150, maxY: 100 });
  });

  it('returns zero when the zoomed image still fits', () => {
    expect(computePanBounds(1.5, 1000, 800, 600, 400)).toEqual({ maxX: 0, maxY: 0 });
  });
});

describe('clampPan', () => {
  it('clamps a 300px drag at 150% back inside the stage', () => {
    // This is the reported bug: dragging ~300px at 150% left only a narrow strip.
    expect(clampPan({ x: 300, y: 0 }, 1.5, 600, 400, 600, 400)).toEqual({ x: 150, y: 0 });
    expect(clampPan({ x: -300, y: -300 }, 1.5, 600, 400, 600, 400)).toEqual({ x: -150, y: -100 });
  });

  it('keeps small in-bounds pans untouched (1:1 drag)', () => {
    expect(clampPan({ x: 100, y: 50 }, 1.5, 600, 400, 600, 400)).toEqual({ x: 100, y: 50 });
  });

  it('resets pan to zero at zoom <= 1', () => {
    expect(clampPan({ x: 100, y: 50 }, 1, 600, 400, 600, 400)).toEqual({ x: 0, y: 0 });
  });
});
