/**
 * Pan clamping for the zoomed main canvas.
 *
 * The stage renders the image as `translate3d(pan) scale(zoom)`, so the
 * visible pan offset is exactly `pan` in CSS pixels (the translate is not
 * scaled by the zoom). Without clamping, a drag at 150%+ can push the whole
 * image off-stage, leaving only a narrow strip / black background.
 *
 * Bounds: the zoomed image may move at most half of the amount by which it
 * overflows the stage in each axis, so at least one edge always stays
 * reachable and the image can never be dragged completely out of view.
 * At zoom <= 1 the image fits the stage, so the only valid pan is (0, 0).
 */

export type Pan = { x: number; y: number };

export type PanBounds = { maxX: number; maxY: number };

export function computePanBounds(
  zoom: number,
  stageWidth: number,
  stageHeight: number,
  imageWidth: number,
  imageHeight: number,
): PanBounds {
  if (!(zoom > 1)) return { maxX: 0, maxY: 0 };
  return {
    maxX: Math.max(0, (imageWidth * zoom - stageWidth) / 2),
    maxY: Math.max(0, (imageHeight * zoom - stageHeight) / 2),
  };
}

export function clampPanToBounds(pan: Pan, bounds: PanBounds): Pan {
  return {
    x: Math.max(-bounds.maxX, Math.min(bounds.maxX, pan.x)),
    y: Math.max(-bounds.maxY, Math.min(bounds.maxY, pan.y)),
  };
}

export function clampPan(
  pan: Pan,
  zoom: number,
  stageWidth: number,
  stageHeight: number,
  imageWidth: number,
  imageHeight: number,
): Pan {
  return clampPanToBounds(pan, computePanBounds(zoom, stageWidth, stageHeight, imageWidth, imageHeight));
}
