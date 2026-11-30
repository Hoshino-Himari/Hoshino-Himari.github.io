/**
 * Non-destructive crop, straighten (with automatic corner-safe zoom),
 * 90° rotation, and H/V flip geometry utilities.
 */

export type AspectPresetId =
  | 'free'
  | 'original'
  | '1:1'
  | '4:5'
  | '3:4'
  | '3:2'
  | '16:9'
  | '9:16';

export type CropRect = {
  /** Normalized [0..1] left offset in oriented image space */
  x: number;
  /** Normalized [0..1] top offset in oriented image space */
  y: number;
  /** Normalized (0..1] width in oriented image space */
  w: number;
  /** Normalized (0..1] height in oriented image space */
  h: number;
};

export type CropState = {
  aspectId: AspectPresetId;
  /** Locked output aspect ratio (width / height), or null when free */
  aspectRatio: number | null;
  /** 90-degree clockwise rotation steps */
  rotate90: 0 | 90 | 180 | 270;
  /** Fine straighten angle in degrees [-45, 45] */
  straighten: number;
  flipH: boolean;
  flipV: boolean;
  rect: CropRect;
};

export const ASPECT_PRESETS: { id: AspectPresetId; label: string; ratio: number | null }[] = [
  { id: 'free', label: '自由', ratio: null },
  { id: 'original', label: '原圖', ratio: null },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:5', label: '4:5', ratio: 4 / 5 },
  { id: '3:4', label: '3:4', ratio: 3 / 4 },
  { id: '3:2', label: '3:2', ratio: 3 / 2 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
];

export const DEFAULT_CROP_STATE: CropState = {
  aspectId: 'free',
  aspectRatio: null,
  rotate90: 0,
  straighten: 0,
  flipH: false,
  flipV: false,
  rect: { x: 0, y: 0, w: 1, h: 1 },
};

export function createDefaultCropState(): CropState {
  return {
    ...DEFAULT_CROP_STATE,
    rect: { ...DEFAULT_CROP_STATE.rect },
  };
}

export function isCropDefault(crop?: CropState): boolean {
  if (!crop) return true;
  const r = crop.rect;
  return (
    crop.rotate90 === 0 &&
    Math.abs(crop.straighten) < 0.01 &&
    !crop.flipH &&
    !crop.flipV &&
    Math.abs(r.x) < 0.0005 &&
    Math.abs(r.y) < 0.0005 &&
    Math.abs(r.w - 1) < 0.0005 &&
    Math.abs(r.h - 1) < 0.0005
  );
}

/** Get oriented dimensions (after 90° rotation steps) */
export function getOrientedDimensions(
  srcW: number,
  srcH: number,
  rotate90: 0 | 90 | 180 | 270,
): { width: number; height: number } {
  if (rotate90 === 90 || rotate90 === 270) {
    return { width: srcH, height: srcW };
  }
  return { width: srcW, height: srcH };
}

/** Get final cropped pixel dimensions */
export function getCroppedDimensions(
  srcW: number,
  srcH: number,
  crop: CropState,
): { width: number; height: number } {
  const { width: ow, height: oh } = getOrientedDimensions(srcW, srcH, crop.rotate90);
  return {
    width: Math.max(1, Math.round(ow * crop.rect.w)),
    height: Math.max(1, Math.round(oh * crop.rect.h)),
  };
}

/**
 * Exact minimum scale factor so a rectangle (W x H) rotated by `angleDeg`
 * completely covers the unrotated (W x H) frame with zero exposed black corners.
 */
export function computeStraightenAutoZoom(width: number, height: number, angleDeg: number): number {
  const rad = (Math.abs(angleDeg) * Math.PI) / 180;
  if (rad < 1e-5) return 1;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const scaleW = cos + (h / w) * sin;
  const scaleH = cos + (w / h) * sin;
  return Math.max(scaleW, scaleH) * 1.002;
}

/**
 * Compute the largest centered CropRect inside an oriented (ow x oh) image
 * matching targetRatio (width / height).
 */
export function computeCenteredAspectRect(
  ow: number,
  oh: number,
  targetRatio: number,
): CropRect {
  const imgRatio = ow / Math.max(1, oh);
  let w = 1;
  let h = 1;
  if (targetRatio > imgRatio) {
    // Wider than image: full width, trimmed height
    w = 1;
    h = imgRatio / targetRatio;
  } else {
    // Taller than image: full height, trimmed width
    h = 1;
    w = targetRatio / imgRatio;
  }
  return {
    x: (1 - w) / 2,
    y: (1 - h) / 2,
    w,
    h,
  };
}

export type CropHandle = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

const MIN_NORM_SIZE = 0.08;

/**
 * Compute an updated CropRect during interactive drag of either the box interior
 * or any of the 8 edge/corner handles, respecting optional locked aspect ratio.
 */
export function resizeCropRect(
  start: CropRect,
  handle: CropHandle,
  dx: number,
  dy: number,
  ow: number,
  oh: number,
  aspectRatio: number | null,
): CropRect {
  if (handle === 'move') {
    const nx = Math.max(0, Math.min(1 - start.w, start.x + dx));
    const ny = Math.max(0, Math.min(1 - start.h, start.y + dy));
    return { x: nx, y: ny, w: start.w, h: start.h };
  }

  // Normalized aspect ratio in [0..1] UV space: (w / h) = aspectRatio / (ow / oh)
  const imgRatio = ow / Math.max(1, oh);
  const normRatio = aspectRatio ? aspectRatio / imgRatio : null;

  let left = start.x;
  let top = start.y;
  let right = start.x + start.w;
  let bottom = start.y + start.h;

  if (handle.includes('w')) left = Math.max(0, Math.min(right - MIN_NORM_SIZE, start.x + dx));
  if (handle.includes('e')) right = Math.min(1, Math.max(left + MIN_NORM_SIZE, start.x + start.w + dx));
  if (handle.includes('n')) top = Math.max(0, Math.min(bottom - MIN_NORM_SIZE, start.y + dy));
  if (handle.includes('s')) bottom = Math.min(1, Math.max(top + MIN_NORM_SIZE, start.y + start.h + dy));

  if (!normRatio) {
    return {
      x: left,
      y: top,
      w: right - left,
      h: bottom - top,
    };
  }

  // Locked aspect ratio mode
  let w = right - left;
  let h = bottom - top;

  const isHorizontalEdge = handle === 'w' || handle === 'e';
  const isVerticalEdge = handle === 'n' || handle === 's';

  if (isHorizontalEdge) {
    h = w / normRatio;
    const cy = start.y + start.h / 2;
    top = cy - h / 2;
    bottom = cy + h / 2;
    if (top < 0) {
      top = 0;
      bottom = h;
    }
    if (bottom > 1) {
      bottom = 1;
      top = 1 - h;
    }
    if (h > 1) {
      top = 0;
      bottom = 1;
      h = 1;
      w = h * normRatio;
      if (handle === 'w') left = right - w;
      else right = left + w;
    }
  } else if (isVerticalEdge) {
    w = h * normRatio;
    const cx = start.x + start.w / 2;
    left = cx - w / 2;
    right = cx + w / 2;
    if (left < 0) {
      left = 0;
      right = w;
    }
    if (right > 1) {
      right = 1;
      left = 1 - w;
    }
    if (w > 1) {
      left = 0;
      right = 1;
      w = 1;
      h = w / normRatio;
      if (handle === 'n') top = bottom - h;
      else bottom = top + h;
    }
  } else {
    // Corner handle: anchor the opposite corner
    const anchorX = handle.includes('w') ? start.x + start.w : start.x;
    const anchorY = handle.includes('n') ? start.y + start.h : start.y;
    const maxW = handle.includes('w') ? anchorX : 1 - anchorX;
    const maxH = handle.includes('n') ? anchorY : 1 - anchorY;

    // Fit within available space from anchor while preserving normRatio
    const desiredW = Math.max(MIN_NORM_SIZE, w);
    const desiredH = Math.max(MIN_NORM_SIZE, h);
    if (desiredW / desiredH > normRatio) {
      w = desiredW;
      h = w / normRatio;
    } else {
      h = desiredH;
      w = h * normRatio;
    }

    if (w > maxW) {
      w = maxW;
      h = w / normRatio;
    }
    if (h > maxH) {
      h = maxH;
      w = h * normRatio;
    }

    left = handle.includes('w') ? anchorX - w : anchorX;
    right = handle.includes('w') ? anchorX : anchorX + w;
    top = handle.includes('n') ? anchorY - h : anchorY;
    bottom = handle.includes('n') ? anchorY : anchorY + h;
  }

  return {
    x: Math.max(0, Math.min(1 - MIN_NORM_SIZE, left)),
    y: Math.max(0, Math.min(1 - MIN_NORM_SIZE, top)),
    w: Math.max(MIN_NORM_SIZE, Math.min(1, right - left)),
    h: Math.max(MIN_NORM_SIZE, Math.min(1, bottom - top)),
  };
}

/**
 * Single-pass high-quality geometry transform:
 * Applies 90° rotation, H/V flip, fine straighten (+ corner-safe Auto-Zoom),
 * and optionally crops to `crop.rect` (pass `applyCrop = false` during interactive Crop Mode).
 */
export function renderGeometryCanvas(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  crop: CropState,
  applyCrop: boolean,
  targetCanvas?: HTMLCanvasElement,
): HTMLCanvasElement {
  const { width: ow, height: oh } = getOrientedDimensions(srcW, srcH, crop.rotate90);
  const autoZoom = computeStraightenAutoZoom(ow, oh, crop.straighten);

  const rect = applyCrop ? crop.rect : { x: 0, y: 0, w: 1, h: 1 };
  const cx = rect.x * ow;
  const cy = rect.y * oh;
  const outW = Math.max(1, Math.round(rect.w * ow));
  const outH = Math.max(1, Math.round(rect.h * oh));

  const canvas = targetCanvas ?? document.createElement('canvas');
  if (canvas.width !== outW) canvas.width = outW;
  if (canvas.height !== outH) canvas.height = outH;

  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.save();
  ctx.clearRect(0, 0, outW, outH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Position oriented image center relative to cropped viewport
  ctx.translate(ow / 2 - cx, oh / 2 - cy);
  if (autoZoom !== 1) ctx.scale(autoZoom, autoZoom);
  if (Math.abs(crop.straighten) > 0.001) {
    ctx.rotate((crop.straighten * Math.PI) / 180);
  }
  if (crop.flipH || crop.flipV) {
    ctx.scale(crop.flipH ? -1 : 1, crop.flipV ? -1 : 1);
  }
  if (crop.rotate90 !== 0) {
    ctx.rotate((crop.rotate90 * Math.PI) / 180);
  }

  ctx.drawImage(source, -srcW / 2, -srcH / 2, srcW, srcH);
  ctx.restore();

  return canvas;
}
