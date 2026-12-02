export type CollageMode = 'grid' | 'shaped' | 'contact';
export type ShapedStyle = 'pip' | 'freeform';
export type FilmFrameAspect = '3:2' | '4:3';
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

export type FilmStripObj = {
  id: string;
  /** Normalized center X on canvas (0..1) */
  x: number;
  /** Normalized center Y on canvas (0..1) */
  y: number;
  /** Scale multiplier (0.45..1.40) relative to canvas short edge */
  scale: number;
  /** Tilt angle in degrees (-35..+35) */
  rotation: number;
  /** Number of photo frames in this strip (2..6) */
  frameCount: number;
  /** Assigned photo item IDs for each slot in this strip */
  itemIds: string[];
};

export type CollageItem = {
  id: string;
  name: string;
  canvas: HTMLCanvasElement;
  /** Focus offset in grid/background cover-crop (-1..1) */
  focusX: number;
  focusY: number;
  /** Shaped mode properties */
  shape: CollageShapeId;
  /** Normalized center position on canvas (0..1) */
  x: number;
  y: number;
  /** Diameter/scale relative to canvas short edge (0.18..0.85) */
  size: number;
  /** Tilt angle in degrees (-25..+25) */
  rotation: number;
};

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
  // 35mm Freeform Film Strips on Canvas options
  filmFrameAspect: FilmFrameAspect;
  filmStrips: FilmStripObj[];
  contactFilmStock: string;
  contactTitle: string;
  contactStartFrame: number; // 1..99
};

export const FILM_FRAME_ASPECTS: { id: FilmFrameAspect; label: string; ratio: number }[] = [
  { id: '3:2', label: '3:2 經典 35mm', ratio: 1.5 },
  { id: '4:3', label: '4:3 復古畫幅', ratio: 4 / 3 },
];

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
  filmFrameAspect: '3:2',
  filmStrips: [],
  contactFilmStock: 'FILTERROOM 400',
  contactTitle: '',
  contactStartFrame: 1,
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

export type GridLayoutSpec = {
  id: string;
  label: string;
  slotCount: number;
  cells: GridCellSpec[];
};

export const GRID_LAYOUTS: GridLayoutSpec[] = [
  {
    id: 'split-h',
    label: '左右雙格',
    slotCount: 2,
    cells: [
      { x: 0, y: 0, w: 0.5, h: 1 },
      { x: 0.5, y: 0, w: 0.5, h: 1 },
    ],
  },
  {
    id: 'cinema-v',
    label: '上下電影雙格',
    slotCount: 2,
    cells: [
      { x: 0, y: 0, w: 1, h: 0.5 },
      { x: 0, y: 0.5, w: 1, h: 0.5 },
    ],
  },
  {
    id: 'filmstrip-3',
    label: '三格底片長條',
    slotCount: 3,
    cells: [
      { x: 0, y: 0, w: 1, h: 1 / 3 },
      { x: 0, y: 1 / 3, w: 1, h: 1 / 3 },
      { x: 0, y: 2 / 3, w: 1, h: 1 / 3 },
    ],
  },
  {
    id: 'hero-2',
    label: '一大兩小',
    slotCount: 3,
    cells: [
      { x: 0, y: 0, w: 1, h: 0.58 },
      { x: 0, y: 0.58, w: 0.5, h: 0.42 },
      { x: 0.5, y: 0.58, w: 0.5, h: 0.42 },
    ],
  },
  {
    id: 'grid-2x2',
    label: '2×2 四格',
    slotCount: 4,
    cells: [
      { x: 0, y: 0, w: 0.5, h: 0.5 },
      { x: 0.5, y: 0, w: 0.5, h: 0.5 },
      { x: 0, y: 0.5, w: 0.5, h: 0.5 },
      { x: 0.5, y: 0.5, w: 0.5, h: 0.5 },
    ],
  },
  {
    id: 'hero-3',
    label: '一大三小',
    slotCount: 4,
    cells: [
      { x: 0, y: 0, w: 1, h: 0.62 },
      { x: 0, y: 0.62, w: 1 / 3, h: 0.38 },
      { x: 1 / 3, y: 0.62, w: 1 / 3, h: 0.38 },
      { x: 2 / 3, y: 0.62, w: 1 / 3, h: 0.38 },
    ],
  },
  {
    id: 'contact-2x3',
    label: '2×3 六格印樣',
    slotCount: 6,
    cells: [
      { x: 0, y: 0, w: 0.5, h: 1 / 3 },
      { x: 0.5, y: 0, w: 0.5, h: 1 / 3 },
      { x: 0, y: 1 / 3, w: 0.5, h: 1 / 3 },
      { x: 0.5, y: 1 / 3, w: 0.5, h: 1 / 3 },
      { x: 0, y: 2 / 3, w: 0.5, h: 1 / 3 },
      { x: 0.5, y: 2 / 3, w: 0.5, h: 1 / 3 },
    ],
  },
];

export function pickDefaultGridLayout(count: number): string {
  if (count <= 2) return 'split-h';
  if (count === 3) return 'hero-2';
  if (count === 4) return 'grid-2x2';
  return 'contact-2x3';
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
  img: HTMLCanvasElement,
  x: number,
  y: number,
  w: number,
  h: number,
  focusX = 0,
  focusY = 0,
) {
  const iw = img.width;
  const ih = img.height;
  if (iw <= 0 || ih <= 0 || w <= 0 || h <= 0) return;

  const scale = Math.max(w / iw, h / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  const maxShiftX = (dw - w) * 0.5;
  const maxShiftY = (dh - h) * 0.5;
  const fx = Math.max(-1, Math.min(1, focusX));
  const fy = Math.max(-1, Math.min(1, focusY));
  const dx = x - maxShiftX + fx * maxShiftX;
  const dy = y - maxShiftY + fy * maxShiftY;

  ctx.drawImage(img, dx, dy, dw, dh);
}

// ---------------------------------------------------------------------------
// Computed Cell Rectangles for Grid Mode
// ---------------------------------------------------------------------------

export function computeGridCellRects(
  width: number,
  height: number,
  config: CollageConfig,
): { x: number; y: number; w: number; h: number }[] {
  const layout = GRID_LAYOUTS.find((l) => l.id === config.gridLayoutId) ?? GRID_LAYOUTS[0];
  const scale = Math.min(width, height) / 1000;
  const pad = config.padding * scale;
  const gap = config.gap * scale;
  const innerW = Math.max(1, width - pad * 2);
  const innerH = Math.max(1, height - pad * 2);

  return layout.cells.map((c) => {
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
// 35mm Freeform Film Strips on Canvas (Fixed 3:2 / 4:3 Frame Aspect)
// ---------------------------------------------------------------------------

function makeStripId(seq: number): string {
  return `strip_${Date.now().toString(36)}_${seq}_${Math.random().toString(36).slice(2, 6)}`;
}

function buildSlotItemIds(items: CollageItem[], count: number, startOffset = 0): string[] {
  const ids: string[] = [];
  if (items.length === 0) return ids;
  for (let i = 0; i < count; i += 1) {
    ids.push(items[(startOffset + i) % items.length].id);
  }
  return ids;
}

export function createInitialFilmStrips(items: CollageItem[]): FilmStripObj[] {
  if (items.length > 4) {
    const firstCount = Math.max(3, Math.min(6, Math.ceil(items.length / 2)));
    const secondCount = Math.max(2, Math.min(6, items.length - firstCount));
    return [
      {
        id: 'strip_init_1',
        x: 0.48,
        y: 0.34,
        scale: 0.88,
        rotation: -6,
        frameCount: firstCount,
        itemIds: buildSlotItemIds(items, firstCount, 0),
      },
      {
        id: 'strip_init_2',
        x: 0.52,
        y: 0.68,
        scale: 0.88,
        rotation: 5,
        frameCount: secondCount,
        itemIds: buildSlotItemIds(items, secondCount, firstCount),
      },
    ];
  }

  const count = Math.max(3, Math.min(6, items.length || 3));
  return [
    {
      id: 'strip_init_1',
      x: 0.5,
      y: 0.52,
      scale: 0.92,
      rotation: -4,
      frameCount: count,
      itemIds: buildSlotItemIds(items, count, 0),
    },
  ];
}

export function createNewFilmStrip(existing: FilmStripObj[], items: CollageItem[]): FilmStripObj {
  const idx = existing.length;
  const presets: [number, number, number, number][] = [
    [0.5, 0.5, 0.9, -4],
    [0.52, 0.69, 0.88, 5],
    [0.48, 0.25, 0.84, 4],
    [0.52, 0.82, 0.82, -6],
  ];
  const [x, y, scale, rotation] = presets[idx % presets.length];
  const totalPrevFrames = existing.reduce((acc, s) => acc + s.frameCount, 0);
  const frameCount = Math.max(3, Math.min(4, items.length || 3));
  return {
    id: makeStripId(idx + 1),
    x,
    y,
    scale,
    rotation,
    frameCount,
    itemIds: buildSlotItemIds(items, frameCount, totalPrevFrames),
  };
}

export function randomizeFilmStrips(strips: FilmStripObj[]): FilmStripObj[] {
  const n = strips.length;
  if (n === 0) return strips;
  const yAnchors: Record<number, number[]> = {
    1: [0.51],
    2: [0.33, 0.69],
    3: [0.24, 0.51, 0.78],
    4: [0.18, 0.40, 0.62, 0.83],
  };
  const ys = yAnchors[Math.min(4, Math.max(1, n))] ?? [0.5];
  const startSign = Math.random() < 0.5 ? -1 : 1;
  return strips.map((strip, idx) => {
    const sign = idx % 2 === 0 ? startSign : -startSign;
    const mag = 3 + Math.floor(Math.random() * 11); // 3..13 deg
    const jitterX = (Math.random() - 0.5) * 0.1;
    const jitterY = (Math.random() - 0.5) * 0.04;
    const baseScale = n === 1 ? 0.92 : n === 2 ? 0.88 : n === 3 ? 0.82 : 0.76;
    const scaleJitter = (Math.random() - 0.5) * 0.1;
    return {
      ...strip,
      x: Math.max(0.22, Math.min(0.78, 0.5 + jitterX)),
      y: Math.max(0.14, Math.min(0.86, (ys[idx] ?? 0.5) + jitterY)),
      rotation: sign * mag,
      scale: Math.round(Math.max(0.55, Math.min(1.18, baseScale + scaleJitter)) * 100) / 100,
    };
  });
}

export function ensureFilmStrips(strips: FilmStripObj[] | undefined, items: CollageItem[]): FilmStripObj[] {
  if (strips && strips.length > 0) return strips;
  return createInitialFilmStrips(items);
}

export type FilmStripGeometry = {
  cx: number;
  cy: number;
  rad: number;
  stripW: number;
  stripH: number;
  frameW: number;
  frameH: number;
  frameGap: number;
  endPad: number;
  topRailH: number;
  botRailH: number;
};

export function computeFilmStripGeometry(
  strip: FilmStripObj,
  width: number,
  height: number,
  frameAspectId: FilmFrameAspect,
): FilmStripGeometry {
  const shortEdge = Math.min(width, height);
  const frameAspect = frameAspectId === '4:3' ? 4 / 3 : 1.5;
  const count = Math.max(2, Math.min(6, Math.round(strip.frameCount)));
  // Normalize baseline so 3..5 frames fit comfortably on shortEdge while keeping true fixed frame aspect
  const refCols = Math.max(3, Math.min(5.2, count));
  const rawWidthRatio = 0.32 + refCols * frameAspect + (refCols - 1) * 0.085;
  const clampedScale = Math.max(0.45, Math.min(1.4, strip.scale));
  const frameH = ((shortEdge * 0.9) / rawWidthRatio) * clampedScale;
  const frameW = frameH * frameAspect;
  const frameGap = frameH * 0.085;
  const endPad = frameH * 0.16;
  const topRailH = frameH * 0.28;
  const botRailH = frameH * 0.28;
  const stripH = topRailH + frameH + botRailH;
  const stripW = endPad * 2 + count * frameW + (count - 1) * frameGap;

  return {
    cx: strip.x * width,
    cy: strip.y * height,
    rad: (strip.rotation * Math.PI) / 180,
    stripW,
    stripH,
    frameW,
    frameH,
    frameGap,
    endPad,
    topRailH,
    botRailH,
  };
}

export function hitTestFilmStrip(
  nx: number,
  ny: number,
  width: number,
  height: number,
  items: CollageItem[],
  config: CollageConfig,
): { stripId: string; frameIndex: number } | null {
  const strips = ensureFilmStrips(config.filmStrips, items);
  const px = nx * width;
  const py = ny * height;
  const frameAspect = config.filmFrameAspect ?? '3:2';

  // Iterate top-most strip first
  for (let i = strips.length - 1; i >= 0; i -= 1) {
    const strip = strips[i];
    const g = computeFilmStripGeometry(strip, width, height, frameAspect);
    const dx = px - g.cx;
    const dy = py - g.cy;
    const cos = Math.cos(-g.rad);
    const sin = Math.sin(-g.rad);
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;

    if (Math.abs(lx) <= g.stripW * 0.5 && Math.abs(ly) <= g.stripH * 0.5) {
      let frameIndex = -1;
      if (Math.abs(ly) <= g.frameH * 0.5) {
        const leftStart = -g.stripW * 0.5 + g.endPad;
        const count = Math.max(2, Math.min(6, Math.round(strip.frameCount)));
        for (let f = 0; f < count; f += 1) {
          const fx = leftStart + f * (g.frameW + g.frameGap);
          if (lx >= fx && lx <= fx + g.frameW) {
            frameIndex = f;
            break;
          }
        }
      }
      return { stripId: strip.id, frameIndex };
    }
  }
  return null;
}

function isDarkHexColor(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 110;
}

// ---------------------------------------------------------------------------
// Main Collage Renderer (used for BOTH live preview & 2400px+ high-res export)
// ---------------------------------------------------------------------------

export type RenderCollageOptions = {
  selectedId?: string | null;
  selectedStripId?: string | null;
  swapSourceIndex?: number | null;
  showGuides?: boolean;
};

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

  // Background fill (all modes including 35mm Film Strips respect the user's canvas background color)
  ctx.fillStyle = config.bgColor;
  ctx.fillRect(0, 0, width, height);

  if (items.length === 0) {
    return;
  }

  const shortEdge = Math.min(width, height);
  const scale = shortEdge / 1000;

  // ==================== Mode 3: 35mm Freeform Film Strips on Canvas ====================
  if (config.mode === 'contact') {
    const strips = ensureFilmStrips(config.filmStrips, items);
    const filmStock = (config.contactFilmStock || 'FILTERROOM 400').trim().toUpperCase();
    const sheetTitle = (config.contactTitle || '').trim();
    const startNum = Math.max(1, Math.min(99, Math.round(config.contactStartFrame ?? 1)));
    const frameAspect = config.filmFrameAspect ?? '3:2';
    const darkBg = isDarkHexColor(config.bgColor);

    // Optional canvas header text (top margin, contrast-aware)
    if (sheetTitle) {
      const headFs = Math.max(14, Math.round(shortEdge * 0.024));
      ctx.save();
      ctx.font = `600 ${headFs}px ui-monospace, "SF Mono", Menlo, monospace`;
      ctx.fillStyle = darkBg ? 'rgba(235, 230, 220, 0.78)' : 'rgba(24, 24, 28, 0.68)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(sheetTitle.toUpperCase(), width * 0.5, Math.max(headFs * 1.15, height * 0.042));
      ctx.restore();
    }

    const itemById = new Map<string, CollageItem>();
    for (const it of items) itemById.set(it.id, it);

    let runningFrameIdx = 0;

    for (let sIdx = 0; sIdx < strips.length; sIdx += 1) {
      const strip = strips[sIdx];
      const count = Math.max(2, Math.min(6, Math.round(strip.frameCount)));
      const g = computeFilmStripGeometry(strip, width, height, frameAspect);
      const halfW = g.stripW * 0.5;
      const halfH = g.stripH * 0.5;
      const stripRad = Math.max(2, g.frameH * 0.032);

      ctx.save();
      ctx.translate(g.cx, g.cy);
      ctx.rotate(g.rad);

      // 1. Soft physical drop shadow behind the 35mm acetate strip
      ctx.save();
      traceRoundedRect(ctx, -halfW, -halfH, g.stripW, g.stripH, stripRad);
      ctx.shadowColor = darkBg ? 'rgba(0, 0, 0, 0.62)' : 'rgba(15, 16, 20, 0.28)';
      ctx.shadowBlur = Math.max(10, g.frameH * 0.17);
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = Math.max(4, g.frameH * 0.065);
      ctx.fillStyle = '#111216';
      ctx.fill();
      ctx.restore();

      // 2. Crisp dark acetate film base + subtle edge sheen
      ctx.save();
      traceRoundedRect(ctx, -halfW, -halfH, g.stripW, g.stripH, stripRad);
      ctx.fillStyle = '#111216';
      ctx.fill();
      ctx.strokeStyle = darkBg ? 'rgba(255, 255, 255, 0.11)' : 'rgba(0, 0, 0, 0.35)';
      ctx.lineWidth = Math.max(1, g.frameH * 0.008);
      ctx.stroke();
      ctx.restore();

      // 3. Dedicated inner-lane 35mm die-cut sprocket perforations (zero overlap with outer text lane!)
      // Top rail: [0..38%] = amber text, [45..87%] = sprocket holes
      // Bottom rail: [13..55%] = sprocket holes, [62..94%] = frame numbers
      const holeH = g.topRailH * 0.42;
      const holeW = holeH * 0.72;
      const holeR = Math.max(1.2, holeW * 0.24);
      const holePitch = holeW * 2.25;
      const usableHoleW = Math.max(holeW * 2, g.stripW - g.endPad * 0.75);
      const holeCount = Math.max(5, Math.floor((usableHoleW - holeW) / holePitch) + 1);
      const totalHolesW = (holeCount - 1) * holePitch + holeW;
      const startHoleX = -totalHolesW * 0.5;
      const topHoleY = -halfH + g.topRailH * 0.45;
      const botHoleY = g.frameH * 0.5 + g.botRailH * 0.13;

      ctx.save();
      for (let hIdx = 0; hIdx < holeCount; hIdx += 1) {
        const hx = startHoleX + hIdx * holePitch;
        // Top sprocket punch-through
        traceRoundedRect(ctx, hx, topHoleY, holeW, holeH, holeR);
        ctx.fillStyle = darkBg ? '#1d2027' : config.bgColor;
        ctx.fill();
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
        ctx.lineWidth = Math.max(0.75, g.frameH * 0.0055);
        ctx.stroke();

        // Bottom sprocket punch-through
        traceRoundedRect(ctx, hx, botHoleY, holeW, holeH, holeR);
        ctx.fillStyle = darkBg ? '#1d2027' : config.bgColor;
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();

      // 4. Dedicated outer-lane amber-orange film edge codes & sequential frame numbers
      const markFs = Math.max(7, Math.round(g.topRailH * 0.27));
      const topTextY = -halfH + g.topRailH * 0.22;
      const botTextY = g.frameH * 0.5 + g.botRailH * 0.78;
      const leftStart = -halfW + g.endPad;

      ctx.save();
      ctx.font = `700 ${markFs}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
      ctx.textBaseline = 'middle';

      for (let f = 0; f < count; f += 1) {
        const fx = leftStart + f * (g.frameW + g.frameGap);
        const frameNum = String(startNum + runningFrameIdx + f).padStart(2, '0');
        const insetX = Math.max(2, g.frameW * 0.015);
        const maxLabelW = g.frameW - insetX * 2;

        // Top outer lane: film stock edge code
        ctx.textAlign = 'left';
        ctx.fillStyle = 'rgba(238, 152, 54, 0.86)';
        const topLabel = f % 2 === 0 ? `${filmStock} ▸` : `SAFETY FILM ${frameNum}`;
        ctx.fillText(topLabel, fx + insetX, topTextY, maxLabelW);

        // Bottom outer lane: sequential frame number (01A ▸) + right frame index
        ctx.fillStyle = 'rgba(244, 168, 70, 0.94)';
        ctx.textAlign = 'left';
        ctx.fillText(`${frameNum}A ▸`, fx + insetX, botTextY, maxLabelW * 0.65);

        ctx.fillStyle = 'rgba(235, 148, 52, 0.65)';
        ctx.textAlign = 'right';
        ctx.fillText(frameNum, fx + g.frameW - insetX, botTextY, maxLabelW * 0.32);
      }
      ctx.restore();

      // 5. Locked-aspect photo frames (object-cover, never stretched or squished)
      for (let f = 0; f < count; f += 1) {
        const fx = leftStart + f * (g.frameW + g.frameGap);
        const fy = -g.frameH * 0.5;
        const assignedId = strip.itemIds[f];
        const item =
          (assignedId ? itemById.get(assignedId) : undefined) ??
          items[(runningFrameIdx + f) % items.length];

        ctx.save();
        ctx.fillStyle = '#050507';
        ctx.fillRect(fx - 0.5, fy - 0.5, g.frameW + 1, g.frameH + 1);
        ctx.beginPath();
        ctx.rect(fx, fy, g.frameW, g.frameH);
        ctx.clip();
        drawCoverImage(ctx, item.canvas, fx, fy, g.frameW, g.frameH, item.focusX, item.focusY);
        ctx.restore();

        // Subtle inner emulsion gate highlight
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.lineWidth = Math.max(0.8, g.frameH * 0.005);
        ctx.strokeRect(fx, fy, g.frameW, g.frameH);
        ctx.restore();
      }

      // 6. Active strip selection guide (preview only)
      if (opts.showGuides && opts.selectedStripId === strip.id) {
        const padG = Math.max(4, g.frameH * 0.04);
        ctx.save();
        traceRoundedRect(ctx, -halfW - padG, -halfH - padG, g.stripW + padG * 2, g.stripH + padG * 2, stripRad + padG * 0.5);
        ctx.strokeStyle = '#f5a524';
        ctx.lineWidth = Math.max(2, 3.2 * scale);
        ctx.setLineDash([10 * scale, 7 * scale]);
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
      runningFrameIdx += count;
    }
    return;
  }

  if (config.mode === 'grid') {
    const rects = computeGridCellRects(width, height, config);
    const rad = config.radius * scale;

    rects.forEach((rect, idx) => {
      const item = items[idx % items.length];
      ctx.save();
      traceRoundedRect(ctx, rect.x, rect.y, rect.w, rect.h, rad);
      ctx.clip();
      drawCoverImage(ctx, item.canvas, rect.x, rect.y, rect.w, rect.h, item.focusX, item.focusY);
      ctx.restore();

      if (opts.showGuides && opts.swapSourceIndex === idx) {
        ctx.save();
        traceRoundedRect(ctx, rect.x + 2, rect.y + 2, rect.w - 4, rect.h - 4, rad);
        ctx.strokeStyle = '#f5a524';
        ctx.lineWidth = Math.max(3, 5 * scale);
        ctx.setLineDash([12 * scale, 8 * scale]);
        ctx.stroke();
        ctx.restore();
      }
    });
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
    drawCoverImage(ctx, items[0].canvas, bx, by, bw, bh, items[0].focusX, items[0].focusY);
    ctx.restore();
  }

  const strokePx = config.strokeEnabled ? Math.max(2, config.strokeWidth * scale) : 0;

  for (const item of overlayItems) {
    const cx = item.x * width;
    const cy = item.y * height;
    const r = item.size * shortEdge * 0.5;
    const itemAspect = item.canvas.width / Math.max(1, item.canvas.height);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((item.rotation * Math.PI) / 180);

    // Elevation shadow behind the shaped cutout
    ctx.save();
    traceVectorShapePath(ctx, item.shape, r, itemAspect);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.34)';
    ctx.shadowBlur = 28 * scale;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 12 * scale;
    ctx.fillStyle = item.shape === 'polaroid' ? '#ffffff' : 'rgba(255,255,255,0.01)';
    ctx.fill();
    ctx.restore();

    if (item.shape === 'polaroid') {
      // Polaroid card: crisp white frame + wider bottom chin + inset photo window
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
      drawCoverImage(ctx, item.canvas, px, py, pw, ph, item.focusX, item.focusY);
      ctx.restore();
    } else if (item.shape === 'original') {
      const a = Math.max(0.45, Math.min(2.2, itemAspect || 1));
      const hw = a >= 1 ? r : r * a;
      const hh = a >= 1 ? r / a : r;
      ctx.save();
      traceVectorShapePath(ctx, 'original', r, itemAspect);
      ctx.clip();
      drawCoverImage(ctx, item.canvas, -hw, -hh, hw * 2, hh * 2, item.focusX, item.focusY);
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
      // Clipped vector cutout
      ctx.save();
      traceVectorShapePath(ctx, item.shape, r, itemAspect);
      ctx.clip();
      drawCoverImage(ctx, item.canvas, -r * 1.06, -r * 1.06, r * 2.12, r * 2.12, item.focusX, item.focusY);
      ctx.restore();

      // Optional crisp white solid stroke outline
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

    // Subtle interactive selection indicator (preview only)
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
}

// ---------------------------------------------------------------------------
// Hit-Testing for Pointer Drag / Swap
// ---------------------------------------------------------------------------

export function hitTestGridCell(
  normX: number,
  normY: number,
  width: number,
  height: number,
  config: CollageConfig,
): number {
  const px = normX * width;
  const py = normY * height;
  const rects = computeGridCellRects(width, height, config);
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

  // Iterate top-to-bottom (last drawn is on top)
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
