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

export type GridLayoutSpec = {
  id: string;
  label: string;
  slotCount: number;
  cells: GridCellSpec[];
};

export function buildAutoGridCells(count: number, isLandscape = false): GridCellSpec[] {
  const n = Math.max(1, Math.floor(count));
  if (n === 1) return [{ x: 0, y: 0, w: 1, h: 1 }];
  const base = Math.ceil(Math.sqrt(n));
  const rows = isLandscape ? Math.ceil(n / base) : base;
  const basePerRow = Math.floor(n / rows);
  const extra = n % rows;

  const rowCounts: number[] = Array.from({ length: rows }, () => basePerRow);
  // Distribute remainder rows starting from the middle for a balanced look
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
  {
    id: 'auto-grid',
    label: '自動依張數',
    slotCount: 0,
    cells: makeUniformGrid(3, 3),
  },
  // 2 張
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
    id: 'asym-2-h',
    label: '左大右小',
    slotCount: 2,
    cells: [
      { x: 0, y: 0, w: 0.65, h: 1 },
      { x: 0.65, y: 0, w: 0.35, h: 1 },
    ],
  },
  {
    id: 'asym-2-v',
    label: '上大下小',
    slotCount: 2,
    cells: [
      { x: 0, y: 0, w: 1, h: 0.65 },
      { x: 0, y: 0.65, w: 1, h: 0.35 },
    ],
  },
  // 3 張
  {
    id: 'hero-2',
    label: '上大下二',
    slotCount: 3,
    cells: [
      { x: 0, y: 0, w: 1, h: 0.58 },
      { x: 0, y: 0.58, w: 0.5, h: 0.42 },
      { x: 0.5, y: 0.58, w: 0.5, h: 0.42 },
    ],
  },
  {
    id: 'left-hero-2',
    label: '左大右二',
    slotCount: 3,
    cells: [
      { x: 0, y: 0, w: 0.58, h: 1 },
      { x: 0.58, y: 0, w: 0.42, h: 0.5 },
      { x: 0.58, y: 0.5, w: 0.42, h: 0.5 },
    ],
  },
  {
    id: 'cols-3',
    label: '三欄並列',
    slotCount: 3,
    cells: makeUniformGrid(3, 1),
  },
  {
    id: 'filmstrip-3',
    label: '三格長條',
    slotCount: 3,
    cells: makeUniformGrid(1, 3),
  },
  // 4 張
  {
    id: 'grid-2x2',
    label: '2×2 四格',
    slotCount: 4,
    cells: makeUniformGrid(2, 2),
  },
  {
    id: 'hero-3',
    label: '上大下三',
    slotCount: 4,
    cells: [
      { x: 0, y: 0, w: 1, h: 0.62 },
      { x: 0, y: 0.62, w: 1 / 3, h: 0.38 },
      { x: 1 / 3, y: 0.62, w: 1 / 3, h: 0.38 },
      { x: 2 / 3, y: 0.62, w: 1 / 3, h: 0.38 },
    ],
  },
  {
    id: 'left-hero-3',
    label: '左大右三',
    slotCount: 4,
    cells: [
      { x: 0, y: 0, w: 0.62, h: 1 },
      { x: 0.62, y: 0, w: 0.38, h: 1 / 3 },
      { x: 0.62, y: 1 / 3, w: 0.38, h: 1 / 3 },
      { x: 0.62, y: 2 / 3, w: 0.38, h: 1 / 3 },
    ],
  },
  {
    id: 'mosaic-4',
    label: '雜誌錯落四格',
    slotCount: 4,
    cells: [
      { x: 0, y: 0, w: 0.62, h: 0.5 },
      { x: 0.62, y: 0, w: 0.38, h: 0.5 },
      { x: 0, y: 0.5, w: 0.38, h: 0.5 },
      { x: 0.38, y: 0.5, w: 0.62, h: 0.5 },
    ],
  },
  {
    id: 'strip-4-v',
    label: '四格長條',
    slotCount: 4,
    cells: makeUniformGrid(1, 4),
  },
  // 5 張
  {
    id: 'editorial-5',
    label: '上二下三',
    slotCount: 5,
    cells: [
      { x: 0, y: 0, w: 0.5, h: 0.54 },
      { x: 0.5, y: 0, w: 0.5, h: 0.54 },
      { x: 0, y: 0.54, w: 1 / 3, h: 0.46 },
      { x: 1 / 3, y: 0.54, w: 1 / 3, h: 0.46 },
      { x: 2 / 3, y: 0.54, w: 1 / 3, h: 0.46 },
    ],
  },
  {
    id: 'hero-5-top',
    label: '一大四小',
    slotCount: 5,
    cells: [
      { x: 0, y: 0, w: 1, h: 0.52 },
      { x: 0, y: 0.52, w: 0.5, h: 0.24 },
      { x: 0.5, y: 0.52, w: 0.5, h: 0.24 },
      { x: 0, y: 0.76, w: 0.5, h: 0.24 },
      { x: 0.5, y: 0.76, w: 0.5, h: 0.24 },
    ],
  },
  {
    id: 'left-hero-4',
    label: '左大右四',
    slotCount: 5,
    cells: [
      { x: 0, y: 0, w: 0.52, h: 1 },
      { x: 0.52, y: 0, w: 0.24, h: 0.5 },
      { x: 0.76, y: 0, w: 0.24, h: 0.5 },
      { x: 0.52, y: 0.5, w: 0.24, h: 0.5 },
      { x: 0.76, y: 0.5, w: 0.24, h: 0.5 },
    ],
  },
  // 6 張
  {
    id: 'contact-2x3',
    label: '2×3 六格',
    slotCount: 6,
    cells: makeUniformGrid(2, 3),
  },
  {
    id: 'contact-3x2',
    label: '3×2 橫向六格',
    slotCount: 6,
    cells: makeUniformGrid(3, 2),
  },
  {
    id: 'editorial-6',
    label: '雜誌主圖六格',
    slotCount: 6,
    cells: [
      { x: 0, y: 0, w: 2 / 3, h: 2 / 3 },
      { x: 2 / 3, y: 0, w: 1 / 3, h: 1 / 3 },
      { x: 2 / 3, y: 1 / 3, w: 1 / 3, h: 1 / 3 },
      { x: 0, y: 2 / 3, w: 1 / 3, h: 1 / 3 },
      { x: 1 / 3, y: 2 / 3, w: 1 / 3, h: 1 / 3 },
      { x: 2 / 3, y: 2 / 3, w: 1 / 3, h: 1 / 3 },
    ],
  },
  // 7 張
  {
    id: 'grid-7',
    label: '2-3-2 七格',
    slotCount: 7,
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
  // 8 張
  {
    id: 'grid-2x4',
    label: '2×4 八格',
    slotCount: 8,
    cells: makeUniformGrid(2, 4),
  },
  {
    id: 'grid-4x2',
    label: '4×2 橫向八格',
    slotCount: 8,
    cells: makeUniformGrid(4, 2),
  },
  // 9 張
  {
    id: 'grid-3x3',
    label: '3×3 九宮格',
    slotCount: 9,
    cells: makeUniformGrid(3, 3),
  },
  {
    id: 'hero-9',
    label: '一大八小九格',
    slotCount: 9,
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
  // 12 張
  {
    id: 'grid-3x4',
    label: '3×4 十二格',
    slotCount: 12,
    cells: makeUniformGrid(3, 4),
  },
  {
    id: 'grid-4x3',
    label: '4×3 橫向十二格',
    slotCount: 12,
    cells: makeUniformGrid(4, 3),
  },
];

export function pickDefaultGridLayout(count: number): string {
  if (count <= 2) return 'split-h';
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
  itemCount = 1,
): { x: number; y: number; w: number; h: number }[] {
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
// Main Collage Renderer (used for BOTH live preview & 2400px+ high-res export)
// ---------------------------------------------------------------------------

export type RenderCollageOptions = {
  selectedId?: string | null;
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

  // Background fill
  ctx.fillStyle = config.bgColor;
  ctx.fillRect(0, 0, width, height);

  if (items.length === 0) {
    return;
  }

  const shortEdge = Math.min(width, height);
  const scale = shortEdge / 1000;

  if (config.mode === 'grid') {
    const rects = computeGridCellRects(width, height, config, items.length);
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
