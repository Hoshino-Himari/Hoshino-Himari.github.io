/**
 * Visible-difference helpers for Undo/Redo history.
 *
 * Reported bug: after "skin protect 34 -> crop 1:1 -> reset crop -> switch
 * to collage and back", the first Undo said "已還原上一步" but nothing on
 * screen changed, and only the second Undo restored the size. The history
 * stack can contain steps that differ from the current state only in fields
 * the user cannot see (e.g. the crop aspect label changed from "1:1" to
 * "自由" while the crop rect — and therefore the output size — stayed the
 * same). Stepping onto such a step looks like Undo did nothing.
 *
 * These helpers compare only what the user can see (preset, adjustments,
 * crop geometry + aspect, frame) so Undo can skip over no-visible-change
 * steps and can name the step it actually restored.
 */

export type SnapshotLike = {
  presetId: string;
  adjustments: unknown;
  crop: unknown;
  frame: unknown;
};

function asRecord(value: unknown): Record<string, unknown> {
  return (value ?? {}) as Record<string, unknown>;
}

function visibleCrop(crop: unknown): unknown {
  const c = asRecord(crop);
  // Only geometry that changes the output image counts as visible: the
  // aspect label / locked ratio alone do not change the output (they only
  // affect later crop interactions), so a step that only changed the label
  // must not count as a visible Undo step.
  return {
    rotate90: c.rotate90,
    straighten: c.straighten,
    flipH: c.flipH,
    flipV: c.flipV,
    rect: c.rect,
  };
}

function visibleFrame(frame: unknown): unknown {
  const f = asRecord(frame);
  const wm = asRecord(f.watermark);
  return {
    frameStyle: f.frameStyle,
    dateStamp: f.dateStamp,
    showExif: f.showExif,
    captionText: f.captionText,
    dateText: f.dateText,
    watermark: {
      enabled: wm.enabled,
      type: wm.type,
      opacity: wm.opacity,
      scale: wm.scale,
      position: wm.position,
    },
  };
}

export function snapshotVisibleKey(snap: SnapshotLike): string {
  return JSON.stringify({
    presetId: snap.presetId,
    adjustments: snap.adjustments,
    crop: visibleCrop(snap.crop),
    frame: visibleFrame(snap.frame),
  });
}

/** True when stepping from `a` to `b` would change nothing the user can see. */
export function snapshotsLookSame(a: SnapshotLike, b: SnapshotLike): boolean {
  return snapshotVisibleKey(a) === snapshotVisibleKey(b);
}

/** Human-readable labels for what changed between two snapshots. */
export function describeSnapshotChange(from: SnapshotLike, to: SnapshotLike): string[] {
  const labels: string[] = [];
  if (from.presetId !== to.presetId) labels.push('濾鏡');
  if (JSON.stringify(from.adjustments) !== JSON.stringify(to.adjustments)) labels.push('微調');
  if (JSON.stringify(visibleCrop(from.crop)) !== JSON.stringify(visibleCrop(to.crop))) {
    labels.push('裁切／構圖');
  }
  if (JSON.stringify(visibleFrame(from.frame)) !== JSON.stringify(visibleFrame(to.frame))) {
    labels.push('相框／浮水印');
  }
  return labels;
}
