import { describe, expect, it } from 'vitest';
import {
  estimateExportSizeLabel,
  getGridLayoutSpec,
  getMissingSlotCount,
  getPipInsetInfo,
  isGapEffective,
  isLayoutForCount,
  resolveGridLayoutId,
} from './collage-engine';

describe('collage layout resolution (delete / bring-back consistency)', () => {
  it('keeps a layout whose category matches the photo count', () => {
    expect(resolveGridLayoutId('split-h', 2)).toBe('split-h');
    expect(resolveGridLayoutId('single-full', 1)).toBe('single-full');
  });

  it('resolves a stale 2-photo layout back to a 1-photo layout after delete + bring-back', () => {
    // The reported bug: preview was single-full while the "2 張" pill stayed
    // selected and no layout button was active.
    expect(resolveGridLayoutId('split-h', 1)).toBe('single-full');
    expect(resolveGridLayoutId('split-h', 0)).toBe('single-full');
    expect(isLayoutForCount('split-h', 1)).toBe(false);
    expect(isLayoutForCount('single-full', 1)).toBe(true);
  });

  it('falls back to the default layout for an unknown id', () => {
    expect(resolveGridLayoutId('no-such-layout', 2)).toBe('split-h');
    expect(getGridLayoutSpec('no-such-layout').id).toBe('single-full');
  });
});

describe('missing slots (no silent duplication)', () => {
  it('counts empty slots when the layout has more slots than photos', () => {
    expect(getMissingSlotCount('split-h', 1)).toBe(1);
    expect(getMissingSlotCount('grid-2x2', 2)).toBe(2);
    expect(getMissingSlotCount('split-h', 2)).toBe(0);
    expect(getMissingSlotCount('single-full', 1)).toBe(0);
  });

  it('auto-grid adapts to the photo count, so it is never short', () => {
    expect(getMissingSlotCount('auto-grid', 3)).toBe(0);
  });

  it('gap only does anything with 2+ slots', () => {
    expect(isGapEffective('split-h', 2)).toBe(true);
    expect(isGapEffective('single-full', 1)).toBe(false);
    // split-h with 1 photo still has 2 slots (one is an empty placeholder),
    // so the gap between them is visible.
    expect(isGapEffective('split-h', 1)).toBe(true);
    expect(isGapEffective('auto-grid', 1)).toBe(false);
  });
});

describe('PiP inset source', () => {
  it('uses a different photo as the inset when there are 2+ photos', () => {
    expect(getPipInsetInfo(2)).toEqual({ sourceIndex: 1, isSameAsHero: false });
  });

  it('says the inset is the same photo as the hero with only 1 photo', () => {
    expect(getPipInsetInfo(1)).toEqual({ sourceIndex: 0, isSameAsHero: true });
    expect(getPipInsetInfo(0)).toEqual({ sourceIndex: 0, isSameAsHero: true });
  });
});

describe('export size estimate', () => {
  it('matches the measured JPG / PNG sizes for a 1920x2400 collage', () => {
    // Measured on the live site: JPG 607KB, PNG 8.3MB.
    expect(estimateExportSizeLabel(1920, 2400, 'image/jpeg')).toBe('約 585 KB');
    expect(estimateExportSizeLabel(1920, 2400, 'image/png')).toBe('約 7.9 MB');
  });

  it('labels small exports in KB', () => {
    expect(estimateExportSizeLabel(800, 600, 'image/jpeg')).toContain('KB');
  });
});
