import { describe, expect, it } from 'vitest';
import { describeSnapshotChange, snapshotsLookSame, type SnapshotLike } from './history-utils';

function snap(overrides: Partial<SnapshotLike> = {}): SnapshotLike {
  return {
    presetId: 'fuji-classic-chrome',
    adjustments: { exposure: 0, skinProtect: 0 },
    crop: {
      aspectId: 'free',
      aspectRatio: null,
      rotate90: 0,
      straighten: 0,
      flipH: false,
      flipV: false,
      rect: { x: 0, y: 0, w: 1, h: 1 },
    },
    frame: {
      frameStyle: 'none',
      dateStamp: false,
      showExif: true,
      captionText: '',
      dateText: '',
      watermark: { enabled: false, type: 'text', opacity: 80, scale: 1, position: 'bottom-right' },
    },
    ...overrides,
  };
}

describe('snapshotsLookSame', () => {
  it('treats an aspect-label-only change as no visible change', () => {
    // Reported Undo symptom: aspect went 1:1 -> "自由" while the rect (and
    // therefore the 1067x1067 output size) stayed identical, so Undo looked
    // like it did nothing. The label/ratio alone do not change the output.
    const before = snap({
      crop: {
        aspectId: '1:1',
        aspectRatio: 1,
        rotate90: 0,
        straighten: 0,
        flipH: false,
        flipV: false,
        rect: { x: 0.166, y: 0, w: 0.667, h: 1 },
      },
    });
    const after = snap({
      crop: {
        aspectId: 'free',
        aspectRatio: null,
        rotate90: 0,
        straighten: 0,
        flipH: false,
        flipV: false,
        rect: { x: 0.166, y: 0, w: 0.667, h: 1 },
      },
    });
    expect(snapshotsLookSame(before, after)).toBe(true);
    expect(describeSnapshotChange(before, after)).toEqual([]);
    expect(snapshotsLookSame(before, snap({ crop: before.crop }))).toBe(true);
  });

  it('detects a real crop reset (rect back to full frame)', () => {
    const cropped = snap({
      crop: {
        aspectId: '1:1',
        aspectRatio: 1,
        rotate90: 0,
        straighten: 0,
        flipH: false,
        flipV: false,
        rect: { x: 0.166, y: 0, w: 0.667, h: 1 },
      },
    });
    expect(snapshotsLookSame(cropped, snap())).toBe(false);
  });
});

describe('describeSnapshotChange', () => {
  it('names the changed parts so Undo can say what it restored', () => {
    const from = snap();
    const to = snap({
      presetId: 'kodak-portra-400',
      adjustments: { exposure: 0, skinProtect: 34 },
      crop: {
        aspectId: '1:1',
        aspectRatio: 1,
        rotate90: 0,
        straighten: 0,
        flipH: false,
        flipV: false,
        rect: { x: 0.166, y: 0, w: 0.667, h: 1 },
      },
    });
    expect(describeSnapshotChange(from, to)).toEqual(['濾鏡', '微調', '裁切／構圖']);
    expect(describeSnapshotChange(from, from)).toEqual([]);
  });
});
