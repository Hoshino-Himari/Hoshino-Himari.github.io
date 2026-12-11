import { isCropDefault, renderGeometryCanvas, type CropState } from './crop-utils';
import type { Lut3D, ShaderAdjustments } from './lut-engine';
import { WebGLLutRenderer } from './webgl-renderer';

export type CollageMode = 'grid' | 'shaped';
export type ShapedStyle = 'pip' | 'freeform';
export type CollageAspect =
  | '1:1'
  | '4:5'
  | '5:4'
  | '3:4'
  | '4:3'
  | '2:3'
  | '3:2'
  | '9:16'
  | '16:9'
  | '21:9'
  | '9:21';

export type CollageBaseAspectId = '1:1' | '4:5' | '3:4' | '2:3' | '9:16' | '21:9';
export type CollageShapeId = 'original' | 'circle' | 'cloud' | 'heart' | 'scallop' | 'arch' | 'polaroid';

export const MAX_VIDEO_FILE_BYTES = 100 * 1024 * 1024; // 100 MB
export const MAX_VIDEO_TRIM_SEC = 60; // 60 seconds max clip/export duration

export type CollageVideoGrade = {
  lut: Lut3D;
  lutKey: string;
  adjustments: ShaderAdjustments;
  crop?: CropState;
};

export type CollageItem = {
  id: string;
  name: string;
  canvas: HTMLCanvasElement;
  /** Media kind: 'image' (default) or 'video' */
  mediaType?: 'image' | 'video';
  /** Hidden video element for live playback & frame rendering */
  videoEl?: HTMLVideoElement;
  /** ObjectURL for video blob (revoked on remove/unmount) */
  videoUrl?: string;
  /** Original full duration in seconds */
  duration?: number;
  /** Trim start in seconds (0.1s precision) */
  trimStart?: number;
  /** Trim end in seconds (max trimEnd - trimStart <= 60s) */
  trimEnd?: number;
  /** Independent audio mute state (first video defaults false, subsequent default true) */
  muted?: boolean;
  /** Optional Darkroom 3D LUT + adjustments + crop carried over when sent from Darkroom */
  videoGrade?: CollageVideoGrade;
  /** Focus offset in grid/background cover-crop (-1..1) */
  focusX: number;
  focusY: number;
  /** In-frame media zoom factor (0.5..3.0, default 1.0 = cover) */
  mediaZoom?: number;
  /** Shaped mode properties */
  shape: CollageShapeId;
  /** Normalized center position on canvas (0..1) */
  x: number;
  y: number;
  /** Diameter/scale relative to canvas short edge (0.18..0.85) */
  size: number;
  /** Tilt angle in degrees (-35..+35) */
  rotation: number;
};

let sharedVideoGradeCanvas: HTMLCanvasElement | null = null;
let sharedVideoGradeRenderer: WebGLLutRenderer | null = null;
let sharedVideoGeomCanvas: HTMLCanvasElement | null = null;

const gradedVideoFrameCache = new WeakMap<
  HTMLVideoElement,
  { time: number; lutKey: string; maxEdge: number; canvas: HTMLCanvasElement }
>();

function renderGradedVideoFrame(
  videoEl: HTMLVideoElement,
  grade: CollageVideoGrade,
  maxEdge = 1080,
): HTMLCanvasElement {
  const curTime = videoEl.currentTime;
  const cached = gradedVideoFrameCache.get(videoEl);
  if (
    cached &&
    cached.lutKey === grade.lutKey &&
    cached.maxEdge === maxEdge &&
    Math.abs(cached.time - curTime) < 0.008
  ) {
    return cached.canvas;
  }

  if (!sharedVideoGradeCanvas) {
    sharedVideoGradeCanvas = document.createElement('canvas');
  }
  if (!sharedVideoGradeRenderer) {
    sharedVideoGradeRenderer = new WebGLLutRenderer(sharedVideoGradeCanvas);
  }
  const vw = Math.max(1, videoEl.videoWidth);
  const vh = Math.max(1, videoEl.videoHeight);
  const scale = Math.min(1, maxEdge / Math.max(vw, vh));
  let src: CanvasImageSource = videoEl;
  let w = Math.max(2, Math.round(vw * scale));
  let h = Math.max(2, Math.round(vh * scale));

  if (grade.crop && !isCropDefault(grade.crop)) {
    if (!sharedVideoGeomCanvas) {
      sharedVideoGeomCanvas = document.createElement('canvas');
    }
    const geom = renderGeometryCanvas(videoEl, vw, vh, grade.crop, true, sharedVideoGeomCanvas);
    const gScale = Math.min(1, maxEdge / Math.max(1, geom.width, geom.height));
    src = geom;
    w = Math.max(2, Math.round(geom.width * gScale));
    h = Math.max(2, Math.round(geom.height * gScale));
  }

  sharedVideoGradeRenderer.invalidateSource();
  sharedVideoGradeRenderer.render(src, w, h, grade.lut, grade.lutKey, grade.adjustments);

  // Copy into per-video cached 2D canvas so multiple videos & PiP overlays reuse the graded frame cleanly
  const cacheCanvas = cached?.canvas ?? document.createElement('canvas');
  if (cacheCanvas.width !== w) cacheCanvas.width = w;
  if (cacheCanvas.height !== h) cacheCanvas.height = h;
  const cCtx = cacheCanvas.getContext('2d');
  cCtx?.drawImage(sharedVideoGradeCanvas, 0, 0, w, h);
  gradedVideoFrameCache.set(videoEl, {
    time: curTime,
    lutKey: grade.lutKey,
    maxEdge,
    canvas: cacheCanvas,
  });
  return cacheCanvas;
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function disposeCollageItem(item: CollageItem) {
  if (item.videoEl) {
    try {
      item.videoEl.pause();
      item.videoEl.removeAttribute('src');
      item.videoEl.load();
    } catch {
      // Ignore cleanup errors
    }
  }
  if (item.videoUrl) {
    try {
      URL.revokeObjectURL(item.videoUrl);
    } catch {
      // Ignore cleanup errors
    }
  }
}

export function getItemMediaSource(
  item: CollageItem,
  videoMaxEdge = 1080,
): HTMLCanvasElement | HTMLVideoElement {
  if (
    item.mediaType === 'video' &&
    item.videoEl &&
    item.videoEl.readyState >= 2 &&
    item.videoEl.videoWidth > 0 &&
    item.videoEl.videoHeight > 0
  ) {
    if (item.videoGrade) {
      try {
        return renderGradedVideoFrame(item.videoEl, item.videoGrade, videoMaxEdge);
      } catch {
        return item.videoEl;
      }
    }
    return item.videoEl;
  }
  return item.canvas;
}

export async function createCollageVideoItem(
  id: string,
  name: string,
  file: File,
  index: number,
  hasExistingVideo: boolean,
): Promise<CollageItem> {
  const videoUrl = URL.createObjectURL(file);
  const videoEl = document.createElement('video');
  videoEl.src = videoUrl;
  videoEl.playsInline = true;
  videoEl.setAttribute('playsinline', '');
  videoEl.setAttribute('webkit-playsinline', '');
  videoEl.muted = true;
  videoEl.loop = true;
  videoEl.preload = 'auto';
  videoEl.crossOrigin = 'anonymous';

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('video load timeout')), 15000);
      const cleanup = () => {
        clearTimeout(timeout);
        videoEl.onloadeddata = null;
        videoEl.onerror = null;
      };
      videoEl.onloadeddata = () => {
        cleanup();
        resolve();
      };
      videoEl.onerror = () => {
        cleanup();
        reject(new Error('video decode failed'));
      };
      videoEl.load();
    });
  } catch (err) {
    URL.revokeObjectURL(videoUrl);
    throw err;
  }

  const vw = Math.max(1, videoEl.videoWidth || 640);
  const vh = Math.max(1, videoEl.videoHeight || 360);
  const thumbMax = 480;
  const scale = Math.min(1, thumbMax / Math.max(vw, vh));
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = Math.max(1, Math.round(vw * scale));
  thumbCanvas.height = Math.max(1, Math.round(vh * scale));
  const ctx = thumbCanvas.getContext('2d');
  if (ctx) {
    ctx.drawImage(videoEl, 0, 0, thumbCanvas.width, thumbCanvas.height);
  }

  const rawDuration = Number.isFinite(videoEl.duration) && videoEl.duration > 0 ? videoEl.duration : 5;
  const duration = Math.max(0.5, Math.round(rawDuration * 10) / 10);
  // If original video > 60s, default trim is 0.0s..30.0s (user can expand up to 60.0s)
  const trimEnd = duration > MAX_VIDEO_TRIM_SEC ? 30 : Math.min(MAX_VIDEO_TRIM_SEC, duration);

  const baseItem = createCollageItemFromCanvas(id, name, thumbCanvas, index);
  return {
    ...baseItem,
    mediaType: 'video',
    videoEl,
    videoUrl,
    duration,
    trimStart: 0,
    trimEnd,
    muted: hasExistingVideo, // First video has sound ON by default; subsequent videos muted
  };
}

export type CollageConfig = {
  mode: CollageMode;
  shapedStyle: ShapedStyle;
  aspect: CollageAspect;
  bgColor: string;
  gridLayoutId: string;
  padding: number;      // 0..80 (relative to 1000px base)
  gap: number;          // 0..60 (relative to 1000px base)
  radius: number;       // 0..60 (relative to 1000px base)
  strokeEnabled: boolean;
  strokeWidth: number;  // 2..24 (relative to 1000px base)
};

export const DEFAULT_COLLAGE_CONFIG: CollageConfig = {
  mode: 'grid',
  shapedStyle: 'pip',
  aspect: '4:5',
  bgColor: '#f4f1ea',
  gridLayoutId: 'split-h',
  padding: 28,
  gap: 18,
  radius: 10,
  strokeEnabled: true,
  strokeWidth: 9,
};

export const COLLAGE_BASE_ASPECTS: {
  id: CollageBaseAspectId;
  portrait: CollageAspect;
  landscape: CollageAspect;
  defaultAspect: CollageAspect;
}[] = [
  { id: '1:1', portrait: '1:1', landscape: '1:1', defaultAspect: '1:1' },
  { id: '4:5', portrait: '4:5', landscape: '5:4', defaultAspect: '4:5' },
  { id: '3:4', portrait: '3:4', landscape: '4:3', defaultAspect: '3:4' },
  { id: '2:3', portrait: '2:3', landscape: '3:2', defaultAspect: '2:3' },
  { id: '9:16', portrait: '9:16', landscape: '16:9', defaultAspect: '9:16' },
  { id: '21:9', portrait: '9:21', landscape: '21:9', defaultAspect: '21:9' },
];

export const COLLAGE_ASPECTS: { id: CollageAspect; label: string; ratio: number }[] = [
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:5', label: '4:5', ratio: 4 / 5 },
  { id: '5:4', label: '5:4', ratio: 5 / 4 },
  { id: '3:4', label: '3:4', ratio: 3 / 4 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '2:3', label: '2:3', ratio: 2 / 3 },
  { id: '3:2', label: '3:2', ratio: 3 / 2 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '21:9', label: '21:9', ratio: 21 / 9 },
  { id: '9:21', label: '9:21', ratio: 9 / 21 },
];

export function getCollageBaseAspect(aspect: CollageAspect): CollageBaseAspectId {
  const found = COLLAGE_BASE_ASPECTS.find((b) => b.portrait === aspect || b.landscape === aspect);
  return found ? found.id : '4:5';
}

export function swapCollageAspect(aspect: CollageAspect): CollageAspect {
  const found = COLLAGE_BASE_ASPECTS.find((b) => b.portrait === aspect || b.landscape === aspect);
  if (!found || found.id === '1:1') return '1:1';
  return aspect === found.portrait ? found.landscape : found.portrait;
}

export const COLLAGE_BG_SWATCHES: { id: string; label: string; color: string }[] = [
  { id: 'darkroom', label: '暗房黑', color: '#0f1115' },
  { id: 'gallery', label: '展覽米白', color: '#f4f1ea' },
  { id: 'white', label: '純白', color: '#ffffff' },
  { id: 'warm-paper', label: '復古暖紙', color: '#e9dfd0' },
  { id: 'butter', label: '奶油黃', color: '#f8efc8' },
  { id: 'blush', label: '柔和粉', color: '#f5dce2' },
  { id: 'sage', label: '鼠尾草綠', color: '#dce5d8' },
  { id: 'sky', label: '淡天藍', color: '#dbe9f4' },
];

export const COLLAGE_SHAPES: { id: CollageShapeId; label: string; icon: string }[] = [
  { id: 'original', label: '原圖', icon: '▢' },
  { id: 'circle', label: '圓形', icon: '●' },
  { id: 'cloud', label: '雲朵', icon: '☁' },
  { id: 'heart', label: '愛心', icon: '♥' },
  { id: 'scallop', label: '波浪花邊', icon: '✿' },
  { id: 'arch', label: '拱門', icon: '∩' },
  { id: 'polaroid', label: '拍立得卡片', icon: '▭' },
];

export type GridCellSpec = { x: number; y: number; w: number; h: number };

export type GridLayoutCategoryId = '1' | '2' | '3' | '4' | '5-6' | '7+';

export const GRID_LAYOUT_CATEGORIES: { id: GridLayoutCategoryId; label: string; shortLabel: string }[] = [
  { id: '1', label: '1 張', shortLabel: '1張' },
  { id: '2', label: '2 張', shortLabel: '2張' },
  { id: '3', label: '3 張', shortLabel: '3張' },
  { id: '4', label: '4 張', shortLabel: '4張' },
  { id: '5-6', label: '5–6 張', shortLabel: '5-6張' },
  { id: '7+', label: '7+ / 自動', shortLabel: '7+自動' },
];

export function getGridCategoryForCount(count: number): GridLayoutCategoryId {
  if (count <= 1) return '1';
  if (count === 2) return '2';
  if (count === 3) return '3';
  if (count === 4) return '4';
  if (count <= 6) return '5-6';
  return '7+';
}

export type GridLayoutSpec = {
  id: string;
  label: string;
  slotCount: number;
  category: GridLayoutCategoryId;
  cells: GridCellSpec[];
};

export type CollageStickerId =
  | 'sparkle'
  | 'rainbow'
  | 'tulip'
  | 'daisy'
  | 'heart-gloss'
  | 'ribbon'
  | 'washi-tape'
  | 'postmark'
  | 'film-35mm'
  | 'rec-badge'
  | 'date-stamp'
  | 'star-doodle'
  | 'cloud-cute'
  | 'cherry';

export const COLLAGE_STICKERS: { id: CollageStickerId; label: string }[] = [
  { id: 'sparkle', label: '閃光星' },
  { id: 'rainbow', label: '彩虹' },
  { id: 'tulip', label: '鬱金香' },
  { id: 'daisy', label: '小雛菊' },
  { id: 'heart-gloss', label: '立體愛心' },
  { id: 'ribbon', label: '蝴蝶結' },
  { id: 'washi-tape', label: '紙膠帶' },
  { id: 'postmark', label: '復古郵戳' },
  { id: 'film-35mm', label: '35MM' },
  { id: 'rec-badge', label: 'REC' },
  { id: 'date-stamp', label: '底片日期' },
  { id: 'star-doodle', label: '手繪星芒' },
  { id: 'cloud-cute', label: '軟萌雲' },
  { id: 'cherry', label: '櫻桃' },
];

export type CollagePipOverlay = {
  id: string;
  kind: 'pip';
  sourceItemId?: string;
  customCanvas?: HTMLCanvasElement;
  shape: CollageShapeId;
  x: number;
  y: number;
  size: number; // 0.14..0.78
  rotation: number; // -35..+35
  strokeEnabled: boolean;
  strokeWidth: number; // 2..24
};

export type CollageStickerOverlay = {
  id: string;
  kind: 'sticker';
  stickerId: CollageStickerId;
  x: number;
  y: number;
  size: number; // 0.08..0.48
  rotation: number; // -35..+35
};

export type CollageOverlay = CollagePipOverlay | CollageStickerOverlay;

export function buildAutoGridCells(count: number, isLandscape = false): GridCellSpec[] {
  const n = Math.max(1, Math.floor(count));
  if (n === 1) return [{ x: 0, y: 0, w: 1, h: 1 }];
  const base = Math.ceil(Math.sqrt(n));
  const rows = isLandscape ? Math.ceil(n / base) : base;
  const basePerRow = Math.floor(n / rows);
  const extra = n % rows;

  const rowCounts: number[] = Array.from({ length: rows }, () => basePerRow);
  const mid = Math.floor(rows / 2);
  for (let i = 0; i < extra; i++) {
    const offset = i % 2 === 0 ? Math.floor(i / 2) : -Math.ceil(i / 2);
    const idx = Math.max(0, Math.min(rows - 1, mid + offset));
    rowCounts[idx] += 1;
  }

  const cells: GridCellSpec[] = [];
  const rowH = 1 / rows;
  rowCounts.forEach((cols, r) => {
    const colW = 1 / cols;
    for (let c = 0; c < cols; c++) {
      cells.push({ x: c * colW, y: r * rowH, w: colW, h: rowH });
    }
  });
  return cells;
}

function makeUniformGrid(cols: number, rows: number): GridCellSpec[] {
  const cells: GridCellSpec[] = [];
  const w = 1 / cols;
  const h = 1 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      cells.push({ x: c * w, y: r * h, w, h });
    }
  }
  return cells;
}

export const GRID_LAYOUTS: GridLayoutSpec[] = [
  // 1 張
  {
    id: 'single-full',
    label: '滿版單圖',
    slotCount: 1,
    category: '1',
    cells: [{ x: 0, y: 0, w: 1, h: 1 }],
  },
  {
    id: 'single-gallery',
    label: '藝廊留白',
    slotCount: 1,
    category: '1',
    cells: [{ x: 0.09, y: 0.09, w: 0.82, h: 0.82 }],
  },
  {
    id: 'single-polaroid',
    label: '拍立得留白',
    slotCount: 1,
    category: '1',
    cells: [{ x: 0.08, y: 0.06, w: 0.84, h: 0.72 }],
  },
  {
    id: 'single-cinema',
    label: '電影寬幅',
    slotCount: 1,
    category: '1',
    cells: [{ x: 0, y: 0.16, w: 1, h: 0.68 }],
  },
  // 2 張
  {
    id: 'split-h',
    label: '左右雙格',
    slotCount: 2,
    category: '2',
    cells: [
      { x: 0, y: 0, w: 0.5, h: 1 },
      { x: 0.5, y: 0, w: 0.5, h: 1 },
    ],
  },
  {
    id: 'cinema-v',
    label: '上下電影雙格',
    slotCount: 2,
    category: '2',
    cells: [
      { x: 0, y: 0, w: 1, h: 0.5 },
      { x: 0, y: 0.5, w: 1, h: 0.5 },
    ],
  },
  {
    id: 'asym-2-h',
    label: '左大右小 (2:1)',
    slotCount: 2,
    category: '2',
    cells: [
      { x: 0, y: 0, w: 2 / 3, h: 1 },
      { x: 2 / 3, y: 0, w: 1 / 3, h: 1 },
    ],
  },
  {
    id: 'asym-2-v',
    label: '上大下小 (2:1)',
    slotCount: 2,
    category: '2',
    cells: [
      { x: 0, y: 0, w: 1, h: 2 / 3 },
      { x: 0, y: 2 / 3, w: 1, h: 1 / 3 },
    ],
  },
  // 3 張
  {
    id: 'filmstrip-3',
    label: '三格橫條',
    slotCount: 3,
    category: '3',
    cells: makeUniformGrid(1, 3),
  },
  {
    id: 'cols-3',
    label: '三格直欄',
    slotCount: 3,
    category: '3',
    cells: makeUniformGrid(3, 1),
  },
  {
    id: 'left-hero-2',
    label: '左一大右二小',
    slotCount: 3,
    category: '3',
    cells: [
      { x: 0, y: 0, w: 0.58, h: 1 },
      { x: 0.58, y: 0, w: 0.42, h: 0.5 },
      { x: 0.58, y: 0.5, w: 0.42, h: 0.5 },
    ],
  },
  {
    id: 'hero-2',
    label: '上大下二小',
    slotCount: 3,
    category: '3',
    cells: [
      { x: 0, y: 0, w: 1, h: 0.58 },
      { x: 0, y: 0.58, w: 0.5, h: 0.42 },
      { x: 0.5, y: 0.58, w: 0.5, h: 0.42 },
    ],
  },
  {
    id: 'right-hero-2',
    label: '左二小右一大',
    slotCount: 3,
    category: '3',
    cells: [
      { x: 0, y: 0, w: 0.42, h: 0.5 },
      { x: 0, y: 0.5, w: 0.42, h: 0.5 },
      { x: 0.42, y: 0, w: 0.58, h: 1 },
    ],
  },
  // 4 張
  {
    id: 'grid-2x2',
    label: '2×2 四格',
    slotCount: 4,
    category: '4',
    cells: makeUniformGrid(2, 2),
  },
  {
    id: 'left-hero-3',
    label: '左一大右三小',
    slotCount: 4,
    category: '4',
    cells: [
      { x: 0, y: 0, w: 0.62, h: 1 },
      { x: 0.62, y: 0, w: 0.38, h: 1 / 3 },
      { x: 0.62, y: 1 / 3, w: 0.38, h: 1 / 3 },
      { x: 0.62, y: 2 / 3, w: 0.38, h: 1 / 3 },
    ],
  },
  {
    id: 'hero-3',
    label: '上大下三小',
    slotCount: 4,
    category: '4',
    cells: [
      { x: 0, y: 0, w: 1, h: 0.62 },
      { x: 0, y: 0.62, w: 1 / 3, h: 0.38 },
      { x: 1 / 3, y: 0.62, w: 1 / 3, h: 0.38 },
      { x: 2 / 3, y: 0.62, w: 1 / 3, h: 0.38 },
    ],
  },
  {
    id: 'strip-4-v',
    label: '四格電影長條',
    slotCount: 4,
    category: '4',
    cells: makeUniformGrid(1, 4),
  },
  {
    id: 'mosaic-4',
    label: '雜誌錯落四格',
    slotCount: 4,
    category: '4',
    cells: [
      { x: 0, y: 0, w: 0.62, h: 0.5 },
      { x: 0.62, y: 0, w: 0.38, h: 0.5 },
      { x: 0, y: 0.5, w: 0.38, h: 0.5 },
      { x: 0.38, y: 0.5, w: 0.62, h: 0.5 },
    ],
  },
  // 5–6 張
  {
    id: 'contact-2x3',
    label: '2×3 六格',
    slotCount: 6,
    category: '5-6',
    cells: makeUniformGrid(2, 3),
  },
  {
    id: 'contact-3x2',
    label: '3×2 六格',
    slotCount: 6,
    category: '5-6',
    cells: makeUniformGrid(3, 2),
  },
  {
    id: 'editorial-5',
    label: '上二下三 (5張)',
    slotCount: 5,
    category: '5-6',
    cells: [
      { x: 0, y: 0, w: 0.5, h: 0.54 },
      { x: 0.5, y: 0, w: 0.5, h: 0.54 },
      { x: 0, y: 0.54, w: 1 / 3, h: 0.46 },
      { x: 1 / 3, y: 0.54, w: 1 / 3, h: 0.46 },
      { x: 2 / 3, y: 0.54, w: 1 / 3, h: 0.46 },
    ],
  },
  {
    id: 'left-hero-4',
    label: '左一大右四小 (5張)',
    slotCount: 5,
    category: '5-6',
    cells: [
      { x: 0, y: 0, w: 0.52, h: 1 },
      { x: 0.52, y: 0, w: 0.24, h: 0.5 },
      { x: 0.76, y: 0, w: 0.24, h: 0.5 },
      { x: 0.52, y: 0.5, w: 0.24, h: 0.5 },
      { x: 0.76, y: 0.5, w: 0.24, h: 0.5 },
    ],
  },
  {
    id: 'editorial-6',
    label: '雜誌主圖六格',
    slotCount: 6,
    category: '5-6',
    cells: [
      { x: 0, y: 0, w: 2 / 3, h: 2 / 3 },
      { x: 2 / 3, y: 0, w: 1 / 3, h: 1 / 3 },
      { x: 2 / 3, y: 1 / 3, w: 1 / 3, h: 1 / 3 },
      { x: 0, y: 2 / 3, w: 1 / 3, h: 1 / 3 },
      { x: 1 / 3, y: 2 / 3, w: 1 / 3, h: 1 / 3 },
      { x: 2 / 3, y: 2 / 3, w: 1 / 3, h: 1 / 3 },
    ],
  },
  // 7+ / 自動
  {
    id: 'auto-grid',
    label: '自動依張數',
    slotCount: 0,
    category: '7+',
    cells: makeUniformGrid(3, 3),
  },
  {
    id: 'grid-7',
    label: '2-3-2 七格',
    slotCount: 7,
    category: '7+',
    cells: [
      { x: 0, y: 0, w: 0.5, h: 1 / 3 },
      { x: 0.5, y: 0, w: 0.5, h: 1 / 3 },
      { x: 0, y: 1 / 3, w: 1 / 3, h: 1 / 3 },
      { x: 1 / 3, y: 1 / 3, w: 1 / 3, h: 1 / 3 },
      { x: 2 / 3, y: 1 / 3, w: 1 / 3, h: 1 / 3 },
      { x: 0, y: 2 / 3, w: 0.5, h: 1 / 3 },
      { x: 0.5, y: 2 / 3, w: 0.5, h: 1 / 3 },
    ],
  },
  {
    id: 'grid-2x4',
    label: '2×4 八格',
    slotCount: 8,
    category: '7+',
    cells: makeUniformGrid(2, 4),
  },
  {
    id: 'grid-4x2',
    label: '4×2 橫向八格',
    slotCount: 8,
    category: '7+',
    cells: makeUniformGrid(4, 2),
  },
  {
    id: 'grid-3x3',
    label: '3×3 九宮格',
    slotCount: 9,
    category: '7+',
    cells: makeUniformGrid(3, 3),
  },
  {
    id: 'hero-9',
    label: '一大八小九格',
    slotCount: 9,
    category: '7+',
    cells: [
      { x: 0, y: 0, w: 1, h: 0.46 },
      { x: 0, y: 0.46, w: 0.25, h: 0.27 },
      { x: 0.25, y: 0.46, w: 0.25, h: 0.27 },
      { x: 0.5, y: 0.46, w: 0.25, h: 0.27 },
      { x: 0.75, y: 0.46, w: 0.25, h: 0.27 },
      { x: 0, y: 0.73, w: 0.25, h: 0.27 },
      { x: 0.25, y: 0.73, w: 0.25, h: 0.27 },
      { x: 0.5, y: 0.73, w: 0.25, h: 0.27 },
      { x: 0.75, y: 0.73, w: 0.25, h: 0.27 },
    ],
  },
  {
    id: 'grid-3x4',
    label: '3×4 十二格',
    slotCount: 12,
    category: '7+',
    cells: makeUniformGrid(3, 4),
  },
  {
    id: 'grid-4x3',
    label: '4×3 橫向十二格',
    slotCount: 12,
    category: '7+',
    cells: makeUniformGrid(4, 3),
  },
];

export function pickDefaultGridLayout(count: number): string {
  if (count <= 1) return 'single-full';
  if (count === 2) return 'split-h';
  if (count === 3) return 'hero-2';
  if (count === 4) return 'grid-2x2';
  if (count === 5) return 'editorial-5';
  if (count === 6) return 'contact-2x3';
  if (count === 7) return 'grid-7';
  if (count === 8) return 'grid-2x4';
  if (count === 9) return 'grid-3x3';
  if (count === 12) return 'grid-3x4';
  return 'auto-grid';
}

export function getGridLayoutSpec(layoutId: string): GridLayoutSpec {
  return GRID_LAYOUTS.find((l) => l.id === layoutId) ?? GRID_LAYOUTS[0];
}

/**
 * The layout to use after the photo count changes (delete / bring-back /
 * sync from the darkroom). A stored `gridLayoutId` can go stale — e.g.
 * the user picks a 2-photo layout with 1 photo, deletes the only photo,
 * then brings a photo back: keeping `split-h` would leave the "2 張"
 * pill selected with a 1-photo preview. Resolving here keeps preview,
 * category pill and layout button in sync after a count change. It is
 * deliberately NOT used by the renderer: a user who knowingly picks a
 * layout with more slots than photos sees the short slots as empty
 * placeholders instead of having the layout silently swapped away.
 */
export function resolveGridLayoutId(gridLayoutId: string, itemCount: number): string {
  const spec = getGridLayoutSpec(gridLayoutId);
  if (spec.category === getGridCategoryForCount(itemCount)) return spec.id;
  return pickDefaultGridLayout(itemCount);
}

export function isLayoutForCount(gridLayoutId: string, itemCount: number): boolean {
  return getGridLayoutSpec(gridLayoutId).category === getGridCategoryForCount(itemCount);
}

/** How many slots of the chosen layout have no photo yet. `auto-grid` adapts, so never short. */
export function getMissingSlotCount(gridLayoutId: string, itemCount: number): number {
  const spec = getGridLayoutSpec(gridLayoutId);
  if (spec.id === 'auto-grid') return 0;
  return Math.max(0, spec.slotCount - Math.max(0, itemCount));
}

/** Gap only does anything when the layout has 2+ slots; with a single slot there is nothing to space. */
export function isGapEffective(gridLayoutId: string, itemCount: number): boolean {
  const spec = getGridLayoutSpec(gridLayoutId);
  if (spec.id === 'auto-grid') return itemCount > 1;
  return spec.slotCount > 1;
}

/**
 * PiP inset source: with 2+ photos the inset is a different photo
 * (items[1]); with 1 photo it is the same photo as the hero, which the
 * UI must say out loud instead of letting the user assume it is a
 * second photo.
 */
export function getPipInsetInfo(itemCount: number): { sourceIndex: number; isSameAsHero: boolean } {
  return itemCount > 1 ? { sourceIndex: 1, isSameAsHero: false } : { sourceIndex: 0, isSameAsHero: true };
}

/** Rough export-size hint (measured: 1920×2400 JPG ≈ 607KB, PNG ≈ 8.3MB). */
export function estimateExportSizeLabel(width: number, height: number, format: 'image/jpeg' | 'image/png'): string {
  const px = Math.max(1, width) * Math.max(1, height);
  const bytes = format === 'image/png' ? px * 1.8 : px * 0.13;
  if (bytes >= 1024 * 1024) return `約 ${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `約 ${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function getCollageDimensions(aspect: CollageAspect, longEdge: number): { width: number; height: number } {
  const spec = COLLAGE_ASPECTS.find((a) => a.id === aspect) ?? COLLAGE_ASPECTS[1];
  const r = spec.ratio;
  if (r >= 1) {
    return { width: longEdge, height: Math.round(longEdge / r) };
  }
  return { width: Math.round(longEdge * r), height: longEdge };
}

export function createCollageItemFromCanvas(
  id: string,
  name: string,
  canvas: HTMLCanvasElement,
  index: number,
): CollageItem {
  const shapes: CollageShapeId[] = ['circle', 'cloud', 'heart', 'scallop', 'arch', 'polaroid'];
  // Nice default placements for shaped layers
  const defaultPositions: [number, number, number, number][] = [
    [0.72, 0.72, 0.38, -6],
    [0.28, 0.28, 0.38, 7],
    [0.72, 0.28, 0.35, -8],
    [0.28, 0.72, 0.36, 5],
    [0.5, 0.5, 0.4, -3],
    [0.62, 0.56, 0.34, 9],
  ];
  const [x, y, size, rotation] = defaultPositions[index % defaultPositions.length];
  return {
    id,
    name,
    canvas,
    focusX: 0,
    focusY: 0,
    shape: shapes[index % shapes.length],
    x,
    y,
    size,
    rotation,
  };
}

// ---------------------------------------------------------------------------
// Pure Canvas 2D Vector Shape Path Builders (centered at 0,0, half-size = r)
// ---------------------------------------------------------------------------

function traceRoundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rad: number) {
  const r = Math.max(0, Math.min(rad, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function traceVectorShapePath(
  ctx: CanvasRenderingContext2D,
  shape: CollageShapeId,
  r: number,
  aspect = 1,
) {
  ctx.beginPath();
  if (shape === 'original') {
    const a = Math.max(0.45, Math.min(2.2, aspect || 1));
    const hw = a >= 1 ? r : r * a;
    const hh = a >= 1 ? r / a : r;
    traceRoundedRect(ctx, -hw, -hh, hw * 2, hh * 2, Math.min(hw, hh) * 0.06);
    return;
  }
  if (shape === 'circle') {
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.closePath();
    return;
  }

  if (shape === 'heart') {
    // Symmetrical smooth cubic-Bezier heart
    const s = r * 1.04;
    ctx.moveTo(0, s * 0.86);
    ctx.bezierCurveTo(-s * 1.18, s * 0.22, -s * 1.16, -s * 0.78, -s * 0.48, -s * 0.84);
    ctx.bezierCurveTo(-s * 0.14, -s * 0.87, 0, -s * 0.58, 0, -s * 0.42);
    ctx.bezierCurveTo(0, -s * 0.58, s * 0.14, -s * 0.87, s * 0.48, -s * 0.84);
    ctx.bezierCurveTo(s * 1.16, -s * 0.78, s * 1.18, s * 0.22, 0, s * 0.86);
    ctx.closePath();
    return;
  }

  if (shape === 'scallop') {
    // 12-petal wavy scalloped stamp border
    const petals = 12;
    const steps = 180;
    const baseR = r * 0.9;
    const amp = r * 0.095;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const rad = baseR + Math.sin(a * petals) * amp;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    return;
  }

  if (shape === 'cloud') {
    // Organic fluffy 8-lobe cloud silhouette
    const lobes = 8;
    const steps = 192;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      // Slightly wider horizontal aspect + gentle asymmetric fluffiness
      const bump = Math.abs(Math.sin(a * (lobes / 2))) * 0.16 + Math.cos(a * 2) * 0.06;
      const radX = r * (0.86 + bump);
      const radY = r * (0.76 + bump * 0.92);
      const px = Math.cos(a) * radX;
      const py = Math.sin(a) * radY;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    return;
  }

  if (shape === 'arch') {
    // Gallery arched window: semicircle top + straight vertical sides + subtle bottom corners
    const hw = r * 0.82;
    const hh = r * 1.04;
    const br = r * 0.08;
    const arcY = -hh + hw;
    ctx.moveTo(-hw, hh - br);
    ctx.lineTo(-hw, arcY);
    ctx.arc(0, arcY, hw, Math.PI, 0, false);
    ctx.lineTo(hw, hh - br);
    ctx.quadraticCurveTo(hw, hh, hw - br, hh);
    ctx.lineTo(-hw + br, hh);
    ctx.quadraticCurveTo(-hw, hh, -hw, hh - br);
    ctx.closePath();
    return;
  }

  // polaroid outer card path (rendered specially with white card + inner photo window)
  const hw = r * 0.88;
  const hh = r * 1.06;
  traceRoundedRect(ctx, -hw, -hh, hw * 2, hh * 2, r * 0.05);
}

// ---------------------------------------------------------------------------
// Cover-fit image drawing helper with focus offset (-1..1)
// ---------------------------------------------------------------------------

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLCanvasElement | HTMLVideoElement,
  x: number,
  y: number,
  w: number,
  h: number,
  focusX = 0,
  focusY = 0,
  mediaZoom = 1,
) {
  const isVideo = typeof HTMLVideoElement !== 'undefined' && img instanceof HTMLVideoElement;
  const iw = isVideo ? img.videoWidth : (img as HTMLCanvasElement).width;
  const ih = isVideo ? img.videoHeight : (img as HTMLCanvasElement).height;
  if (iw <= 0 || ih <= 0 || w <= 0 || h <= 0) return;

  const z = Math.max(0.5, Math.min(3, mediaZoom));
  const scale = Math.max(w / iw, h / ih) * z;
  const dw = iw * scale;
  const dh = ih * scale;
  const maxShiftX = Math.max(0, (dw - w) * 0.5);
  const maxShiftY = Math.max(0, (dh - h) * 0.5);
  const fx = Math.max(-1, Math.min(1, focusX));
  const fy = Math.max(-1, Math.min(1, focusY));
  const dx = x + (w - dw) * 0.5 + fx * maxShiftX;
  const dy = y + (h - dh) * 0.5 + fy * maxShiftY;

  ctx.drawImage(img, dx, dy, dw, dh);
}

// ---------------------------------------------------------------------------
// Computed Cell Rectangles for Grid Mode
// ---------------------------------------------------------------------------

export function computeGridCellRects(
  width: number,
  height: number,
  config: CollageConfig,
  itemCount = 1,
): { x: number; y: number; w: number; h: number }[] {
  // Resolve the layout for the actual photo count so a stale stored id
  // (e.g. a 2-photo layout with 1 photo after delete + bring-back) can
  // never make the preview disagree with the category/layout buttons.
  // NOTE: this is only used when a count change resets the layout (see
  // handleSendToCollage); the studio deliberately lets the user pick a
  // layout with more slots than photos, and shows the short slots as
  // empty placeholders instead of silently resolving it away.
  const layout = GRID_LAYOUTS.find((l) => l.id === config.gridLayoutId) ?? GRID_LAYOUTS[0];
  const cells =
    layout.id === 'auto-grid'
      ? buildAutoGridCells(Math.max(1, itemCount), width > height)
      : layout.cells;
  const scale = Math.min(width, height) / 1000;
  const pad = config.padding * scale;
  const gap = config.gap * scale;
  const innerW = Math.max(1, width - pad * 2);
  const innerH = Math.max(1, height - pad * 2);

  return cells.map((c) => {
    const rawX = pad + c.x * innerW;
    const rawY = pad + c.y * innerH;
    const rawW = c.w * innerW;
    const rawH = c.h * innerH;
    const leftInset = c.x > 0.001 ? gap * 0.5 : 0;
    const rightInset = c.x + c.w < 0.999 ? gap * 0.5 : 0;
    const topInset = c.y > 0.001 ? gap * 0.5 : 0;
    const bottomInset = c.y + c.h < 0.999 ? gap * 0.5 : 0;
    return {
      x: rawX + leftInset,
      y: rawY + topInset,
      w: Math.max(1, rawW - leftInset - rightInset),
      h: Math.max(1, rawH - topInset - bottomInset),
    };
  });
}

// ---------------------------------------------------------------------------
// Pure Canvas 2D High-Resolution Vector Stickers (centered at 0,0, half-size r)
// ---------------------------------------------------------------------------

export function drawVectorSticker(
  ctx: CanvasRenderingContext2D,
  stickerId: CollageStickerId,
  r: number,
) {
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.24)';
  ctx.shadowBlur = r * 0.16;
  ctx.shadowOffsetY = r * 0.06;

  switch (stickerId) {
    case 'sparkle': {
      // Cluster of 3 warm-gold 4-point sparkles
      const drawStar4 = (sx: number, sy: number, sr: number, fill: string) => {
        ctx.save();
        ctx.translate(sx, sy);
        ctx.beginPath();
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2;
          const na = a + Math.PI / 4;
          const px = Math.cos(a) * sr;
          const py = Math.sin(a) * sr;
          const cx = Math.cos(na) * sr * 0.22;
          const cy = Math.sin(na) * sr * 0.22;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
          ctx.quadraticCurveTo(cx, cy, Math.cos(a + Math.PI / 2) * sr, Math.sin(a + Math.PI / 2) * sr);
        }
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.restore();
      };
      drawStar4(-r * 0.12, -r * 0.06, r * 0.68, '#ffe28a');
      drawStar4(r * 0.48, -r * 0.44, r * 0.32, '#fff5cc');
      drawStar4(r * 0.44, r * 0.42, r * 0.24, '#ffd166');
      break;
    }

    case 'rainbow': {
      const bands = ['#ff8fa3', '#ffd166', '#95d5b2', '#8ecae6'];
      const bw = r * 0.16;
      ctx.lineCap = 'round';
      bands.forEach((color, idx) => {
        const rad = r * 0.78 - idx * bw;
        ctx.beginPath();
        ctx.arc(0, r * 0.28, rad, Math.PI, 0, false);
        ctx.strokeStyle = color;
        ctx.lineWidth = bw * 0.92;
        ctx.stroke();
      });
      // Cute fluffy end clouds
      const drawMiniCloud = (cx: number, cy: number) => {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(cx - r * 0.14, cy, r * 0.16, 0, Math.PI * 2);
        ctx.arc(cx + r * 0.14, cy, r * 0.16, 0, Math.PI * 2);
        ctx.arc(cx, cy - r * 0.08, r * 0.2, 0, Math.PI * 2);
        ctx.fill();
      };
      drawMiniCloud(-r * 0.6, r * 0.34);
      drawMiniCloud(r * 0.6, r * 0.34);
      break;
    }

    case 'tulip': {
      // Stem & leaves
      ctx.strokeStyle = '#52b788';
      ctx.lineWidth = r * 0.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, r * 0.06);
      ctx.lineTo(0, r * 0.82);
      ctx.stroke();
      ctx.fillStyle = '#52b788';
      ctx.beginPath();
      ctx.ellipse(-r * 0.24, r * 0.56, r * 0.24, r * 0.1, -0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(r * 0.24, r * 0.5, r * 0.22, r * 0.09, 0.55, 0, Math.PI * 2);
      ctx.fill();
      // Tulip petals
      ctx.fillStyle = '#ff758f';
      ctx.beginPath();
      ctx.moveTo(-r * 0.42, -r * 0.14);
      ctx.quadraticCurveTo(-r * 0.46, r * 0.24, 0, r * 0.24);
      ctx.quadraticCurveTo(r * 0.46, r * 0.24, r * 0.42, -r * 0.14);
      ctx.lineTo(r * 0.24, -r * 0.58);
      ctx.lineTo(r * 0.08, -r * 0.36);
      ctx.lineTo(0, -r * 0.66);
      ctx.lineTo(-r * 0.08, -r * 0.36);
      ctx.lineTo(-r * 0.24, -r * 0.58);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'daisy': {
      const petals = 8;
      ctx.fillStyle = '#fffdf7';
      for (let i = 0; i < petals; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI * 2) / petals);
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.46, r * 0.2, r * 0.36, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
      ctx.fillStyle = '#ffca3a';
      ctx.fill();
      break;
    }

    case 'heart-gloss': {
      traceVectorShapePath(ctx, 'heart', r * 0.88);
      const grad = ctx.createLinearGradient(-r * 0.5, -r * 0.6, r * 0.5, r * 0.7);
      grad.addColorStop(0, '#ff8fab');
      grad.addColorStop(1, '#fb6f92');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = r * 0.08;
      ctx.stroke();
      // Gloss highlight
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.3, -r * 0.24, r * 0.13, r * 0.07, -0.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'ribbon': {
      ctx.fillStyle = '#f4a2b8';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = r * 0.06;
      // Left & right loops
      ctx.beginPath();
      ctx.ellipse(-r * 0.42, -r * 0.1, r * 0.42, r * 0.28, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(r * 0.42, -r * 0.1, r * 0.42, r * 0.28, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Tails
      ctx.beginPath();
      ctx.moveTo(-r * 0.1, r * 0.06);
      ctx.lineTo(-r * 0.44, r * 0.72);
      ctx.lineTo(-r * 0.16, r * 0.62);
      ctx.lineTo(0, r * 0.14);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(r * 0.1, r * 0.06);
      ctx.lineTo(r * 0.44, r * 0.72);
      ctx.lineTo(r * 0.16, r * 0.62);
      ctx.lineTo(0, r * 0.14);
      ctx.closePath();
      ctx.fill();
      // Center knot
      ctx.beginPath();
      ctx.arc(0, -r * 0.04, r * 0.18, 0, Math.PI * 2);
      ctx.fillStyle = '#ec8ca6';
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'washi-tape': {
      // Translucent vintage striped masking tape with torn zig-zag ends
      const hw = r * 1.15;
      const hh = r * 0.34;
      ctx.fillStyle = 'rgba(245, 232, 200, 0.88)';
      ctx.beginPath();
      ctx.moveTo(-hw, -hh);
      ctx.lineTo(hw, -hh);
      // Right jagged edge
      for (let i = 0; i < 6; i++) {
        const yy = -hh + ((i + 0.5) * (hh * 2)) / 6;
        ctx.lineTo(hw - (i % 2 === 0 ? r * 0.09 : 0), yy);
      }
      ctx.lineTo(hw, hh);
      ctx.lineTo(-hw, hh);
      // Left jagged edge
      for (let i = 5; i >= 0; i--) {
        const yy = -hh + ((i + 0.5) * (hh * 2)) / 6;
        ctx.lineTo(-hw + (i % 2 === 0 ? r * 0.09 : 0), yy);
      }
      ctx.closePath();
      ctx.fill();
      // Diagonal pastel stripes
      ctx.save();
      ctx.clip();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(218, 165, 110, 0.38)';
      ctx.lineWidth = r * 0.09;
      for (let x = -hw * 1.6; x < hw * 1.6; x += r * 0.28) {
        ctx.beginPath();
        ctx.moveTo(x, -hh * 1.5);
        ctx.lineTo(x + hh * 2, hh * 1.5);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }

    case 'postmark': {
      // Vintage circular film airmail stamp
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(220, 175, 108, 0.92)';
      ctx.fillStyle = 'rgba(220, 175, 108, 0.92)';
      ctx.lineWidth = r * 0.07;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.84, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = r * 0.035;
      ctx.setLineDash([r * 0.1, r * 0.08]);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.66, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = `700 ${Math.round(r * 0.24)}px ui-monospace, SFMono-Regular, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('AIR MAIL', 0, -r * 0.22);
      ctx.font = `700 ${Math.round(r * 0.26)}px ui-monospace, SFMono-Regular, monospace`;
      ctx.fillText('35MM', 0, r * 0.14);
      ctx.lineWidth = r * 0.035;
      ctx.beginPath();
      ctx.moveTo(-r * 0.52, -r * 0.02);
      ctx.lineTo(r * 0.52, -r * 0.02);
      ctx.stroke();
      break;
    }

    case 'film-35mm': {
      const hw = r * 0.98;
      const hh = r * 0.44;
      traceRoundedRect(ctx, -hw, -hh, hw * 2, hh * 2, r * 0.14);
      ctx.fillStyle = '#14161a';
      ctx.fill();
      ctx.strokeStyle = '#f5a524';
      ctx.lineWidth = r * 0.07;
      ctx.stroke();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#f5a524';
      ctx.font = `800 ${Math.round(r * 0.46)}px ui-monospace, SFMono-Regular, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('35MM', 0, r * 0.03);
      break;
    }

    case 'rec-badge': {
      const hw = r * 0.96;
      const hh = r * 0.42;
      traceRoundedRect(ctx, -hw, -hh, hw * 2, hh * 2, r * 0.16);
      ctx.fillStyle = 'rgba(15, 17, 22, 0.86)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
      ctx.lineWidth = r * 0.05;
      ctx.stroke();
      ctx.shadowColor = 'transparent';
      ctx.beginPath();
      ctx.arc(-r * 0.48, 0, r * 0.16, 0, Math.PI * 2);
      ctx.fillStyle = '#ff4d4f';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.round(r * 0.42)}px ui-monospace, SFMono-Regular, monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('REC', -r * 0.2, r * 0.03);
      break;
    }

    case 'date-stamp': {
      const now = new Date();
      const yy = String(now.getFullYear()).slice(-2);
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const dd = String(now.getDate()).padStart(2, '0');
      const label = `'${yy} ${mm} ${dd}`;
      ctx.shadowColor = 'rgba(255, 108, 28, 0.72)';
      ctx.shadowBlur = r * 0.24;
      ctx.shadowOffsetY = 0;
      ctx.fillStyle = '#ff7b29';
      ctx.font = `800 ${Math.round(r * 0.44)}px ui-monospace, SFMono-Regular, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, 0);
      break;
    }

    case 'star-doodle': {
      ctx.strokeStyle = '#fff5d6';
      ctx.fillStyle = '#ffe082';
      ctx.lineWidth = r * 0.08;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      const spikes = 5;
      for (let i = 0; i < spikes * 2; i++) {
        const rad = i % 2 === 0 ? r * 0.82 : r * 0.36;
        const a = (i * Math.PI) / spikes - Math.PI / 2;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'cloud-cute': {
      traceVectorShapePath(ctx, 'cloud', r * 0.86);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      // Tiny kawaii eyes & rosy cheeks
      ctx.fillStyle = '#3c4048';
      ctx.beginPath();
      ctx.arc(-r * 0.2, r * 0.02, r * 0.055, 0, Math.PI * 2);
      ctx.arc(r * 0.2, r * 0.02, r * 0.055, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 140, 168, 0.55)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.34, r * 0.12, r * 0.09, r * 0.055, 0, 0, Math.PI * 2);
      ctx.ellipse(r * 0.34, r * 0.12, r * 0.09, r * 0.055, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'cherry': {
      // Stems
      ctx.strokeStyle = '#52b788';
      ctx.lineWidth = r * 0.08;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-r * 0.34, r * 0.26);
      ctx.quadraticCurveTo(-r * 0.18, -r * 0.36, r * 0.06, -r * 0.66);
      ctx.quadraticCurveTo(r * 0.28, -r * 0.3, r * 0.34, r * 0.26);
      ctx.stroke();
      // Leaf
      ctx.fillStyle = '#52b788';
      ctx.beginPath();
      ctx.ellipse(r * 0.28, -r * 0.56, r * 0.24, r * 0.11, -0.35, 0, Math.PI * 2);
      ctx.fill();
      // Two cherries
      const drawBerry = (bx: number, by: number) => {
        ctx.beginPath();
        ctx.arc(bx, by, r * 0.3, 0, Math.PI * 2);
        ctx.fillStyle = '#e63946';
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.beginPath();
        ctx.arc(bx - r * 0.1, by - r * 0.1, r * 0.075, 0, Math.PI * 2);
        ctx.fill();
      };
      drawBerry(-r * 0.34, r * 0.36);
      drawBerry(r * 0.32, r * 0.42);
      break;
    }
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Top-Level Overlay Renderer (PiP Shaped Photo Frames + Vector Stickers)
// ---------------------------------------------------------------------------

function renderOverlaysOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  items: CollageItem[],
  overlays: CollageOverlay[],
  opts: RenderCollageOptions,
) {
  if (!overlays || overlays.length === 0) return;
  const shortEdge = Math.min(width, height);
  const scale = shortEdge / 1000;

  for (const ov of overlays) {
    const cx = ov.x * width;
    const cy = ov.y * height;
    const r = ov.size * shortEdge * 0.5;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((ov.rotation * Math.PI) / 180);

    if (ov.kind === 'sticker') {
      drawVectorSticker(ctx, ov.stickerId, r);
      if (opts.showGuides && opts.selectedOverlayId === ov.id) {
        ctx.save();
        ctx.strokeStyle = '#f5a524';
        ctx.lineWidth = Math.max(2, 3 * scale);
        ctx.setLineDash([9 * scale, 6 * scale]);
        traceRoundedRect(ctx, -r * 1.15, -r * 1.05, r * 2.3, r * 2.1, r * 0.18);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
      continue;
    }

    // PiP Shaped Photo/Video Frame Overlay
    const sourceItem = ov.sourceItemId
      ? items.find((it) => it.id === ov.sourceItemId) ?? items[0]
      : items[0];
    const srcCanvas =
      ov.customCanvas ?? (sourceItem ? getItemMediaSource(sourceItem, opts.videoMaxEdge ?? 1080) : undefined);
    if (!srcCanvas) {
      ctx.restore();
      continue;
    }
    const isVid = typeof HTMLVideoElement !== 'undefined' && srcCanvas instanceof HTMLVideoElement;
    const srcW = isVid ? srcCanvas.videoWidth : (srcCanvas as HTMLCanvasElement).width;
    const srcH = isVid ? srcCanvas.videoHeight : (srcCanvas as HTMLCanvasElement).height;
    const itemAspect = srcW / Math.max(1, srcH);
    const strokePx = ov.strokeEnabled ? Math.max(2, ov.strokeWidth * scale) : 0;

    // Elevation shadow (lightweight offset silhouette during live video/drag preview to avoid heavy mobile CPU blur)
    ctx.save();
    if (opts.fastPreview) {
      ctx.translate(0, 8 * scale);
      traceVectorShapePath(ctx, ov.shape, r, itemAspect);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.fill();
    } else {
      traceVectorShapePath(ctx, ov.shape, r, itemAspect);
      ctx.shadowColor = 'rgba(0, 0, 0, 0.36)';
      ctx.shadowBlur = 28 * scale;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 12 * scale;
      ctx.fillStyle = ov.shape === 'polaroid' ? '#ffffff' : 'rgba(255,255,255,0.01)';
      ctx.fill();
    }
    ctx.restore();

    if (ov.shape === 'polaroid') {
      const hw = r * 0.88;
      const hh = r * 1.06;
      const borderSide = r * 0.1;
      const borderTop = r * 0.11;
      const borderBottom = r * 0.32;
      traceRoundedRect(ctx, -hw, -hh, hw * 2, hh * 2, r * 0.045);
      ctx.fillStyle = '#fcfbf8';
      ctx.fill();
      if (strokePx > 0) {
        ctx.strokeStyle = 'rgba(0,0,0,0.08)';
        ctx.lineWidth = Math.max(1, scale * 1.5);
        ctx.stroke();
      }
      const px = -hw + borderSide;
      const py = -hh + borderTop;
      const pw = hw * 2 - borderSide * 2;
      const ph = hh * 2 - borderTop - borderBottom;
      ctx.save();
      traceRoundedRect(ctx, px, py, pw, ph, r * 0.015);
      ctx.clip();
      drawCoverImage(ctx, srcCanvas, px, py, pw, ph, 0, 0);
      ctx.restore();
    } else if (ov.shape === 'original') {
      const a = Math.max(0.45, Math.min(2.2, itemAspect || 1));
      const hw = a >= 1 ? r : r * a;
      const hh = a >= 1 ? r / a : r;
      ctx.save();
      traceVectorShapePath(ctx, 'original', r, itemAspect);
      ctx.clip();
      drawCoverImage(ctx, srcCanvas, -hw, -hh, hw * 2, hh * 2, 0, 0);
      ctx.restore();
      if (strokePx > 0) {
        ctx.save();
        traceVectorShapePath(ctx, 'original', r, itemAspect);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = strokePx;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();
      }
    } else {
      ctx.save();
      traceVectorShapePath(ctx, ov.shape, r, itemAspect);
      ctx.clip();
      drawCoverImage(ctx, srcCanvas, -r * 1.06, -r * 1.06, r * 2.12, r * 2.12, 0, 0);
      ctx.restore();
      if (strokePx > 0) {
        ctx.save();
        traceVectorShapePath(ctx, ov.shape, r, itemAspect);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = strokePx;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();
      }
    }

    if (opts.showGuides && opts.selectedOverlayId === ov.id) {
      ctx.save();
      traceVectorShapePath(ctx, ov.shape, r + strokePx * 0.5 + 4 * scale, itemAspect);
      ctx.strokeStyle = '#f5a524';
      ctx.lineWidth = Math.max(2, 3.2 * scale);
      ctx.setLineDash([10 * scale, 7 * scale]);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// Main Collage Renderer (used for BOTH live preview & 2400px+ high-res export)
// ---------------------------------------------------------------------------

export type RenderCollageOptions = {
  selectedId?: string | null;
  selectedOverlayId?: string | null;
  swapSourceIndex?: number | null;
  showGuides?: boolean;
  overlays?: CollageOverlay[];
  /** Skip heavy CPU shadowBlur during live video / drag preview for smooth mobile FPS */
  fastPreview?: boolean;
  /** Cap WebGL graded video max edge during live preview (e.g. 720 on mobile, 1080 on export) */
  videoMaxEdge?: number;
};

function isLightHexColor(hex: string): boolean {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (full.length !== 6) return true;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return true;
  const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luma > 0.54;
}

function drawEmptyPlaceholderPlus(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  minDim: number,
  isLight: boolean,
  scale: number,
) {
  const badgeR = Math.max(18 * scale, Math.min(minDim * 0.18, 42 * scale));
  const arm = badgeR * 0.44;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, badgeR, 0, Math.PI * 2);
  ctx.fillStyle = isLight ? 'rgba(20, 24, 32, 0.06)' : 'rgba(255, 255, 255, 0.08)';
  ctx.fill();
  ctx.strokeStyle = isLight ? 'rgba(20, 24, 32, 0.28)' : 'rgba(255, 255, 255, 0.32)';
  ctx.lineWidth = Math.max(1.5, 2.2 * scale);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx - arm, cy);
  ctx.lineTo(cx + arm, cy);
  ctx.moveTo(cx, cy - arm);
  ctx.lineTo(cx, cy + arm);
  ctx.strokeStyle = isLight ? 'rgba(20, 24, 32, 0.62)' : 'rgba(255, 255, 255, 0.78)';
  ctx.lineWidth = Math.max(2.2, 3.6 * scale);
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}

export function renderCollageCanvas(
  canvas: HTMLCanvasElement,
  items: CollageItem[],
  config: CollageConfig,
  longEdge: number,
  opts: RenderCollageOptions = {},
) {
  const { width, height } = getCollageDimensions(config.aspect, longEdge);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Background fill
  ctx.fillStyle = config.bgColor;
  ctx.fillRect(0, 0, width, height);

  const shortEdge = Math.min(width, height);
  const scale = shortEdge / 1000;

  if (items.length === 0) {
    if (opts.showGuides !== false) {
      const isLight = isLightHexColor(config.bgColor);
      const fillCol = isLight ? 'rgba(20, 24, 32, 0.045)' : 'rgba(255, 255, 255, 0.055)';
      const strokeCol = isLight ? 'rgba(20, 24, 32, 0.34)' : 'rgba(255, 255, 255, 0.38)';
      const dashLen = 13 * scale;
      const dashGap = 9 * scale;
      const lineW = Math.max(2, 3 * scale);

      if (config.mode === 'grid') {
        const rects = computeGridCellRects(width, height, config, 0);
        const rad = config.radius * scale;
        rects.forEach((rect) => {
          ctx.save();
          traceRoundedRect(ctx, rect.x, rect.y, rect.w, rect.h, rad);
          ctx.fillStyle = fillCol;
          ctx.fill();
          ctx.strokeStyle = strokeCol;
          ctx.lineWidth = lineW;
          ctx.setLineDash([dashLen, dashGap]);
          ctx.stroke();
          ctx.restore();
          drawEmptyPlaceholderPlus(
            ctx,
            rect.x + rect.w * 0.5,
            rect.y + rect.h * 0.5,
            Math.min(rect.w, rect.h),
            isLight,
            scale,
          );
        });
      } else {
        // Shaped / PiP empty state: centered dashed circular placeholder + plus icon
        const cx = width * 0.5;
        const cy = height * 0.5;
        const r = shortEdge * 0.28;
        ctx.save();
        ctx.translate(cx, cy);
        traceVectorShapePath(ctx, 'circle', r, 1);
        ctx.fillStyle = fillCol;
        ctx.fill();
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = lineW;
        ctx.setLineDash([dashLen, dashGap]);
        ctx.stroke();
        ctx.restore();
        drawEmptyPlaceholderPlus(ctx, cx, cy, r * 2, isLight, scale);
      }
    }

    if (opts.overlays && opts.overlays.length > 0) {
      renderOverlaysOnCanvas(ctx, width, height, items, opts.overlays, opts);
    }
    return;
  }

  const vMaxEdge = opts.videoMaxEdge ?? 1080;

  if (config.mode === 'grid') {
    const rects = computeGridCellRects(width, height, config, items.length);
    const rad = config.radius * scale;

    rects.forEach((rect, idx) => {
      // Never silently duplicate one photo into several slots: a slot
      // without a photo is an empty placeholder (preview only; exports
      // leave it as background), so "2 張" with 1 photo is visibly short.
      const item = idx < items.length ? items[idx] : undefined;
      if (!item) {
        if (opts.showGuides !== false) {
          const isLight = isLightHexColor(config.bgColor);
          ctx.save();
          traceRoundedRect(ctx, rect.x, rect.y, rect.w, rect.h, rad);
          ctx.fillStyle = isLight ? 'rgba(20, 24, 32, 0.045)' : 'rgba(255, 255, 255, 0.055)';
          ctx.fill();
          ctx.strokeStyle = isLight ? 'rgba(20, 24, 32, 0.34)' : 'rgba(255, 255, 255, 0.38)';
          ctx.lineWidth = Math.max(2, 3 * scale);
          ctx.setLineDash([13 * scale, 9 * scale]);
          ctx.stroke();
          ctx.restore();
          drawEmptyPlaceholderPlus(ctx, rect.x + rect.w * 0.5, rect.y + rect.h * 0.5, Math.min(rect.w, rect.h), isLight, scale);
        }
        return;
      }
      ctx.save();
      traceRoundedRect(ctx, rect.x, rect.y, rect.w, rect.h, rad);
      ctx.clip();
      drawCoverImage(ctx, getItemMediaSource(item, vMaxEdge), rect.x, rect.y, rect.w, rect.h, item.focusX, item.focusY, item.mediaZoom ?? 1);
      ctx.restore();

      if (opts.showGuides && opts.swapSourceIndex === idx) {
        // The old ~5px dash (≈1 CSS px once the 1920px canvas is shrunk to a
        // phone preview) made the selected cell nearly invisible. Use a
        // thicker solid amber ring plus a light tint so it reads at a glance.
        const lw = Math.max(4, 12 * scale);
        ctx.save();
        traceRoundedRect(ctx, rect.x, rect.y, rect.w, rect.h, rad);
        ctx.fillStyle = 'rgba(245, 165, 36, 0.16)';
        ctx.fill();
        traceRoundedRect(ctx, rect.x + lw / 2, rect.y + lw / 2, rect.w - lw, rect.h - lw, Math.max(0, rad - lw / 2));
        ctx.strokeStyle = '#f5a524';
        ctx.lineWidth = lw;
        ctx.stroke();
        ctx.restore();
      }
    });

    if (opts.overlays && opts.overlays.length > 0) {
      renderOverlaysOnCanvas(ctx, width, height, items, opts.overlays, opts);
    }
    return;
  }

  // Shaped / Creative Mode
  const isPip = config.shapedStyle === 'pip';
  const overlayItems = isPip
    ? items.length > 1
      ? items.slice(1)
      : [items[0]]
    : items;

  // In PiP mode, draw items[0] as full-bleed (or padded) hero background
  if (isPip && items[0]) {
    const pad = Math.min(config.padding, 36) * scale;
    const rad = config.radius * scale;
    const bx = pad;
    const by = pad;
    const bw = Math.max(1, width - pad * 2);
    const bh = Math.max(1, height - pad * 2);
    ctx.save();
    traceRoundedRect(ctx, bx, by, bw, bh, rad);
    ctx.clip();
    drawCoverImage(ctx, getItemMediaSource(items[0], vMaxEdge), bx, by, bw, bh, items[0].focusX, items[0].focusY, items[0].mediaZoom ?? 1);
    ctx.restore();
  }

  const strokePx = config.strokeEnabled ? Math.max(2, config.strokeWidth * scale) : 0;

  for (const item of overlayItems) {
    const cx = item.x * width;
    const cy = item.y * height;
    const r = item.size * shortEdge * 0.5;
    const mediaSrc = getItemMediaSource(item, vMaxEdge);
    const isVid = typeof HTMLVideoElement !== 'undefined' && mediaSrc instanceof HTMLVideoElement;
    const mw = isVid ? mediaSrc.videoWidth : (mediaSrc as HTMLCanvasElement).width;
    const mh = isVid ? mediaSrc.videoHeight : (mediaSrc as HTMLCanvasElement).height;
    const itemAspect = mw / Math.max(1, mh);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((item.rotation * Math.PI) / 180);

    // Elevation shadow behind the shaped cutout (skip heavy CPU blur during live video/drag preview)
    ctx.save();
    if (opts.fastPreview) {
      ctx.translate(0, 8 * scale);
      traceVectorShapePath(ctx, item.shape, r, itemAspect);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.20)';
      ctx.fill();
    } else {
      traceVectorShapePath(ctx, item.shape, r, itemAspect);
      ctx.shadowColor = 'rgba(0, 0, 0, 0.34)';
      ctx.shadowBlur = 28 * scale;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 12 * scale;
      ctx.fillStyle = item.shape === 'polaroid' ? '#ffffff' : 'rgba(255,255,255,0.01)';
      ctx.fill();
    }
    ctx.restore();

    if (item.shape === 'polaroid') {
      const hw = r * 0.88;
      const hh = r * 1.06;
      const borderSide = r * 0.1;
      const borderTop = r * 0.11;
      const borderBottom = r * 0.32;
      traceRoundedRect(ctx, -hw, -hh, hw * 2, hh * 2, r * 0.045);
      ctx.fillStyle = '#fcfbf8';
      ctx.fill();
      if (strokePx > 0) {
        ctx.strokeStyle = 'rgba(0,0,0,0.08)';
        ctx.lineWidth = Math.max(1, scale * 1.5);
        ctx.stroke();
      }
      const px = -hw + borderSide;
      const py = -hh + borderTop;
      const pw = hw * 2 - borderSide * 2;
      const ph = hh * 2 - borderTop - borderBottom;
      ctx.save();
      traceRoundedRect(ctx, px, py, pw, ph, r * 0.015);
      ctx.clip();
      drawCoverImage(ctx, mediaSrc, px, py, pw, ph, item.focusX, item.focusY, item.mediaZoom ?? 1);
      ctx.restore();
    } else if (item.shape === 'original') {
      const a = Math.max(0.45, Math.min(2.2, itemAspect || 1));
      const hw = a >= 1 ? r : r * a;
      const hh = a >= 1 ? r / a : r;
      ctx.save();
      traceVectorShapePath(ctx, 'original', r, itemAspect);
      ctx.clip();
      drawCoverImage(ctx, mediaSrc, -hw, -hh, hw * 2, hh * 2, item.focusX, item.focusY, item.mediaZoom ?? 1);
      ctx.restore();

      if (strokePx > 0) {
        ctx.save();
        traceVectorShapePath(ctx, 'original', r, itemAspect);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = strokePx;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();
      }
    } else {
      ctx.save();
      traceVectorShapePath(ctx, item.shape, r, itemAspect);
      ctx.clip();
      drawCoverImage(ctx, mediaSrc, -r * 1.06, -r * 1.06, r * 2.12, r * 2.12, item.focusX, item.focusY, item.mediaZoom ?? 1);
      ctx.restore();

      if (strokePx > 0) {
        ctx.save();
        traceVectorShapePath(ctx, item.shape, r, itemAspect);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = strokePx;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();
      }
    }

    if (opts.showGuides && opts.selectedId === item.id) {
      ctx.save();
      traceVectorShapePath(ctx, item.shape, r + strokePx * 0.5 + 4 * scale, itemAspect);
      ctx.strokeStyle = '#f5a524';
      ctx.lineWidth = Math.max(2, 3.2 * scale);
      ctx.setLineDash([10 * scale, 7 * scale]);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  if (opts.overlays && opts.overlays.length > 0) {
    renderOverlaysOnCanvas(ctx, width, height, items, opts.overlays, opts);
  }
}

// ---------------------------------------------------------------------------
// Hit-Testing for Pointer Drag / Swap
// ---------------------------------------------------------------------------

export function hitTestOverlay(
  normX: number,
  normY: number,
  width: number,
  height: number,
  overlays: CollageOverlay[],
): string | null {
  if (!overlays || overlays.length === 0) return null;
  const shortEdge = Math.min(width, height);
  const px = normX * width;
  const py = normY * height;

  for (let i = overlays.length - 1; i >= 0; i--) {
    const ov = overlays[i];
    const cx = ov.x * width;
    const cy = ov.y * height;
    const r = Math.max(24, ov.size * shortEdge * 0.56);
    const dx = px - cx;
    const dy = py - cy;
    if (dx * dx + dy * dy <= r * r) {
      return ov.id;
    }
  }
  return null;
}

export function hitTestGridCell(
  normX: number,
  normY: number,
  width: number,
  height: number,
  config: CollageConfig,
  itemCount = 1,
): number {
  const px = normX * width;
  const py = normY * height;
  const rects = computeGridCellRects(width, height, config, itemCount);
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) {
      return i;
    }
  }
  return -1;
}

export function hitTestShapedLayer(
  normX: number,
  normY: number,
  width: number,
  height: number,
  items: CollageItem[],
  config: CollageConfig,
): string | null {
  const isPip = config.shapedStyle === 'pip';
  const overlayItems = isPip
    ? items.length > 1
      ? items.slice(1)
      : [items[0]]
    : items;
  const shortEdge = Math.min(width, height);
  const px = normX * width;
  const py = normY * height;

  for (let i = overlayItems.length - 1; i >= 0; i--) {
    const item = overlayItems[i];
    const cx = item.x * width;
    const cy = item.y * height;
    const r = item.size * shortEdge * 0.52;
    const dx = px - cx;
    const dy = py - cy;
    if (dx * dx + dy * dy <= r * r) {
      return item.id;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// One-Click Randomize for Shaped Collage
// ---------------------------------------------------------------------------

export function randomizeShapedCollage(
  items: CollageItem[],
  shapedStyle: ShapedStyle,
): { items: CollageItem[]; bgColor: string } {
  const shapes: CollageShapeId[] = ['circle', 'cloud', 'heart', 'scallop', 'arch', 'polaroid'];
  const bgPool = COLLAGE_BG_SWATCHES.map((s) => s.color);
  const bgColor = bgPool[Math.floor(Math.random() * bgPool.length)];

  // Well-balanced non-cluttered anchor points
  const anchors: [number, number][] =
    shapedStyle === 'pip'
      ? [
          [0.74, 0.74],
          [0.26, 0.26],
          [0.74, 0.27],
          [0.26, 0.74],
          [0.5, 0.78],
          [0.5, 0.24],
        ]
      : [
          [0.3, 0.3],
          [0.7, 0.32],
          [0.32, 0.7],
          [0.7, 0.7],
          [0.5, 0.5],
          [0.5, 0.22],
        ];

  // Shuffle anchors & shapes for variety
  const shuffledAnchors = [...anchors].sort(() => Math.random() - 0.5);
  const shuffledShapes = [...shapes].sort(() => Math.random() - 0.5);

  const nextItems = items.map((item, idx) => {
    const anchorIdx = shapedStyle === 'pip' ? Math.max(0, idx - 1) : idx;
    const [ax, ay] = shuffledAnchors[anchorIdx % shuffledAnchors.length];
    const jitterX = (Math.random() - 0.5) * 0.08;
    const jitterY = (Math.random() - 0.5) * 0.08;
    const baseSize = shapedStyle === 'pip' ? 0.36 : items.length <= 2 ? 0.54 : items.length <= 4 ? 0.44 : 0.36;
    const size = Math.max(0.24, Math.min(0.66, baseSize + (Math.random() - 0.5) * 0.08));
    const rotation = Math.round((Math.random() - 0.5) * 28); // -14..+14 deg
    return {
      ...item,
      shape: shuffledShapes[idx % shuffledShapes.length],
      x: Math.max(0.18, Math.min(0.82, ax + jitterX)),
      y: Math.max(0.18, Math.min(0.82, ay + jitterY)),
      size,
      rotation,
    };
  });

  return { items: nextItems, bgColor };
}
