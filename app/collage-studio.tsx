'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import CameraDial from './CameraDial';
import { MobileHScroll } from './MobileDialDock';
import {
  COLLAGE_BASE_ASPECTS,
  COLLAGE_BG_SWATCHES,
  COLLAGE_SHAPES,
  COLLAGE_STICKERS,
  GRID_LAYOUTS,
  GRID_LAYOUT_CATEGORIES,
  MAX_VIDEO_TRIM_SEC,
  buildAutoGridCells,
  disposeCollageItem,
  drawVectorSticker,
  estimateExportSizeLabel,
  formatDuration,
  getCollageBaseAspect,
  getCollageDimensions,
  getGridLayoutSpec,
  getMissingSlotCount,
  getPipInsetInfo,
  hitTestGridCell,
  hitTestOverlay,
  hitTestShapedLayer,
  isGapEffective,
  randomizeShapedCollage,
  renderCollageCanvas,
  resolveGridLayoutId,
  swapCollageAspect,
  type CollageConfig,
  type CollageItem,
  type CollageOverlay,
  type CollagePipOverlay,
  type CollageShapeId,
  type CollageStickerId,
  type GridLayoutCategoryId,
  type GridLayoutSpec,
} from './collage-engine';
import { canvasToBlob, saveImageBlobsToDevice } from './webgl-renderer';
import { COLLAGE_FILE_ACCEPT, WATERMARK_FILE_ACCEPT } from './media-utils';
import SliderRow from './SliderRow';
import { clampPan } from './pan-utils';

type MobileCollageTab = 'layout' | 'layers' | 'style' | 'export';
type MobileStyleDialKey = 'padding' | 'gap' | 'radius';
type OverlaySubTab = 'pip' | 'sticker' | 'shaped-base' | 'video';

type TransformDragState =
  | {
      mode: 'move';
      targetKind: 'overlay' | 'shaped';
      targetId: string;
      startX: number;
      startY: number;
      origX: number;
      origY: number;
    }
  | {
      mode: 'scale-rotate';
      targetKind: 'overlay' | 'shaped';
      targetId: string;
      cx: number;
      cy: number;
      dist0: number;
      angle0: number;
      size0: number;
      rotation0: number;
      minSize: number;
      maxSize: number;
      baseSize: number;
    };

type CollageStudioProps = {
  items: CollageItem[];
  config: CollageConfig;
  overlays: CollageOverlay[];
  onItemsChange: React.Dispatch<React.SetStateAction<CollageItem[]>>;
  onConfigChange: React.Dispatch<React.SetStateAction<CollageConfig>>;
  onOverlaysChange: React.Dispatch<React.SetStateAction<CollageOverlay[]>>;
  onAddFiles: (files: FileList | File[]) => Promise<void>;
  onSyncFromDarkroom: () => Promise<void>;
  /** Load 2+ built-in sample photos into the collage (for trying multi-photo layouts). */
  onAddSamplePhotos?: () => Promise<void>;
  showToast: (msg: string, ms?: number) => void;
};

type DragState =
  | { kind: 'overlay-move'; overlayId: string; startX: number; startY: number; origX: number; origY: number; moved: boolean }
  | { kind: 'grid-focus'; itemIndex: number; cellIndex: number; startX: number; startY: number; origFx: number; origFy: number; moved: boolean }
  | { kind: 'shaped-move'; itemId: string; startX: number; startY: number; origX: number; origY: number; moved: boolean }
  | { kind: 'pip-bg-focus'; startX: number; startY: number; origFx: number; origFy: number; moved: boolean }
  | { kind: 'empty-add'; startX: number; startY: number; moved: boolean };

function LayoutMiniSvg({ layout, itemCount = 4 }: { layout: GridLayoutSpec; itemCount?: number }) {
  const cells =
    layout.id === 'auto-grid'
      ? buildAutoGridCells(Math.max(1, itemCount))
      : layout.cells;
  return (
    <svg viewBox="0 0 36 36" className="collage-layout-svg" aria-hidden="true">
      {cells.map((c, idx) => (
        <rect
          key={idx}
          x={c.x * 32 + 2 + (c.x > 0 ? 1 : 0)}
          y={c.y * 32 + 2 + (c.y > 0 ? 1 : 0)}
          width={Math.max(2, c.w * 32 - (c.x > 0 ? 1 : 0) - (c.x + c.w < 0.99 ? 1 : 0))}
          height={Math.max(2, c.h * 32 - (c.y > 0 ? 1 : 0) - (c.y + c.h < 0.99 ? 1 : 0))}
          rx="1.8"
          fill="currentColor"
          opacity="0.82"
        />
      ))}
    </svg>
  );
}

export function CollageStudio({
  items,
  config,
  overlays,
  onItemsChange,
  onConfigChange,
  onOverlaysChange,
  onAddFiles,
  onSyncFromDarkroom,
  onAddSamplePhotos,
  showToast,
}: CollageStudioProps) {
  const collageStageRef = useRef<HTMLDivElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const addInputRef = useRef<HTMLInputElement | null>(null);
  const pipFileInputRef = useRef<HTMLInputElement | null>(null);
  const overlaySeqRef = useRef(1);
  const transformBoxRef = useRef<HTMLDivElement | null>(null);
  const transformDragRef = useRef<TransformDragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const stagePanRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const collagePinchRef = useRef<{
    dist0: number;
    midX0: number;
    midY0: number;
    zoom0: number;
    panX0: number;
    panY0: number;
  } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);
  const [overlaySubTab, setOverlaySubTab] = useState<OverlaySubTab>('pip');
  const [swapSourceIndex, setSwapSourceIndex] = useState<number | null>(null);
  const [dragReorderIdx, setDragReorderIdx] = useState<number | null>(null);
  // Snapshot of the last deleted item, for undo. The item is NOT disposed
  // on delete (only superseded snapshots are disposed) so restoring it
  // brings the photo — and its per-cell zoom/focus — back intact.
  const [lastRemoved, setLastRemoved] = useState<{
    items: CollageItem[];
    gridLayoutId: string;
    name: string;
  } | null>(null);
  const [exportFormat, setExportFormat] = useState<'image/jpeg' | 'image/png'>('image/jpeg');
  const [exporting, setExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [collageZoom, setCollageZoom] = useState(1);
  const [collagePan, setCollagePan] = useState({ x: 0, y: 0 });
  const [collagePanning, setCollagePanning] = useState(false);
  const [collagePinching, setCollagePinching] = useState(false);
  const [isCanvasDragging, setIsCanvasDragging] = useState(false);
  const [transformHud, setTransformHud] = useState<{ scalePct: number; rotation: number } | null>(null);
  const [mobileTab, setMobileTab] = useState<MobileCollageTab>('layout');
  const [mobileStyleDial, setMobileStyleDial] = useState<MobileStyleDialKey>('padding');

  // The category pill follows the layout actually in use, not the photo
  // count. The old derivation followed the count (with a `forCount`
  // recorded at click time), so after delete + bring-back the pill said
  // "2 張" while the layout had been reset to `single-full` and no
  // layout button was active. Layout-based derivation keeps preview,
  // pill and button in sync; a layout with more slots than photos is
  // shown honestly via the missing-slot warning + empty placeholders.
  const activeCountCat: GridLayoutCategoryId = getGridLayoutSpec(config.gridLayoutId).category;

  const filteredGridLayouts = useMemo(
    () => GRID_LAYOUTS.filter((l) => l.category === activeCountCat),
    [activeCountCat],
  );

  // Slots of the chosen layout that have no photo yet (0 when the layout
  // matches the photo count). Shown as a warning + empty placeholder
  // cells instead of silently duplicating one photo into every slot.
  const missingSlotCount = config.mode === 'grid' ? getMissingSlotCount(config.gridLayoutId, items.length) : 0;
  const gapEffective = config.mode === 'grid' ? isGapEffective(config.gridLayoutId, items.length) : true;
  const pipInset = getPipInsetInfo(items.length);

  const selectedOverlay = useMemo(
    () => overlays.find((o) => o.id === selectedOverlayId) ?? null,
    [overlays, selectedOverlayId],
  );

  const collageZoomRef = useRef(collageZoom);
  const collagePanRef = useRef(collagePan);

  useEffect(() => {
    collageZoomRef.current = collageZoom;
  }, [collageZoom]);

  useEffect(() => {
    collagePanRef.current = collagePan;
  }, [collagePan]);

  const adjustCollageZoom = (delta: number) => {
    setCollageZoom((prev) => {
      const next = Math.round(Math.max(0.75, Math.min(3, prev + delta)) * 100) / 100;
      if (next <= 1) {
        setCollagePan({ x: 0, y: 0 });
      }
      return next;
    });
  };

  const resetCollageView = () => {
    setCollageZoom(1);
    setCollagePan({ x: 0, y: 0 });
  };

  // Native non-passive wheel & two-finger touch pinch-to-zoom on Collage Stage
  useEffect(() => {
    const el = collageStageRef.current;
    if (!el) return;

    const onWheel = (e: globalThis.WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      setCollageZoom((prev) => {
        const next = Math.round(Math.max(0.75, Math.min(3, prev * factor)) * 100) / 100;
        if (next <= 1) setCollagePan({ x: 0, y: 0 });
        return next;
      });
    };

    const onTouchStart = (e: globalThis.TouchEvent) => {
      if (e.touches.length !== 2) return;
      e.preventDefault();
      // Abort any active single-finger photo/strip drag or stage pan cleanly
      dragRef.current = null;
      stagePanRef.current = null;
      setCollagePanning(false);

      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist0 = Math.max(10, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY));
      const midX0 = (t0.clientX + t1.clientX) * 0.5;
      const midY0 = (t0.clientY + t1.clientY) * 0.5;
      collagePinchRef.current = {
        dist0,
        midX0,
        midY0,
        zoom0: collageZoomRef.current,
        panX0: collagePanRef.current.x,
        panY0: collagePanRef.current.y,
      };
      setCollagePinching(true);
    };

    const onTouchMove = (e: globalThis.TouchEvent) => {
      const p = collagePinchRef.current;
      if (!p || e.touches.length !== 2) return;
      e.preventDefault();
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.max(10, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY));
      const mx = (t0.clientX + t1.clientX) * 0.5;
      const my = (t0.clientY + t1.clientY) * 0.5;
      const nextZoom = Math.round(Math.max(0.75, Math.min(3, p.zoom0 * (dist / p.dist0))) * 100) / 100;
      collageZoomRef.current = nextZoom;
      setCollageZoom(nextZoom);

      if (nextZoom <= 1) {
        collagePanRef.current = { x: 0, y: 0 };
        setCollagePan({ x: 0, y: 0 });
      } else {
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.5;
        const ratio = nextZoom / Math.max(0.01, p.zoom0);
        const canvasRect = previewCanvasRef.current?.getBoundingClientRect();
        const nextPan = clampPan(
          {
            x: mx - cx - (p.midX0 - cx - p.panX0) * ratio,
            y: my - cy - (p.midY0 - cy - p.panY0) * ratio,
          },
          nextZoom,
          rect.width,
          rect.height,
          (canvasRect?.width ?? rect.width) / Math.max(0.01, nextZoom),
          (canvasRect?.height ?? rect.height) / Math.max(0.01, nextZoom),
        );
        collagePanRef.current = nextPan;
        setCollagePan(nextPan);
      }
    };

    const onTouchEnd = (e: globalThis.TouchEvent) => {
      if (e.touches.length < 2 && collagePinchRef.current) {
        collagePinchRef.current = null;
        setCollagePinching(false);
      }
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd);
    el.addEventListener('touchcancel', onTouchEnd);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, []);

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (collagePinchRef.current || items.length === 0) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if ((e.target as HTMLElement).closest('.collage-zoom-bar, .collage-empty, .collage-transform-box')) return;
    // Tapping empty stage space hides on-canvas transform box
    if (!(e.target as HTMLElement).closest('.collage-canvas')) {
      setSelectedOverlayId(null);
      if (config.mode === 'shaped') setSelectedId(null);
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    stagePanRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: collagePanRef.current.x,
      origY: collagePanRef.current.y,
    };
    setCollagePanning(true);
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (collagePinchRef.current) return;
    const p = stagePanRef.current;
    if (!p || p.pointerId !== e.pointerId) return;
    // Same clamp as the darkroom stage: a zoomed collage canvas must not
    // be draggable completely out of view.
    const stage = collageStageRef.current;
    const canvas = previewCanvasRef.current;
    const nextZoom = collageZoomRef.current;
    if (!stage || !canvas || !(nextZoom > 1)) {
      setCollagePan({ x: 0, y: 0 });
      return;
    }
    const stageRect = stage.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    setCollagePan(
      clampPan(
        { x: p.origX + (e.clientX - p.startX), y: p.origY + (e.clientY - p.startY) },
        nextZoom,
        stageRect.width,
        stageRect.height,
        canvasRect.width / Math.max(0.01, nextZoom),
        canvasRect.height / Math.max(0.01, nextZoom),
      ),
    );
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = stagePanRef.current;
    if (!p || p.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    stagePanRef.current = null;
    setCollagePanning(false);
  };

  // Resolve active shaped layer (defaults to top-most overlay item for inspector controls)
  const overlayItems =
    config.mode === 'shaped' && config.shapedStyle === 'pip'
      ? items.length > 1
        ? items.slice(1)
        : items
      : items;

  const activeLayer =
    overlayItems.find((it) => it.id === selectedId) ??
    (overlayItems.length > 0 ? overlayItems[overlayItems.length - 1] : null);

  // Render live preview canvas (use lightweight 840px while actively dragging for 60fps on mobile, crisp 1440px at rest)
  // Selection frame + corner handles are rendered via crisp DOM overlay inside .canvas-wrapper (never exported!)
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const isMobileViewport = typeof window !== 'undefined' && window.innerWidth <= 960;
    const targetEdge = isCanvasDragging ? (isMobileViewport ? 560 : 840) : isMobileViewport ? 960 : 1440;
    renderCollageCanvas(canvas, items, config, targetEdge, {
      selectedId: null,
      selectedOverlayId: null,
      swapSourceIndex: config.mode === 'grid' ? swapSourceIndex : null,
      showGuides: true,
      overlays,
      fastPreview: isCanvasDragging,
      videoMaxEdge: isMobileViewport ? 720 : 1080,
    });
  }, [items, config, overlays, swapSourceIndex, isCanvasDragging]);

  // Pointer interaction on Collage Canvas
  const getNormPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      nx: (e.clientX - rect.left) / Math.max(1, rect.width),
      ny: (e.clientY - rect.top) / Math.max(1, rect.height),
      rectW: rect.width,
      rectH: rect.height,
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (collagePinchRef.current) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const { nx, ny } = getNormPos(e);

    // 1. Always hit-test top-level Overlays (PiP frames & Stickers) first
    const hitOvId = hitTestOverlay(nx, ny, canvas.width, canvas.height, overlays);
    if (hitOvId) {
      const targetOv = overlays.find((o) => o.id === hitOvId);
      if (targetOv) {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        setSelectedOverlayId(hitOvId);
        setOverlaySubTab(targetOv.kind);
        setSwapSourceIndex(null);
        dragRef.current = {
          kind: 'overlay-move',
          overlayId: hitOvId,
          startX: e.clientX,
          startY: e.clientY,
          origX: targetOv.x,
          origY: targetOv.y,
          moved: false,
        };
        return;
      }
    }

    // Deselect active overlay when interacting with underlying collage
    if (selectedOverlayId) setSelectedOverlayId(null);

    if (items.length === 0) {
      // Clicking any placeholder cell (grid) or centered placeholder (shaped) opens the file picker
      if (config.mode === 'grid') {
        const cellIdx = hitTestGridCell(nx, ny, canvas.width, canvas.height, config, 0);
        if (cellIdx < 0) return;
      }
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = {
        kind: 'empty-add',
        startX: e.clientX,
        startY: e.clientY,
        moved: false,
      };
      return;
    }

    if (config.mode === 'grid') {
      const cellIdx = hitTestGridCell(nx, ny, canvas.width, canvas.height, config, items.length);
      if (cellIdx < 0) return; // Miss (padding/gap) -> bubble to stage to pan entire collage
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      // An empty slot has no photo to pan: a click opens the file picker
      // (same as the empty state) instead of mapping the drag onto the
      // one existing photo — that modulo mapping is what made dragging
      // one cell move the photo in the other cell too.
      if (cellIdx >= items.length) {
        dragRef.current = {
          kind: 'empty-add',
          startX: e.clientX,
          startY: e.clientY,
          moved: false,
        };
        return;
      }
      const itemIdx = cellIdx;
      const item = items[itemIdx];
      dragRef.current = {
        kind: 'grid-focus',
        itemIndex: itemIdx,
        cellIndex: cellIdx,
        startX: e.clientX,
        startY: e.clientY,
        origFx: item.focusX,
        origFy: item.focusY,
        moved: false,
      };
      return;
    }

    // Shaped mode
    const hitId = hitTestShapedLayer(nx, ny, canvas.width, canvas.height, items, config);
    if (hitId) {
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      setSelectedId(hitId);
      const target = items.find((it) => it.id === hitId);
      if (!target) return;
      dragRef.current = {
        kind: 'shaped-move',
        itemId: hitId,
        startX: e.clientX,
        startY: e.clientY,
        origX: target.x,
        origY: target.y,
        moved: false,
      };
    } else {
      setSelectedId(null);
      if (config.shapedStyle === 'pip' && items[0] && collageZoomRef.current <= 1) {
        const shortEdge = Math.min(canvas.width, canvas.height);
        const pad = Math.min(config.padding, 36) * (shortEdge / 1000);
        const px = nx * canvas.width;
        const py = ny * canvas.height;
        if (px >= pad && px <= canvas.width - pad && py >= pad && py <= canvas.height - pad) {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          dragRef.current = {
            kind: 'pip-bg-focus',
            startX: e.clientX,
            startY: e.clientY,
            origFx: items[0].focusX,
            origFy: items[0].focusY,
            moved: false,
          };
        }
      }
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (collagePinchRef.current) return;
    const st = dragRef.current;
    if (!st) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    if (!st.moved && Math.hypot(dx, dy) > 4) {
      st.moved = true;
      setIsCanvasDragging(true);
    }
    if (!st.moved) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = 1 / Math.max(120, rect.width);
    const scaleY = 1 / Math.max(120, rect.height);

    if (st.kind === 'overlay-move') {
      const nextX = Math.max(0.05, Math.min(0.95, st.origX + dx * scaleX));
      const nextY = Math.max(0.05, Math.min(0.95, st.origY + dy * scaleY));
      onOverlaysChange((prev) =>
        prev.map((ov) => (ov.id === st.overlayId ? { ...ov, x: nextX, y: nextY } : ov)),
      );
    } else if (st.kind === 'grid-focus') {
      const nextFx = Math.max(-1, Math.min(1, st.origFx + dx * scaleX * 3.2));
      const nextFy = Math.max(-1, Math.min(1, st.origFy + dy * scaleY * 3.2));
      onItemsChange((prev) =>
        prev.map((it, idx) => (idx === st.itemIndex ? { ...it, focusX: nextFx, focusY: nextFy } : it)),
      );
    } else if (st.kind === 'pip-bg-focus') {
      const nextFx = Math.max(-1, Math.min(1, st.origFx + dx * scaleX * 2.5));
      const nextFy = Math.max(-1, Math.min(1, st.origFy + dy * scaleY * 2.5));
      onItemsChange((prev) =>
        prev.map((it, idx) => (idx === 0 ? { ...it, focusX: nextFx, focusY: nextFy } : it)),
      );
    } else if (st.kind === 'shaped-move') {
      const nextX = Math.max(0.06, Math.min(0.94, st.origX + dx * scaleX));
      const nextY = Math.max(0.06, Math.min(0.94, st.origY + dy * scaleY));
      onItemsChange((prev) =>
        prev.map((it) => (it.id === st.itemId ? { ...it, x: nextX, y: nextY } : it)),
      );
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = dragRef.current;
    dragRef.current = null;
    setIsCanvasDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (!st) return;

    if (st.kind === 'empty-add' && !st.moved) {
      addInputRef.current?.click();
      return;
    }

    // In Grid mode, a quick click without dragging selects/swaps two cells
    if (st.kind === 'grid-focus' && !st.moved) {
      if (swapSourceIndex === null) {
        setSwapSourceIndex(st.cellIndex);
        showToast(
          items.length > 1
            ? `已選取第 ${st.cellIndex + 1} 格，可縮放框內畫面或點另一格互換`
            : `已選取第 ${st.cellIndex + 1} 格，可縮放或拖曳微調框內畫面`,
          2200,
        );
      } else if (swapSourceIndex === st.cellIndex) {
        setSwapSourceIndex(null);
      } else {
        // Swap only works between two cells that both have a photo;
        // tapping an empty slot opens the picker instead of swapping.
        const idxA = swapSourceIndex;
        const idxB = st.cellIndex;
        if (idxB >= items.length) {
          setSwapSourceIndex(null);
          addInputRef.current?.click();
          return;
        }
        if (idxA !== idxB) {
          onItemsChange((prev) => {
            const next = [...prev];
            const tmp = next[idxA];
            next[idxA] = next[idxB];
            next[idxB] = tmp;
            return next;
          });
          showToast('已互換兩格照片位置', 1600);
        }
        setSwapSourceIndex(null);
      }
    }
  };

  const updateActiveLayer = (patch: Partial<CollageItem>) => {
    if (!activeLayer) return;
    onItemsChange((prev) => prev.map((it) => (it.id === activeLayer.id ? { ...it, ...patch } : it)));
  };

  const handleAddPipOverlay = (sourceItemId?: string, customCanvas?: HTMLCanvasElement) => {
    if (!customCanvas && items.length === 0) {
      showToast('請先加入照片素材或從相簿選取照片', 1800);
      return;
    }
    const shapeCycle: CollageShapeId[] = ['circle', 'heart', 'cloud', 'polaroid', 'arch', 'scallop'];
    const pipCount = overlays.filter((o) => o.kind === 'pip').length;
    const id = `pip-${overlaySeqRef.current++}`;
    const pickedItemId =
      sourceItemId ??
      (swapSourceIndex !== null ? items[swapSourceIndex]?.id : undefined) ??
      (selectedId && items.some((it) => it.id === selectedId) ? selectedId : undefined) ??
      items[pipCount % items.length]?.id;
    const nextOv: CollagePipOverlay = {
      id,
      kind: 'pip',
      sourceItemId: customCanvas ? undefined : pickedItemId,
      customCanvas,
      shape: shapeCycle[pipCount % shapeCycle.length],
      x: 0.5 + ((pipCount % 3) - 1) * 0.14,
      y: 0.5 + (pipCount % 2 === 0 ? 0.12 : -0.12),
      size: 0.34,
      rotation: pipCount % 2 === 0 ? -6 : 6,
      strokeEnabled: true,
      strokeWidth: 9,
    };
    onOverlaysChange((prev) => [...prev, nextOv]);
    setSelectedOverlayId(id);
    setOverlaySubTab('pip');
    setSwapSourceIndex(null);
    showToast('已加入造型照片框，可直接在畫布拖曳位置', 1800);
  };

  const handlePickPipPhotoFile = async (file: File) => {
    try {
      const url = URL.createObjectURL(file);
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('decode failed'));
        img.src = url;
      });
      URL.revokeObjectURL(url);
      const maxEdge = 1600;
      const scale = Math.min(1, maxEdge / Math.max(1, img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * scale));
      c.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = c.getContext('2d');
      ctx?.drawImage(img, 0, 0, c.width, c.height);
      handleAddPipOverlay(undefined, c);
    } catch {
      showToast('無法讀取照片，請換一張試試', 2200);
    }
  };

  const handleAddStickerOverlay = (stickerId: CollageStickerId) => {
    const stickerCount = overlays.filter((o) => o.kind === 'sticker').length;
    const id = `stk-${overlaySeqRef.current++}`;
    const offset = (stickerCount % 4) * 0.08 - 0.12;
    onOverlaysChange((prev) => [
      ...prev,
      {
        id,
        kind: 'sticker',
        stickerId,
        x: Math.max(0.18, Math.min(0.82, 0.5 + offset)),
        y: Math.max(0.18, Math.min(0.82, 0.32 + (stickerCount % 3) * 0.16)),
        size: 0.22,
        rotation: stickerCount % 2 === 0 ? -8 : 8,
      },
    ]);
    setSelectedOverlayId(id);
    setOverlaySubTab('sticker');
  };

  const updateSelectedOverlay = (
    patch: Partial<CollagePipOverlay> | { size?: number; rotation?: number; x?: number; y?: number },
  ) => {
    if (!selectedOverlayId) return;
    onOverlaysChange((prev) =>
      prev.map((ov) => (ov.id === selectedOverlayId ? ({ ...ov, ...patch } as CollageOverlay) : ov)),
    );
  };

  const handleDeleteOverlay = (id: string) => {
    onOverlaysChange((prev) => prev.filter((ov) => ov.id !== id));
    if (selectedOverlayId === id) setSelectedOverlayId(null);
  };

  const bringOverlayToFront = (id: string) => {
    onOverlaysChange((prev) => {
      const idx = prev.findIndex((ov) => ov.id === id);
      if (idx < 0 || idx === prev.length - 1) return prev;
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.push(item);
      return next;
    });
    showToast('已移至最上層', 1200);
  };

  const activeTransformBox = useMemo(() => {
    const dims = getCollageDimensions(config.aspect, 1000);
    const shortEdge = Math.min(dims.width, dims.height);

    const computeBox = (
      x: number,
      y: number,
      size: number,
      rotation: number,
      shape?: CollageShapeId,
      srcAspect?: number,
    ) => {
      let boxW = size * shortEdge;
      let boxH = size * shortEdge;
      if (shape === 'polaroid') {
        boxW = size * shortEdge * 0.9;
        boxH = size * shortEdge * 1.08;
      } else if (shape === 'original' && srcAspect) {
        const a = Math.max(0.45, Math.min(2.2, srcAspect));
        boxW = a >= 1 ? size * shortEdge : size * shortEdge * a;
        boxH = a >= 1 ? (size * shortEdge) / a : size * shortEdge;
      }
      return {
        leftPct: x * 100,
        topPct: y * 100,
        widthPct: Math.max(6, (boxW / dims.width) * 100),
        heightPct: Math.max(6, (boxH / dims.height) * 100),
      };
    };

    if (selectedOverlay) {
      let srcAspect: number | undefined;
      if (selectedOverlay.kind === 'pip') {
        const srcItem = selectedOverlay.sourceItemId
          ? items.find((it) => it.id === selectedOverlay.sourceItemId) ?? items[0]
          : items[0];
        const srcCanvas = selectedOverlay.customCanvas ?? srcItem?.canvas;
        if (srcCanvas) {
          srcAspect = srcCanvas.width / Math.max(1, srcCanvas.height);
        }
      }
      const box = computeBox(
        selectedOverlay.x,
        selectedOverlay.y,
        selectedOverlay.size,
        selectedOverlay.rotation,
        selectedOverlay.kind === 'pip' ? selectedOverlay.shape : undefined,
        srcAspect,
      );
      return {
        targetKind: 'overlay' as const,
        id: selectedOverlay.id,
        x: selectedOverlay.x,
        y: selectedOverlay.y,
        size: selectedOverlay.size,
        rotation: selectedOverlay.rotation,
        minSize: selectedOverlay.kind === 'sticker' ? 0.08 : 0.14,
        maxSize: selectedOverlay.kind === 'sticker' ? 0.48 : 0.78,
        baseSize: selectedOverlay.kind === 'sticker' ? 0.22 : 0.34,
        canBringFront: overlays.length > 1 && overlays[overlays.length - 1]?.id !== selectedOverlay.id,
        ...box,
      };
    }

    if (config.mode === 'shaped' && selectedId) {
      const targetItem = overlayItems.find((it) => it.id === selectedId);
      if (targetItem) {
        const srcAspect = targetItem.canvas.width / Math.max(1, targetItem.canvas.height);
        const box = computeBox(
          targetItem.x,
          targetItem.y,
          targetItem.size,
          targetItem.rotation,
          targetItem.shape,
          srcAspect,
        );
        return {
          targetKind: 'shaped' as const,
          id: targetItem.id,
          x: targetItem.x,
          y: targetItem.y,
          size: targetItem.size,
          rotation: targetItem.rotation,
          minSize: 0.16,
          maxSize: 0.85,
          baseSize: 0.38,
          canBringFront: overlayItems.length > 1 && overlayItems[overlayItems.length - 1]?.id !== targetItem.id,
          ...box,
        };
      }
    }

    return null;
  }, [config.aspect, config.mode, selectedOverlay, overlays, selectedId, overlayItems, items]);

  const handleTransformBodyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activeTransformBox || collagePinchRef.current) return;
    if ((e.target as HTMLElement).closest('.collage-tf-btn')) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    transformDragRef.current = {
      mode: 'move',
      targetKind: activeTransformBox.targetKind,
      targetId: activeTransformBox.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: activeTransformBox.x,
      origY: activeTransformBox.y,
    };
    setIsCanvasDragging(true);
  };

  const handleTransformHandleDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!activeTransformBox || collagePinchRef.current) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const boxEl = transformBoxRef.current;
    if (!boxEl) return;
    const rect = boxEl.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const dist0 = Math.max(14, Math.hypot(e.clientX - cx, e.clientY - cy));
    const angle0 = Math.atan2(e.clientY - cy, e.clientX - cx);
    transformDragRef.current = {
      mode: 'scale-rotate',
      targetKind: activeTransformBox.targetKind,
      targetId: activeTransformBox.id,
      cx,
      cy,
      dist0,
      angle0,
      size0: activeTransformBox.size,
      rotation0: activeTransformBox.rotation,
      minSize: activeTransformBox.minSize,
      maxSize: activeTransformBox.maxSize,
      baseSize: activeTransformBox.baseSize,
    };
    setIsCanvasDragging(true);
    setTransformHud({
      scalePct: Math.round((activeTransformBox.size / activeTransformBox.baseSize) * 100),
      rotation: activeTransformBox.rotation,
    });
  };

  const handleTransformPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const st = transformDragRef.current;
    if (!st || collagePinchRef.current) return;
    e.stopPropagation();

    if (st.mode === 'move') {
      const canvasEl = previewCanvasRef.current;
      if (!canvasEl) return;
      const rect = canvasEl.getBoundingClientRect();
      const nextX = Math.max(0.05, Math.min(0.95, st.origX + (e.clientX - st.startX) / Math.max(120, rect.width)));
      const nextY = Math.max(0.05, Math.min(0.95, st.origY + (e.clientY - st.startY) / Math.max(120, rect.height)));
      if (st.targetKind === 'overlay') {
        onOverlaysChange((prev) =>
          prev.map((ov) => (ov.id === st.targetId ? { ...ov, x: nextX, y: nextY } : ov)),
        );
      } else {
        onItemsChange((prev) =>
          prev.map((it) => (it.id === st.targetId ? { ...it, x: nextX, y: nextY } : it)),
        );
      }
      return;
    }

    // Simultaneous scale + rotate around object center
    const dist = Math.hypot(e.clientX - st.cx, e.clientY - st.cy);
    const nextSize = Math.max(st.minSize, Math.min(st.maxSize, st.size0 * (dist / st.dist0)));

    let deltaDeg = ((Math.atan2(e.clientY - st.cy, e.clientX - st.cx) - st.angle0) * 180) / Math.PI;
    while (deltaDeg > 180) deltaDeg -= 360;
    while (deltaDeg < -180) deltaDeg += 360;
    let nextRot = Math.round(st.rotation0 + deltaDeg);
    while (nextRot > 180) nextRot -= 360;
    while (nextRot <= -180) nextRot += 360;
    // Magnetic snap to 0° within [-3°, +3°]
    if (Math.abs(nextRot) <= 3) nextRot = 0;

    setTransformHud({
      scalePct: Math.round((nextSize / st.baseSize) * 100),
      rotation: nextRot,
    });

    if (st.targetKind === 'overlay') {
      onOverlaysChange((prev) =>
        prev.map((ov) => (ov.id === st.targetId ? { ...ov, size: nextSize, rotation: nextRot } : ov)),
      );
    } else {
      onItemsChange((prev) =>
        prev.map((it) => (it.id === st.targetId ? { ...it, size: nextSize, rotation: nextRot } : it)),
      );
    }
  };

  const handleTransformPointerUp = (e: React.PointerEvent<HTMLElement>) => {
    if (!transformDragRef.current) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    transformDragRef.current = null;
    setIsCanvasDragging(false);
    setTransformHud(null);
  };

  const reorderItems = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= items.length || toIdx >= items.length) return;
    onItemsChange((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const moveItemOrder = (index: number, delta: -1 | 1) => {
    reorderItems(index, index + delta);
  };

  const moveActiveLayerZ = (delta: -1 | 1) => {
    if (!activeLayer) return;
    const idx = items.findIndex((it) => it.id === activeLayer.id);
    if (idx < 0) return;
    const minIdx = config.mode === 'shaped' && config.shapedStyle === 'pip' && items.length > 1 ? 1 : 0;
    const target = idx + delta;
    if (target < minIdx || target >= items.length) return;
    moveItemOrder(idx, delta);
  };

  const [isVideoPlaying, setIsVideoPlaying] = useState(true);
  const [videoExportProgress, setVideoExportProgress] = useState<{
    percent: number;
    remainingSec: number;
  } | null>(null);
  const cancelVideoExportRef = useRef(false);
  const activeRecorderRef = useRef<MediaRecorder | null>(null);

  const hasVideo = useMemo(() => items.some((it) => it.mediaType === 'video'), [items]);

  const selectedVideoItem = useMemo(
    () =>
      items.find((it) => it.id === selectedId && it.mediaType === 'video') ??
      items.find((it) => it.mediaType === 'video') ??
      null,
    [items, selectedId],
  );

  const exportVideoDurationSec = useMemo(() => {
    const videos = items.filter((it) => it.mediaType === 'video');
    if (videos.length === 0) return 0;
    const maxLen = videos.reduce((acc, it) => {
      const start = it.trimStart ?? 0;
      const end = it.trimEnd ?? Math.min(30, it.duration ?? 5);
      return Math.max(acc, Math.max(0.5, end - start));
    }, 0.5);
    return Math.min(MAX_VIDEO_TRIM_SEC, Math.round(maxLen * 10) / 10);
  }, [items]);

  // Pause all videos & stop RAF whenever the browser tab is hidden/minimized to prevent background heat & battery drain
  const [isPageVisible, setIsPageVisible] = useState(true);
  useEffect(() => {
    const handleVisibility = () => {
      setIsPageVisible(document.visibilityState === 'visible');
    };
    const handlePageHide = () => setIsPageVisible(false);
    const handlePageShow = () => setIsPageVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('pageshow', handlePageShow);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, []);

  const liveRenderRef = useRef({
    items,
    config,
    overlays,
    swapSourceIndex,
    isCanvasDragging,
  });
  useEffect(() => {
    liveRenderRef.current = {
      items,
      config,
      overlays,
      swapSourceIndex,
      isCanvasDragging,
    };
  }, [items, config, overlays, swapSourceIndex, isCanvasDragging]);

  const videoTracksSignature = useMemo(
    () =>
      items
        .filter((it) => it.mediaType === 'video')
        .map((it) => `${it.id}:${it.trimStart ?? 0}:${it.trimEnd ?? 0}:${it.muted ? 1 : 0}`)
        .join('|'),
    [items],
  );

  // Live dynamic video preview loop (decoupled from overlays/drag so dragging PiP frames never restarts video decoders)
  useEffect(() => {
    const videos = liveRenderRef.current.items.filter((it) => it.mediaType === 'video' && it.videoEl);
    if (!hasVideo || exporting || videos.length === 0) return;

    if (!isVideoPlaying || !isPageVisible) {
      for (const it of videos) {
        it.videoEl?.pause();
      }
      return;
    }

    for (const it of videos) {
      const v = it.videoEl!;
      const start = it.trimStart ?? 0;
      const end = it.trimEnd ?? Math.min(30, it.duration ?? 5);
      if (v.currentTime < start || v.currentTime >= end) {
        v.currentTime = start;
      }
      v.muted = Boolean(it.muted);
      void v.play().catch(() => {
        // Autoplay with sound may be blocked before user gesture; fall back to muted playback
        v.muted = true;
        void v.play().catch(() => {});
      });
    }

    let rafId = 0;
    let lastDraw = 0;
    const loop = (now: number) => {
      if (document.hidden) {
        for (const it of videos) {
          it.videoEl?.pause();
        }
        return;
      }
      const isMobileViewport = window.innerWidth <= 960;
      const frameIntervalMs = isMobileViewport ? 41 : 33; // 24fps on mobile saves >30% GPU/thermal, 30fps on desktop
      if (now - lastDraw >= frameIntervalMs) {
        lastDraw = now;
        const cur = liveRenderRef.current;
        for (const it of videos) {
          const v = it.videoEl!;
          const start = it.trimStart ?? 0;
          const end = it.trimEnd ?? Math.min(30, it.duration ?? 5);
          if (v.currentTime < start - 0.08 || v.currentTime >= end) {
            v.currentTime = start;
          }
          if (v.paused && isVideoPlaying && !document.hidden) {
            void v.play().catch(() => {});
          }
        }
        const canvas = previewCanvasRef.current;
        if (canvas) {
          const previewEdge = isMobileViewport
            ? cur.isCanvasDragging
              ? 540
              : 720
            : cur.isCanvasDragging
              ? 720
              : 1080;
          renderCollageCanvas(canvas, cur.items, cur.config, previewEdge, {
            selectedId: null,
            selectedOverlayId: null,
            swapSourceIndex: cur.config.mode === 'grid' ? cur.swapSourceIndex : null,
            showGuides: true,
            overlays: cur.overlays,
            fastPreview: true,
            videoMaxEdge: isMobileViewport ? 720 : 1080,
          });
        }
      }
      rafId = window.requestAnimationFrame(loop);
    };
    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(rafId);
      for (const it of videos) {
        it.videoEl?.pause();
      }
    };
  }, [hasVideo, isVideoPlaying, exporting, isPageVisible, videoTracksSignature]);

  const updateVideoTrim = (id: string, rawStart: number, rawEnd: number) => {
    onItemsChange((prev) =>
      prev.map((it) => {
        if (it.id !== id || it.mediaType !== 'video') return it;
        const dur = Math.max(0.5, it.duration ?? 5);
        let start = Math.max(0, Math.min(dur - 0.5, Math.round(rawStart * 10) / 10));
        let end = Math.max(start + 0.5, Math.min(dur, Math.round(rawEnd * 10) / 10));
        if (end - start > MAX_VIDEO_TRIM_SEC) {
          // Clamp span to 60s max
          if (rawStart !== (it.trimStart ?? 0)) {
            end = Math.min(dur, Math.round((start + MAX_VIDEO_TRIM_SEC) * 10) / 10);
          } else {
            start = Math.max(0, Math.round((end - MAX_VIDEO_TRIM_SEC) * 10) / 10);
          }
        }
        if (it.videoEl) {
          it.videoEl.currentTime = start;
        }
        return { ...it, trimStart: start, trimEnd: end };
      }),
    );
  };

  const toggleVideoMute = (id: string) => {
    onItemsChange((prev) =>
      prev.map((it) => {
        if (it.id !== id || it.mediaType !== 'video') return it;
        const nextMuted = !(it.muted ?? true);
        if (it.videoEl) {
          it.videoEl.muted = nextMuted;
        }
        return { ...it, muted: nextMuted };
      }),
    );
  };

  const handleRemoveItem = (id: string) => {
    const target = items.find((it) => it.id === id);
    if (!target) return;
    // Keep a snapshot for undo instead of disposing immediately: restoring
    // brings the photo back with its per-cell zoom/focus intact. A
    // superseded snapshot is disposed (video URLs revoked) when replaced.
    setLastRemoved((prev) => {
      if (prev) disposeSnapshotLeftovers(prev);
      return { items: [...items], gridLayoutId: config.gridLayoutId, name: target.name };
    });
    onItemsChange((prev) => prev.filter((it) => it.id !== id));
    if (selectedId === id) setSelectedId(null);
    setSwapSourceIndex(null);
    showToast(`已刪除「${target.name}」，可按「復原」帶回`, 5000);
  };

  // Only dispose snapshot items that are no longer on the canvas: the
  // snapshot also holds the items that stayed, and revoking their video
  // URLs used to break any video still in the collage.
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const disposeSnapshotLeftovers = (snapshot: { items: CollageItem[] }) => {
    const liveIds = new Set(itemsRef.current.map((it) => it.id));
    for (const old of snapshot.items) {
      if (!liveIds.has(old.id)) disposeCollageItem(old);
    }
  };

  const dismissLastRemoved = () => {
    setLastRemoved((prev) => {
      if (prev) disposeSnapshotLeftovers(prev);
      return null;
    });
  };

  // The undo bar used to stay forever (even after switching to 畫中畫, where
  // restoring the grid layout makes no sense). Expire it after a while and
  // when the collage mode changes.
  useEffect(() => {
    if (!lastRemoved) return;
    const timer = window.setTimeout(dismissLastRemoved, 8000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastRemoved]);

  const collageModeRef = useRef(config.mode);
  useEffect(() => {
    if (collageModeRef.current === config.mode) return;
    collageModeRef.current = config.mode;
    dismissLastRemoved();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.mode]);

  const handleRestoreRemoved = () => {
    if (!lastRemoved) return;
    const snapshot = lastRemoved;
    setLastRemoved(null);
    onItemsChange(snapshot.items);
    onConfigChange((prev) => ({ ...prev, gridLayoutId: snapshot.gridLayoutId }));
    showToast(`已復原「${snapshot.name}」`, 2000);
  };

  // Picking a count category switches to that category's first layout.
  // If the category has more slots than photos, the short slots stay
  // visibly empty (with a warning) instead of duplicating a photo.
  const handleSelectCountCategory = (cat: GridLayoutCategoryId) => {
    const first = GRID_LAYOUTS.find((l) => l.category === cat);
    if (!first) return;
    setSwapSourceIndex(null);
    onConfigChange((prev) => ({ ...prev, gridLayoutId: first.id }));
  };

  const handleRandomize = () => {
    if (items.length === 0) return;
    const res = randomizeShapedCollage(items, config.shapedStyle);
    onItemsChange(res.items);
    onConfigChange((prev) => ({ ...prev, bgColor: res.bgColor }));
    showToast('已隨機套用全新造型與配色 ✨', 1800);
  };

  const handleExportCollage = async () => {
    if (items.length === 0 || exporting) return;
    setExporting(true);
    const ext = exportFormat === 'image/png' ? 'png' : 'jpg';
    const hint = estimateExportSizeLabel(exportDims.width, exportDims.height, exportFormat);
    setExportNotice(`正在合成拼貼（${exportDims.width}×${exportDims.height} ${ext.toUpperCase()}，${hint}）…`);
    try {
      const exportCanvas = document.createElement('canvas');
      // High-resolution export: long edge = 2400px (includes all grid cells, PiP frames, and vector stickers, zero guide lines)
      renderCollageCanvas(exportCanvas, items, config, 2400, { overlays, showGuides: false });
      const blob = await canvasToBlob(exportCanvas, exportFormat, 0.95);
      const filename = `filterroom_collage_${config.aspect.replace(':', 'x')}.${ext}`;
      const res = await saveImageBlobsToDevice([{ blob, filename }]);
      if (res === 'shared') {
        showToast('已開啟系統分享，點「儲存影像」即可存入相簿');
      } else if (res === 'downloaded') {
        showToast(`已匯出拼貼 ${filename}（${exportCanvas.width}×${exportCanvas.height} ${ext.toUpperCase()}，${hint}）`);
      }
    } catch {
      showToast('拼貼匯出失敗，請再試一次', 4000);
    } finally {
      setExporting(false);
      setExportNotice(null);
    }
  };

  const handleCancelVideoExport = () => {
    cancelVideoExportRef.current = true;
    try {
      if (activeRecorderRef.current && activeRecorderRef.current.state !== 'inactive') {
        activeRecorderRef.current.stop();
      }
    } catch {
      // Ignore stop error
    }
  };

  const handleExportVideoCollage = async () => {
    if (items.length === 0 || exporting || !hasVideo) return;
    if (typeof MediaRecorder === 'undefined') {
      showToast('目前瀏覽器不支援動態影片錄製，請改用最新版 Safari / Chrome', 4000);
      return;
    }

    setExporting(true);
    cancelVideoExportRef.current = false;
    const totalSec = Math.min(MAX_VIDEO_TRIM_SEC, Math.max(0.5, exportVideoDurationSec));
    setVideoExportProgress({ percent: 0, remainingSec: Math.ceil(totalSec) });

    // Pause live preview videos during export
    for (const it of items) {
      it.videoEl?.pause();
    }

    const tempVideos: HTMLVideoElement[] = [];
    let audioCtx: AudioContext | null = null;
    let drawTimer: ReturnType<typeof setInterval> | null = null;

    try {
      // Pick best supported MediaRecorder MIME type (prefer MP4, fallback to WebM)
      const mimeCandidates = [
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        'video/mp4',
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
      ];
      const mimeType =
        mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
      const isMp4 = mimeType.includes('mp4');
      const ext = isMp4 ? 'mp4' : 'webm';

      // Prepare offscreen canvas capped at 1080px long edge (even dimensions for H.264 compatibility)
      const rawDims = getCollageDimensions(config.aspect, 1080);
      const exportW = rawDims.width - (rawDims.width % 2);
      const exportH = rawDims.height - (rawDims.height % 2);
      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = Math.max(2, exportW);
      exportCanvas.height = Math.max(2, exportH);

      // Clone independent <video> elements for clean seeking + Web Audio mixing
      const cloneMap = new Map<string, HTMLVideoElement>();
      for (const it of items) {
        if (it.mediaType === 'video' && it.videoUrl) {
          const v = document.createElement('video');
          v.src = it.videoUrl;
          v.playsInline = true;
          v.setAttribute('playsinline', '');
          v.setAttribute('webkit-playsinline', '');
          v.preload = 'auto';
          v.crossOrigin = 'anonymous';
          v.muted = Boolean(it.muted);
          v.loop = false;
          tempVideos.push(v);
          cloneMap.set(it.id, v);
        }
      }

      // Wait for cloned videos to load first frame and seek to trimStart
      await Promise.all(
        items.map(async (it) => {
          const v = cloneMap.get(it.id);
          if (!v) return;
          await new Promise<void>((resolve) => {
            const done = () => {
              v.onloadeddata = null;
              v.onerror = null;
              resolve();
            };
            v.onloadeddata = done;
            v.onerror = done;
            v.load();
            setTimeout(done, 5000);
          });
          v.currentTime = it.trimStart ?? 0;
        }),
      );

      const renderItems: CollageItem[] = items.map((it) => {
        const cloned = cloneMap.get(it.id);
        return cloned ? { ...it, videoEl: cloned } : it;
      });

      // Draw initial frame before starting captureStream
      renderCollageCanvas(exportCanvas, renderItems, config, 1080, {
        overlays,
        showGuides: false,
      });

      const canvasStream = exportCanvas.captureStream(30);
      const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

      // Safely mix audio tracks from unmuted videos (fallback to silent video if unsupported)
      const unmutedClones = items
        .filter((it) => it.mediaType === 'video' && !it.muted)
        .map((it) => cloneMap.get(it.id))
        .filter((v): v is HTMLVideoElement => Boolean(v));

      if (unmutedClones.length > 0 && typeof AudioContext !== 'undefined') {
        try {
          audioCtx = new AudioContext();
          if (audioCtx.state === 'suspended') {
            await audioCtx.resume();
          }
          const dest = audioCtx.createMediaStreamDestination();
          for (const v of unmutedClones) {
            const srcNode = audioCtx.createMediaElementSource(v);
            srcNode.connect(dest);
          }
          combinedTracks.push(...dest.stream.getAudioTracks());
        } catch {
          // Safe fallback: record video-only without throwing
        }
      }

      const combinedStream = new MediaStream(combinedTracks);
      const chunks: BlobPart[] = [];
      const recorder = mimeType
        ? new MediaRecorder(combinedStream, { mimeType, videoBitsPerSecond: 6_000_000 })
        : new MediaRecorder(combinedStream, { videoBitsPerSecond: 6_000_000 });
      activeRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const stoppedPromise = new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
        recorder.onerror = () => resolve();
      });

      // Start playback of all video clones
      for (const it of items) {
        const v = cloneMap.get(it.id);
        if (!v) continue;
        v.currentTime = it.trimStart ?? 0;
        await v.play().catch(() => {
          v.muted = true;
          return v.play().catch(() => {});
        });
      }

      recorder.start(250);
      const startMs = performance.now();
      const totalMs = totalSec * 1000;

      // 30fps frame compositor loop
      drawTimer = setInterval(() => {
        if (cancelVideoExportRef.current) {
          if (drawTimer) clearInterval(drawTimer);
          drawTimer = null;
          if (recorder.state !== 'inactive') recorder.stop();
          return;
        }
        const elapsedMs = performance.now() - startMs;
        // Loop shorter clips seamlessly within [trimStart, trimEnd]
        for (const it of items) {
          const v = cloneMap.get(it.id);
          if (!v) continue;
          const s = it.trimStart ?? 0;
          const e = it.trimEnd ?? Math.min(30, it.duration ?? 5);
          if (v.currentTime >= e || v.ended) {
            v.currentTime = s;
            if (v.paused) void v.play().catch(() => {});
          }
        }
        renderCollageCanvas(exportCanvas, renderItems, config, 1080, {
          overlays,
          showGuides: false,
        });

        const pct = Math.min(99, Math.round((elapsedMs / totalMs) * 100));
        const rem = Math.max(0, Math.ceil((totalMs - elapsedMs) / 1000));
        setVideoExportProgress({ percent: pct, remainingSec: rem });

        if (elapsedMs >= totalMs) {
          if (drawTimer) clearInterval(drawTimer);
          drawTimer = null;
          if (recorder.state !== 'inactive') recorder.stop();
        }
      }, 33);

      await stoppedPromise;

      if (!cancelVideoExportRef.current && chunks.length > 0) {
        const blob = new Blob(chunks, { type: mimeType || (isMp4 ? 'video/mp4' : 'video/webm') });
        const filename = `filterroom_video_collage_${config.aspect.replace(':', 'x')}.${ext}`;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        showToast(`已匯出動態拼貼影片（${totalSec.toFixed(1)} 秒 ${ext.toUpperCase()}）`, 3200);
      } else if (cancelVideoExportRef.current) {
        showToast('已取消影片匯出', 1800);
      }
    } catch {
      showToast('動態影片匯出失敗，請再試一次', 4000);
    } finally {
      if (drawTimer) clearInterval(drawTimer);
      activeRecorderRef.current = null;
      for (const v of tempVideos) {
        try {
          v.pause();
          v.removeAttribute('src');
          v.load();
        } catch {
          // Ignore cleanup
        }
      }
      if (audioCtx) {
        try {
          await audioCtx.close();
        } catch {
          // Ignore close
        }
      }
      setVideoExportProgress(null);
      setExporting(false);
    }
  };

  const exportDims = getCollageDimensions(config.aspect, hasVideo ? 1080 : 2400);
  const exportSizeHint = estimateExportSizeLabel(exportDims.width, exportDims.height, exportFormat);

  return (
    <div className={`studio-body ${collagePanning || collagePinching ? 'is-collage-panning' : ''}`}>
      {/* ==================== Left/Top Collage Stage ==================== */}
      <section className="stage-column">
        <div
          ref={collageStageRef}
          className={`canvas-stage collage-stage ${collagePanning ? 'is-panning' : 'can-pan'}`}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerUp}
          onPointerCancel={handleStagePointerUp}
          onDoubleClick={resetCollageView}
        >
          <div className="stage-badge top-left">
            {config.mode === 'grid' ? '經典網格拼貼' : '造型畫中畫拼貼'} · {config.aspect}
          </div>
          <div className="stage-badge top-right">
            {exportDims.width} × {exportDims.height}px
          </div>
          <div
            className="canvas-wrapper"
            style={{
              transform: `translate3d(${collagePan.x}px, ${collagePan.y}px, 0) scale(${collageZoom})`,
              transition: collagePanning || collagePinching ? 'none' : 'transform 0.14s ease-out',
            }}
          >
            <canvas
              ref={previewCanvasRef}
              className="stage-canvas collage-canvas"
              style={items.length === 0 ? { cursor: 'pointer' } : undefined}
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              onPointerCancel={handleCanvasPointerUp}
            />
                {activeTransformBox && (
                  <div
                    ref={transformBoxRef}
                    className={`collage-transform-box ${transformHud ? 'is-transforming' : ''}`}
                    style={{
                      left: `${activeTransformBox.leftPct}%`,
                      top: `${activeTransformBox.topPct}%`,
                      width: `${activeTransformBox.widthPct}%`,
                      height: `${activeTransformBox.heightPct}%`,
                      transform: `translate(-50%, -50%) rotate(${activeTransformBox.rotation}deg)`,
                    }}
                    onPointerDown={handleTransformBodyDown}
                    onPointerMove={handleTransformPointerMove}
                    onPointerUp={handleTransformPointerUp}
                    onPointerCancel={handleTransformPointerUp}
                  >
                    {/* Live Scale & Rotation Readout HUD (counter-rotated & counter-scaled) */}
                    {transformHud && (
                      <div
                        className={`collage-tf-hud ${transformHud.rotation === 0 ? 'snapped' : ''}`}
                        style={{
                          transform: `translate(-50%, -100%) rotate(${-activeTransformBox.rotation}deg) scale(${1 / Math.max(0.75, collageZoom)})`,
                        }}
                      >
                        {transformHud.scalePct}% · {transformHud.rotation > 0 ? `+${transformHud.rotation}°` : `${transformHud.rotation}°`}
                      </div>
                    )}

                    {/* Top-Left Delete Button (×) */}
                    <button
                      type="button"
                      className="collage-tf-btn is-delete"
                      style={{
                        transform: `translate(-50%, -50%) scale(${1 / Math.max(0.75, collageZoom)})`,
                      }}
                      aria-label="刪除此物件"
                      title="刪除"
                      onPointerDown={(ev) => ev.stopPropagation()}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        if (activeTransformBox.targetKind === 'overlay') {
                          handleDeleteOverlay(activeTransformBox.id);
                        } else {
                          handleRemoveItem(activeTransformBox.id);
                        }
                      }}
                    >
                      ×
                    </button>

                    {/* Top-Right Simultaneous Scale + Rotate Handle (⤢) */}
                    <button
                      type="button"
                      className="collage-tf-btn is-transform"
                      style={{
                        transform: `translate(50%, -50%) scale(${1 / Math.max(0.75, collageZoom)})`,
                      }}
                      aria-label="拖曳縮放與旋轉"
                      title="按住拖曳縮放大小與旋轉角度"
                      onPointerDown={handleTransformHandleDown}
                      onPointerMove={handleTransformPointerMove}
                      onPointerUp={handleTransformPointerUp}
                      onPointerCancel={handleTransformPointerUp}
                    >
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M15 3h6v6" />
                        <path d="M9 21H3v-6" />
                        <path d="M21 3l-7 7" />
                        <path d="M3 21l7-7" />
                      </svg>
                    </button>

                    {/* Bottom-Right Bring-to-Front Shortcut (↑) */}
                    {activeTransformBox.canBringFront && (
                      <button
                        type="button"
                        className="collage-tf-btn is-front"
                        style={{
                          transform: `translate(50%, 50%) scale(${1 / Math.max(0.75, collageZoom)})`,
                        }}
                        aria-label="移至最上層"
                        title="置頂"
                        onPointerDown={(ev) => ev.stopPropagation()}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          if (activeTransformBox.targetKind === 'overlay') {
                            bringOverlayToFront(activeTransformBox.id);
                          } else {
                            moveActiveLayerZ(1);
                          }
                        }}
                      >
                        ↑
                      </button>
                    )}
                  </div>
                )}
              </div>
              <div
                className="collage-zoom-bar"
                role="group"
                aria-label="拼貼畫布縮放"
                onPointerDown={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  className="collage-zoom-btn"
                  onClick={() => adjustCollageZoom(-0.25)}
                  disabled={collageZoom <= 0.75}
                  aria-label="縮小拼貼預覽"
                >
                  −
                </button>
                <button
                  type="button"
                  className="collage-zoom-readout"
                  onClick={resetCollageView}
                  title="重設為 100% 適配"
                >
                  {Math.round(collageZoom * 100)}%
                </button>
                <button
                  type="button"
                  className="collage-zoom-btn"
                  onClick={() => adjustCollageZoom(0.25)}
                  disabled={collageZoom >= 3}
                  aria-label="放大拼貼預覽"
                >
                  ＋
                </button>
                {(collageZoom !== 1 || collagePan.x !== 0 || collagePan.y !== 0) && (
                  <button
                    type="button"
                    className="collage-zoom-readout"
                    onClick={resetCollageView}
                    title="恢復適配畫面"
                  >
                    適配
                  </button>
                )}
              </div>
              {hasVideo && (
                <button
                  type="button"
                  className={`collage-video-play-btn ${isVideoPlaying ? 'playing' : ''}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => setIsVideoPlaying((p) => !p)}
                  aria-label={isVideoPlaying ? '暫停影片預覽' : '播放影片預覽'}
                >
                  {isVideoPlaying ? '⏸ 暫停' : '▶ 播放'}
                </button>
              )}
              {items.length === 0 ? (
                <div
                  className="collage-empty-float-bar desktop-only-float"
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  <span>點擊畫布 ＋ 加入照片／短影片</span>
                  <button
                    type="button"
                    className="collage-empty-sync-btn"
                    onClick={() => void onSyncFromDarkroom()}
                  >
                    帶入暗房目前照片
                  </button>
                </div>
              ) : config.mode === 'grid' && swapSourceIndex !== null && items[swapSourceIndex] ? (() => {
                const targetIdx = swapSourceIndex;
                const cellItem = items[targetIdx];
                const curZoom = cellItem.mediaZoom ?? 1;
                const setZoom = (next: number) => {
                  const clamped = Math.round(Math.max(0.5, Math.min(3, next)) * 100) / 100;
                  onItemsChange((prev) =>
                    prev.map((it, idx) => (idx === targetIdx ? { ...it, mediaZoom: clamped } : it)),
                  );
                };
                return (
                  <div
                    className="collage-cell-zoom-bar desktop-only-float"
                    role="toolbar"
                    aria-label="框內素材縮放控制"
                    onPointerDown={(e) => e.stopPropagation()}
                  >
                    <span className="collage-cell-zoom-tag">第 {swapSourceIndex + 1} 格</span>
                    <button
                      type="button"
                      className="collage-cell-zoom-btn"
                      onClick={() => setZoom(curZoom - 0.15)}
                      disabled={curZoom <= 0.5}
                      aria-label="縮小框內畫面"
                    >
                      −
                    </button>
                    <input
                      type="range"
                      className="collage-cell-zoom-slider"
                      min={0.5}
                      max={3}
                      step={0.05}
                      value={curZoom}
                      aria-label="框內素材縮放比例"
                      onChange={(e) => setZoom(Number(e.target.value))}
                    />
                    <button
                      type="button"
                      className="collage-cell-zoom-btn"
                      onClick={() => setZoom(curZoom + 0.15)}
                      disabled={curZoom >= 3}
                      aria-label="放大框內畫面"
                    >
                      ＋
                    </button>
                    <button
                      type="button"
                      className="collage-cell-zoom-pct"
                      title="點擊重設為 100% 並置中"
                      onClick={() =>
                        onItemsChange((prev) =>
                          prev.map((it, idx) =>
                            idx === targetIdx ? { ...it, mediaZoom: 1, focusX: 0, focusY: 0 } : it,
                          ),
                        )
                      }
                    >
                      {Math.round(curZoom * 100)}%
                    </button>
                    {items.length > 1 && <span className="collage-cell-swap-tip">點他格互換</span>}
                    <button
                      type="button"
                      className="collage-cell-zoom-close"
                      aria-label="取消選取此格"
                      onClick={() => setSwapSourceIndex(null)}
                    >
                      ×
                    </button>
                  </div>
                );
              })() : (
                <div className="collage-stage-hint desktop-only-float">
                  {config.mode === 'grid'
                    ? '點一格選取，再點另一格互換 · 拖曳是微調焦點，不是換位 · 滾輪縮放畫布'
                    : '點造型小圖移動位置 · 點空白處移動整體 · 滾輪縮放畫布'}
                </div>
              )}
        </div>

        {/* Undo for the last deleted素材：刪除不直接消失，可一鍵帶回含縮放 */}
        {lastRemoved && (
          <div className="collage-undo-bar" role="status">
            <span>已刪除「{lastRemoved.name}」</span>
            <button type="button" className="collage-undo-btn" onClick={handleRestoreRemoved}>
              ↶ 復原
            </button>
            <button
              type="button"
              className="collage-undo-close"
              aria-label="關閉復原提示"
              onClick={dismissLastRemoved}
            >
              ×
            </button>
          </div>
        )}

        {/* Persistent Compact Collage Mini Photo Strip (Desktop) */}
        <div className="collage-tray collage-mini-strip" aria-label="拼貼素材列">
          <span className="collage-mini-count" title="已加入拼貼的照片／影片數量">
            已加入 {items.length} 張
          </span>
          <input
            ref={addInputRef}
            type="file"
            accept={COLLAGE_FILE_ACCEPT}
            multiple
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                void onAddFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />
          <input
            ref={pipFileInputRef}
            type="file"
            accept={WATERMARK_FILE_ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                void handlePickPipPhotoFile(file);
                e.target.value = '';
              }
            }}
          />
          <div className="collage-mini-strip-thumbs">
            {items.map((item, idx) => {
              const isBgPip = config.mode === 'shaped' && config.shapedStyle === 'pip' && idx === 0 && items.length > 1;
              const isSelected =
                config.mode === 'shaped' ? activeLayer?.id === item.id : swapSourceIndex === idx || (item.mediaType === 'video' && selectedId === item.id);
              const isVideo = item.mediaType === 'video';
              const clipSec = isVideo
                ? Math.max(0.5, (item.trimEnd ?? Math.min(30, item.duration ?? 5)) - (item.trimStart ?? 0))
                : 0;
              return (
                <div
                  key={item.id}
                  draggable
                  onDragStart={() => setDragReorderIdx(idx)}
                  onDragOver={(ev) => ev.preventDefault()}
                  onDrop={() => {
                    if (dragReorderIdx !== null && dragReorderIdx !== idx) {
                      reorderItems(dragReorderIdx, idx);
                    }
                    setDragReorderIdx(null);
                  }}
                  onDragEnd={() => setDragReorderIdx(null)}
                  className={`collage-mini-thumb ${isSelected ? 'active' : ''} ${dragReorderIdx === idx ? 'is-dragging' : ''}`}
                  title={isVideo ? '點擊裁剪影片秒數與原聲，拖曳可排序' : '拖曳可排序，點擊選取／互換'}
                  onClick={() => {
                    setSelectedId(item.id);
                    if (config.mode === 'shaped') {
                      return;
                    } else if (swapSourceIndex === null) {
                      setSwapSourceIndex(idx);
                      showToast(
                        isVideo
                          ? `已選取影片 #${idx + 1}，可於右側裁剪秒數或點另一格互換`
                          : `已選取 #${idx + 1}，可點「＋ 造型框」套用或再點另一張互換順序`,
                        2000,
                      );
                    } else if (swapSourceIndex === idx) {
                      setSwapSourceIndex(null);
                    } else {
                      reorderItems(swapSourceIndex, idx);
                      setSwapSourceIndex(null);
                      showToast('已互換素材順序', 1500);
                    }
                  }}
                >
                  <CollageThumbCanvas canvas={item.canvas} />
                  <span className={`collage-mini-thumb-idx ${isVideo ? 'is-video' : ''}`}>
                    {isVideo ? `▶ ${formatDuration(clipSec)}` : isBgPip ? '主圖' : `#${idx + 1}`}
                  </span>
                  {isVideo && (
                    <span className="collage-mini-thumb-audio" aria-hidden="true">
                      {item.muted ? '🔇' : '🔊'}
                    </span>
                  )}
                  <button
                    type="button"
                    className="collage-mini-thumb-del"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      handleRemoveItem(item.id);
                    }}
                    title="移除此素材"
                    aria-label="移除此素材"
                  >
                    ×
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              className="collage-mini-add-btn"
              onClick={() => addInputRef.current?.click()}
              title="加入新照片"
              aria-label="加入新照片"
            >
              ＋
            </button>
          </div>
          <button
            type="button"
            className="collage-mini-sync-btn"
            onClick={() => void onSyncFromDarkroom()}
            title="重新從暗房帶入最新調色後的已勾選照片"
          >
            ↻ 暗房照
          </button>
        </div>
      </section>

      {/* ==================== Right Collage Inspector ==================== */}
      <aside className="inspector">
        <div className="inspector-tabs collage-mode-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={config.mode === 'grid'}
            className={`insp-tab ${config.mode === 'grid' ? 'active' : ''}`}
            onClick={() => {
              setSwapSourceIndex(null);
              onConfigChange((prev) => ({ ...prev, mode: 'grid' }));
            }}
          >
            ⊞ 經典網格
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={config.mode === 'shaped'}
            className={`insp-tab ${config.mode === 'shaped' ? 'active' : ''}`}
            onClick={() => {
              setSwapSourceIndex(null);
              onConfigChange((prev) => ({ ...prev, mode: 'shaped' }));
            }}
          >
            ✦ 畫中畫
          </button>
        </div>

        <div className="inspector-scroll">
          {/* Output Aspect Ratio (6 base ratios + landscape/portrait swap) */}
          <div className="collage-section">
            <div className="slider-row-head">
              <span className="control-label">畫布比例</span>
              <button
                type="button"
                className="collage-swap-btn"
                disabled={config.aspect === '1:1'}
                onClick={() =>
                  onConfigChange((prev) => ({
                    ...prev,
                    aspect: swapCollageAspect(prev.aspect),
                  }))
                }
                title={config.aspect === '1:1' ? '1:1 正方形無需切換直橫' : '互換直式與橫式畫布比例'}
              >
                ⇄ 直橫切換
              </button>
            </div>
            <div className="collage-pill-row">
              {COLLAGE_BASE_ASPECTS.map((base) => {
                const isActive = getCollageBaseAspect(config.aspect) === base.id;
                const displayLabel = isActive ? config.aspect : base.defaultAspect;
                return (
                  <button
                    key={base.id}
                    type="button"
                    className={`collage-pill ${isActive ? 'active' : ''}`}
                    onClick={() =>
                      onConfigChange((prev) => ({
                        ...prev,
                        aspect: isActive ? swapCollageAspect(prev.aspect) : base.defaultAspect,
                      }))
                    }
                  >
                    {displayLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Background Color Swatches */}
          <div className="collage-section">
            <div className="slider-row-head">
              <span className="control-label">背景色盤</span>
              <span className="collage-swatch-name">
                {COLLAGE_BG_SWATCHES.find((s) => s.color === config.bgColor)?.label ?? config.bgColor}
              </span>
            </div>
            <div className="collage-swatch-grid">
              {COLLAGE_BG_SWATCHES.map((sw) => (
                <button
                  key={sw.id}
                  type="button"
                  className={`collage-swatch ${config.bgColor === sw.color ? 'active' : ''}`}
                  style={{ backgroundColor: sw.color }}
                  title={sw.label}
                  aria-label={sw.label}
                  onClick={() => onConfigChange((prev) => ({ ...prev, bgColor: sw.color }))}
                />
              ))}
            </div>
          </div>

          {/* Mode-Specific Controls */}
          {config.mode === 'grid' ? (
            <>
              <div className="collage-section">
                <span className="control-label">經典網格版型（依張數分類）</span>
                <div className="collage-count-tabs" role="tablist" aria-label="網格張數分類">
                  {GRID_LAYOUT_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      role="tab"
                      aria-selected={activeCountCat === cat.id}
                      className={`collage-count-pill ${activeCountCat === cat.id ? 'active' : ''}`}
                      onClick={() => handleSelectCountCategory(cat.id)}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
                <div className="collage-layout-grid">
                  {filteredGridLayouts.map((layout) => (
                    <button
                      key={layout.id}
                      type="button"
                      className={`collage-layout-btn ${config.gridLayoutId === layout.id ? 'active' : ''}`}
                      onClick={() => {
                        setSwapSourceIndex(null);
                        onConfigChange((prev) => ({ ...prev, gridLayoutId: layout.id }));
                      }}
                    >
                      <LayoutMiniSvg layout={layout} itemCount={items.length} />
                      <span>
                        {layout.id === 'auto-grid' && items.length > 0
                          ? `自動（${items.length}張）`
                          : layout.label}
                      </span>
                    </button>
                  ))}
                </div>
                {missingSlotCount > 0 && (
                  <div className="collage-warn-box" role="status">
                    <strong>
                      還缺 {missingSlotCount} 張照片：這個版型有 {getGridLayoutSpec(config.gridLayoutId).slotCount}{' '}
                      格，但目前只有 {items.length} 張。
                    </strong>
                    <span>空的格子會留白，不會把同一張照片複製填滿。請加入照片，或改回 {items.length} 張版型。</span>
                    <div className="collage-warn-actions">
                      <button type="button" className="collage-pill active" onClick={() => addInputRef.current?.click()}>
                        ＋ 加入照片
                      </button>
                      {onAddSamplePhotos && (
                        <button type="button" className="collage-pill" onClick={() => void onAddSamplePhotos()}>
                          ＋ 加入範例照片
                        </button>
                      )}
                      <button
                        type="button"
                        className="collage-pill"
                        onClick={() =>
                          onConfigChange((prev) => ({ ...prev, gridLayoutId: resolveGridLayoutId(prev.gridLayoutId, items.length) }))
                        }
                      >
                        改回 {items.length} 張版型
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="collage-section slider-group">
                <SliderRow
                  label="外邊距 Padding"
                  value={config.padding}
                  min={0}
                  max={80}
                  defaultVal={28}
                  onChange={(v) => onConfigChange((p) => ({ ...p, padding: v }))}
                />
                <SliderRow
                  label="格間距 Gap"
                  value={config.gap}
                  min={0}
                  max={60}
                  defaultVal={18}
                  disabled={!gapEffective}
                  onChange={(v) => onConfigChange((p) => ({ ...p, gap: v }))}
                />
                {!gapEffective && (
                  <p className="collage-slider-note">只有 2 格以上的版型才有格間距；目前是單格版型，調了也不會有變化。</p>
                )}
                <SliderRow
                  label="圓角 Radius"
                  value={config.radius}
                  min={0}
                  max={60}
                  defaultVal={10}
                  onChange={(v) => onConfigChange((p) => ({ ...p, radius: v }))}
                />
              </div>
            </>
          ) : (
            <>
              <div className="collage-section">
                <span className="control-label">構圖方式</span>
                <div className="collage-style-toggle">
                  <button
                    type="button"
                    className={`collage-pill ${config.shapedStyle === 'pip' ? 'active' : ''}`}
                    onClick={() => onConfigChange((p) => ({ ...p, shapedStyle: 'pip' }))}
                  >
                    主圖滿版 + 造型小圖
                  </button>
                  <button
                    type="button"
                    className={`collage-pill ${config.shapedStyle === 'freeform' ? 'active' : ''}`}
                    onClick={() => onConfigChange((p) => ({ ...p, shapedStyle: 'freeform' }))}
                  >
                    多張造型自由疊放
                  </button>
                </div>
                <button
                  type="button"
                  className="collage-random-btn"
                  onClick={handleRandomize}
                  disabled={items.length === 0}
                >
                  🎲 隨機造型與配色
                </button>
                {config.shapedStyle === 'pip' && (
                  <p className="collage-slider-note" style={{ marginTop: 8 }}>
                    {pipInset.isSameAsHero
                      ? '畫中畫小圖目前和主圖是同一張照片。加入第二張照片後，小圖就會換成第二張。'
                      : '畫中畫小圖是第二張照片，主圖是第一張。'}
                    {pipInset.isSameAsHero && onAddSamplePhotos && (
                      <>
                        {' '}
                        <button type="button" className="collage-inline-link" onClick={() => void onAddSamplePhotos()}>
                          加入範例照片試試
                        </button>
                      </>
                    )}
                  </p>
                )}
              </div>

              {/* White solid stroke border */}
              <div className="collage-section">
                <div className="collage-toggle-row">
                  <span className="control-label">白色實線描邊框</span>
                  <button
                    type="button"
                    className={`collage-switch ${config.strokeEnabled ? 'active' : ''}`}
                    aria-pressed={config.strokeEnabled}
                    onClick={() => onConfigChange((p) => ({ ...p, strokeEnabled: !p.strokeEnabled }))}
                  >
                    {config.strokeEnabled ? '已開啟' : '已關閉'}
                  </button>
                </div>
                {config.strokeEnabled && (
                  <div style={{ marginTop: 8 }}>
                    <SliderRow
                      label="描邊粗細"
                      value={config.strokeWidth}
                      min={2}
                      max={24}
                      defaultVal={9}
                      onChange={(v) => onConfigChange((p) => ({ ...p, strokeWidth: v }))}
                    />
                  </div>
                )}
              </div>

              {/* Selected Shaped Layer Controls */}
              {activeLayer && (
                <div className="collage-section collage-layer-card">
                  <div className="slider-row-head" style={{ marginBottom: 8 }}>
                    <span className="control-label">目前選取造型圖層</span>
                    <span className="collage-layer-name">{activeLayer.name}</span>
                  </div>

                  <div className="collage-shape-grid">
                    {COLLAGE_SHAPES.map((sh) => (
                      <button
                        key={sh.id}
                        type="button"
                        className={`collage-shape-btn ${activeLayer.shape === sh.id ? 'active' : ''}`}
                        onClick={() => updateActiveLayer({ shape: sh.id as CollageShapeId })}
                      >
                        <span className="collage-shape-icon">{sh.icon}</span>
                        <span>{sh.label}</span>
                      </button>
                    ))}
                  </div>

                  <div className="slider-group" style={{ marginTop: 10 }}>
                    <SliderRow
                      label="造型大小 Size"
                      value={Math.round(activeLayer.size * 100)}
                      min={18}
                      max={85}
                      defaultVal={38}
                      onChange={(v) => updateActiveLayer({ size: v / 100 })}
                    />
                    <SliderRow
                      label="傾斜角度 Rotation"
                      value={activeLayer.rotation}
                      min={-25}
                      max={25}
                      defaultVal={0}
                      onChange={(v) => updateActiveLayer({ rotation: v })}
                    />
                  </div>

                  <div className="collage-z-row">
                    <button
                      type="button"
                      className="batch-mini-btn"
                      onClick={() => moveActiveLayerZ(1)}
                    >
                      移至上層 ↑
                    </button>
                    <button
                      type="button"
                      className="batch-mini-btn"
                      onClick={() => moveActiveLayerZ(-1)}
                    >
                      移至下層 ↓
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {/* Top-Level Overlays: PiP Shaped Photo Frames & Vector Stickers */}
          <div className="collage-section collage-overlay-box">
            <div className="collage-toggle-row" style={{ marginBottom: 8 }}>
              <span className="control-label">頂層疊加（{overlays.length}）</span>
              <div className="collage-overlay-tabs">
                <button
                  type="button"
                  className={`collage-count-pill ${overlaySubTab !== 'sticker' ? 'active' : ''}`}
                  onClick={() => setOverlaySubTab('pip')}
                >
                  造型框
                </button>
                <button
                  type="button"
                  className={`collage-count-pill ${overlaySubTab === 'sticker' ? 'active' : ''}`}
                  onClick={() => setOverlaySubTab('sticker')}
                >
                  裝飾貼紙
                </button>
              </div>
            </div>

            {overlaySubTab !== 'sticker' ? (
              <>
                <div className="collage-pill-row" style={{ marginBottom: 8 }}>
                  <button
                    type="button"
                    className="collage-pill active"
                    onClick={() => handleAddPipOverlay()}
                    disabled={items.length === 0}
                  >
                    ＋ 疊加造型照片框
                  </button>
                  <button
                    type="button"
                    className="collage-pill"
                    onClick={() => pipFileInputRef.current?.click()}
                  >
                    ＋ 從相簿選圖
                  </button>
                </div>

                {selectedOverlay && selectedOverlay.kind === 'pip' && (
                  <div className="collage-layer-card">
                    <div className="slider-row-head" style={{ marginBottom: 6 }}>
                      <span className="control-label">已選造型照片框</span>
                      <button
                        type="button"
                        className="batch-mini-btn danger"
                        onClick={() => handleDeleteOverlay(selectedOverlay.id)}
                      >
                        刪除
                      </button>
                    </div>
                    <div className="collage-shape-grid">
                      {COLLAGE_SHAPES.map((sh) => (
                        <button
                          key={sh.id}
                          type="button"
                          className={`collage-shape-btn ${selectedOverlay.shape === sh.id ? 'active' : ''}`}
                          onClick={() => updateSelectedOverlay({ shape: sh.id })}
                        >
                          <span>{sh.icon}</span>
                          <span>{sh.label}</span>
                        </button>
                      ))}
                    </div>
                    {items.length > 1 && !selectedOverlay.customCanvas && (
                      <div className="collage-pip-source-row">
                        <span className="control-label">框內照片</span>
                        <div className="collage-pip-source-pills">
                          {items.map((it, idx) => (
                            <button
                              key={it.id}
                              type="button"
                              className={`collage-count-pill ${selectedOverlay.sourceItemId === it.id ? 'active' : ''}`}
                              onClick={() => updateSelectedOverlay({ sourceItemId: it.id })}
                            >
                              #{idx + 1}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <div className="collage-toggle-row" style={{ marginTop: 8 }}>
                      <span className="control-label">白色描邊</span>
                      <button
                        type="button"
                        className={`collage-switch ${selectedOverlay.strokeEnabled ? 'active' : ''}`}
                        onClick={() =>
                          updateSelectedOverlay({ strokeEnabled: !selectedOverlay.strokeEnabled })
                        }
                      >
                        {selectedOverlay.strokeEnabled ? '開啟' : '關閉'}
                      </button>
                    </div>
                    {selectedOverlay.strokeEnabled && (
                      <div style={{ marginTop: 6 }}>
                        <SliderRow
                          label="描邊粗細"
                          value={selectedOverlay.strokeWidth}
                          min={2}
                          max={24}
                          defaultVal={9}
                          onChange={(v) => updateSelectedOverlay({ strokeWidth: v })}
                        />
                      </div>
                    )}
                    <div style={{ marginTop: 8 }}>
                      <SliderRow
                        label="框體大小"
                        value={Math.round(selectedOverlay.size * 100)}
                        min={14}
                        max={78}
                        defaultVal={34}
                        onChange={(v) => updateSelectedOverlay({ size: v / 100 })}
                      />
                    </div>
                    <div style={{ marginTop: 6 }}>
                      <SliderRow
                        label="傾斜角度"
                        value={selectedOverlay.rotation}
                        min={-35}
                        max={35}
                        defaultVal={0}
                        onChange={(v) => updateSelectedOverlay({ rotation: v })}
                      />
                    </div>
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="collage-sticker-grid">
                  {COLLAGE_STICKERS.map((stk) => (
                    <button
                      key={stk.id}
                      type="button"
                      className="collage-sticker-btn"
                      onClick={() => handleAddStickerOverlay(stk.id)}
                      title={`加入「${stk.label}」貼紙`}
                    >
                      <StickerThumbCanvas stickerId={stk.id} />
                      <span>{stk.label}</span>
                    </button>
                  ))}
                </div>
                {selectedOverlay && selectedOverlay.kind === 'sticker' && (
                  <div className="collage-layer-card" style={{ marginTop: 8 }}>
                    <div className="slider-row-head" style={{ marginBottom: 6 }}>
                      <span className="control-label">已選貼紙</span>
                      <button
                        type="button"
                        className="batch-mini-btn danger"
                        onClick={() => handleDeleteOverlay(selectedOverlay.id)}
                      >
                        刪除
                      </button>
                    </div>
                    <div style={{ marginTop: 8 }}>
                      <SliderRow
                        label="貼紙大小"
                        value={Math.round(selectedOverlay.size * 100)}
                        min={8}
                        max={48}
                        defaultVal={22}
                        onChange={(v) => updateSelectedOverlay({ size: v / 100 })}
                      />
                    </div>
                    <div style={{ marginTop: 6 }}>
                      <SliderRow
                        label="旋轉角度"
                        value={selectedOverlay.rotation}
                        min={-35}
                        max={35}
                        defaultVal={0}
                        onChange={(v) => updateSelectedOverlay({ rotation: v })}
                      />
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Video Trim & Audio Controls (when collage includes videos) */}
          {hasVideo && selectedVideoItem && (
            <div className="collage-section collage-video-card">
              <div className="collage-toggle-row" style={{ marginBottom: 8 }}>
                <span className="control-label">
                  🎬 影片裁剪（{selectedVideoItem.name}）
                </span>
                <button
                  type="button"
                  className={`collage-switch ${!selectedVideoItem.muted ? 'active' : ''}`}
                  onClick={() => toggleVideoMute(selectedVideoItem.id)}
                >
                  {selectedVideoItem.muted ? '🔇 靜音' : '🔊 原聲開'}
                </button>
              </div>
              <div className="collage-video-meta">
                <span>
                  區間 {(selectedVideoItem.trimStart ?? 0).toFixed(1)}s ～{' '}
                  {(selectedVideoItem.trimEnd ?? Math.min(30, selectedVideoItem.duration ?? 5)).toFixed(1)}s
                </span>
                <strong>
                  {(
                    (selectedVideoItem.trimEnd ?? Math.min(30, selectedVideoItem.duration ?? 5)) -
                    (selectedVideoItem.trimStart ?? 0)
                  ).toFixed(1)}
                  s / 上限 60s
                </strong>
              </div>
              <div style={{ marginTop: 8 }}>
                <SliderRow
                  label="起點 Start"
                  value={selectedVideoItem.trimStart ?? 0}
                  min={0}
                  max={Math.max(0.5, (selectedVideoItem.duration ?? 5) - 0.5)}
                  step={0.1}
                  defaultVal={0}
                  onChange={(v) =>
                    updateVideoTrim(
                      selectedVideoItem.id,
                      v,
                      selectedVideoItem.trimEnd ?? Math.min(30, selectedVideoItem.duration ?? 5),
                    )
                  }
                />
              </div>
              <div style={{ marginTop: 6 }}>
                <SliderRow
                  label="終點 End"
                  value={selectedVideoItem.trimEnd ?? Math.min(30, selectedVideoItem.duration ?? 5)}
                  min={0.5}
                  max={Math.max(0.5, selectedVideoItem.duration ?? 5)}
                  step={0.1}
                  defaultVal={Math.min(30, selectedVideoItem.duration ?? 5)}
                  onChange={(v) =>
                    updateVideoTrim(
                      selectedVideoItem.id,
                      selectedVideoItem.trimStart ?? 0,
                      v,
                    )
                  }
                />
              </div>
            </div>
          )}

          {/* Smart Export (Instant JPG/PNG for Photos; Real-time 30fps MP4/WebM for Video Collages) */}
          <div className="collage-section collage-export-box">
            <span className="control-label">
              {hasVideo ? '動態影片匯出（本機錄製不上傳）' : '高畫質匯出（本機合成不上傳）'}
            </span>
            {hasVideo ? (
              <>
                {exportVideoDurationSec > 30 && (
                  <div className="collage-video-warn">
                    匯出將採等時長錄製（約 {Math.ceil(exportVideoDurationSec)} 秒），過程中請保持螢幕開啟、勿切換分頁。
                  </div>
                )}
                {videoExportProgress ? (
                  <div className="collage-video-progress-box">
                    <div className="collage-video-progress-head">
                      <span>正在錄製合成… {videoExportProgress.percent}%</span>
                      <span>剩餘約 {videoExportProgress.remainingSec} 秒</span>
                    </div>
                    <div className="collage-video-progress-track">
                      <div
                        className="collage-video-progress-fill"
                        style={{ width: `${videoExportProgress.percent}%` }}
                      />
                    </div>
                    <button
                      type="button"
                      className="btn-secondary collage-export-btn"
                      style={{ marginTop: 8 }}
                      onClick={handleCancelVideoExport}
                    >
                      取消錄製
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn-primary collage-export-btn"
                      onClick={() => void handleExportVideoCollage()}
                      disabled={items.length === 0 || exporting}
                    >
                      🎬 匯出動態拼貼影片（約 {exportVideoDurationSec.toFixed(1)} 秒）↓
                    </button>
                    <button
                      type="button"
                      className="btn-secondary collage-export-btn"
                      style={{ marginTop: 6 }}
                      onClick={() => void handleExportCollage()}
                      disabled={items.length === 0 || exporting}
                    >
                      匯出靜態封面 JPG
                    </button>
                  </>
                )}
              </>
            ) : (
              <>
                <div className="collage-pill-row" style={{ marginBottom: 10 }}>
                  <button
                    type="button"
                    className={`collage-pill ${exportFormat === 'image/jpeg' ? 'active' : ''}`}
                    onClick={() => setExportFormat('image/jpeg')}
                  >
                    JPG 95%
                  </button>
                  <button
                    type="button"
                    className={`collage-pill ${exportFormat === 'image/png' ? 'active' : ''}`}
                    onClick={() => setExportFormat('image/png')}
                  >
                    PNG 無損
                  </button>
                </div>
                <button
                  type="button"
                  className="btn-primary collage-export-btn"
                  onClick={() => void handleExportCollage()}
                  disabled={items.length === 0 || exporting}
                >
                  {exporting
                    ? '正在合成高畫質拼貼…'
                    : `匯出拼貼（${exportDims.width}×${exportDims.height}）↓`}
                </button>
                <p className="collage-export-note">
                  預估檔案大小：JPG 95% {estimateExportSizeLabel(exportDims.width, exportDims.height, 'image/jpeg')}
                  ／PNG 無損 {estimateExportSizeLabel(exportDims.width, exportDims.height, 'image/png')}；目前選擇
                  {exportFormat === 'image/png' ? ' PNG' : ' JPG'}（{exportSizeHint}）。
                </p>
                {exportNotice && (
                  <div className="collage-export-progress" role="status">
                    {exportNotice}
                  </div>
                )}
              </>
            )}
            <p className="collage-export-note">
              這裡匯出的是上方拼貼成品；要下載暗房單張修圖成品，請用頂部「下載暗房成品」。
            </p>
          </div>

          <div className="privacy-foot">
            所有拼貼合成與向量遮罩皆在瀏覽器本機運算完成，照片絕不上傳伺服器。
          </div>
        </div>
      </aside>

      {/* ==================== Mobile One-Screen Collage Dock (<= 960px) ==================== */}
      <div className="mobile-collage-dock">
        {/* Floating hint, empty-state darkroom sync button, or selected-cell zoom bar anchored cleanly above the dock */}
        <div className="mobile-collage-floating-bar" onPointerDown={(e) => e.stopPropagation()}>
          {items.length === 0 ? (
            <div className="collage-empty-float-bar">
              <span>點畫布 ＋ 加入素材</span>
              <button
                type="button"
                className="collage-empty-sync-btn"
                onClick={() => void onSyncFromDarkroom()}
              >
                帶入暗房目前照片
              </button>
            </div>
          ) : config.mode === 'grid' && swapSourceIndex !== null && items[swapSourceIndex] ? (() => {
              const targetIdx = swapSourceIndex;
              const cellItem = items[targetIdx];
              const curZoom = cellItem.mediaZoom ?? 1;
              const setZoom = (next: number) => {
                const clamped = Math.round(Math.max(0.5, Math.min(3, next)) * 100) / 100;
                onItemsChange((prev) =>
                  prev.map((it, idx) => (idx === targetIdx ? { ...it, mediaZoom: clamped } : it)),
                );
              };
              return (
                <div className="collage-cell-zoom-bar" role="toolbar" aria-label="框內素材縮放控制">
                  <span className="collage-cell-zoom-tag">第 {swapSourceIndex + 1} 格</span>
                  <button
                    type="button"
                    className="collage-cell-zoom-btn"
                    onClick={() => setZoom(curZoom - 0.15)}
                    disabled={curZoom <= 0.5}
                    aria-label="縮小框內畫面"
                  >
                    −
                  </button>
                  <input
                    type="range"
                    className="collage-cell-zoom-slider"
                    min={0.5}
                    max={3}
                    step={0.05}
                    value={curZoom}
                    aria-label="框內素材縮放比例"
                    onChange={(e) => setZoom(Number(e.target.value))}
                  />
                  <button
                    type="button"
                    className="collage-cell-zoom-btn"
                    onClick={() => setZoom(curZoom + 0.15)}
                    disabled={curZoom >= 3}
                    aria-label="放大框內畫面"
                  >
                    ＋
                  </button>
                  <button
                    type="button"
                    className="collage-cell-zoom-pct"
                    title="點擊重設為 100% 並置中"
                    onClick={() =>
                      onItemsChange((prev) =>
                        prev.map((it, idx) =>
                          idx === targetIdx ? { ...it, mediaZoom: 1, focusX: 0, focusY: 0 } : it,
                        ),
                      )
                    }
                  >
                    {Math.round(curZoom * 100)}%
                  </button>
                  <button
                    type="button"
                    className="collage-cell-zoom-close"
                    aria-label="取消選取此格"
                    onClick={() => setSwapSourceIndex(null)}
                  >
                    ×
                  </button>
                </div>
              );
            })() : (
              <div className="collage-stage-hint-mobile">
                {config.mode === 'grid'
                  ? '點一格選取，再點另一格互換 · 拖曳是微調焦點'
                  : '點造型小圖移動位置 · 雙指縮放畫布'}
              </div>
            )}
        </div>

        {/* Persistent Compact Mini Photo Strip (Always visible between canvas & tool dock) */}
        <div className="mobile-collage-mini-strip" aria-label="拼貼照片素材列">
          <span className="collage-mini-count" title="已加入拼貼的照片／影片數量">
            {items.length} 張
          </span>
          <MobileHScroll wrapClassName="flex-1" className="mobile-collage-photo-strip" ariaLabel="拼貼照片列表">
            {items.map((item, idx) => {
              const isBgPip =
                config.mode === 'shaped' && config.shapedStyle === 'pip' && idx === 0 && items.length > 1;
              const isVideo = item.mediaType === 'video';
              const clipSec = isVideo
                ? Math.max(0.5, (item.trimEnd ?? Math.min(30, item.duration ?? 5)) - (item.trimStart ?? 0))
                : 0;
              const isSelected =
                config.mode === 'shaped'
                  ? activeLayer?.id === item.id
                  : swapSourceIndex === idx || (isVideo && selectedId === item.id);
              return (
                <div
                  key={item.id}
                  className={`mobile-collage-photo-chip ${isSelected ? 'active' : ''}`}
                  onClick={() => {
                    setSelectedId(item.id);
                    if (isVideo) {
                      setMobileTab('layers');
                      setOverlaySubTab('video');
                    }
                    if (config.mode === 'shaped') {
                      return;
                    } else if (swapSourceIndex === null) {
                      setSwapSourceIndex(idx);
                      showToast(
                        isVideo
                          ? `已選取影片 #${idx + 1}，可裁剪秒數或點另一格互換`
                          : `已選取 #${idx + 1}，可點「＋ 造型框」套用或再點另一張互換順序`,
                        2000,
                      );
                    } else if (swapSourceIndex === idx) {
                      setSwapSourceIndex(null);
                    } else {
                      reorderItems(swapSourceIndex, idx);
                      setSwapSourceIndex(null);
                      showToast('已互換素材順序', 1500);
                    }
                  }}
                >
                  <CollageThumbCanvas canvas={item.canvas} />
                  <span className={`mobile-collage-photo-tag ${isVideo ? 'is-video' : ''}`}>
                    {isVideo ? `▶${formatDuration(clipSec)}` : isBgPip ? '主圖' : `#${idx + 1}`}
                  </span>
                  <button
                    type="button"
                    className="mobile-collage-photo-del"
                    aria-label="移除此素材"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      handleRemoveItem(item.id);
                    }}
                  >
                    ×
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              className="mobile-collage-mini-add"
              onClick={() => addInputRef.current?.click()}
              aria-label="加入新照片或影片"
            >
              ＋
            </button>
          </MobileHScroll>
          <button
            type="button"
            className="mobile-chip-btn mobile-collage-mini-sync"
            onClick={() => void onSyncFromDarkroom()}
            title="重新帶入暗房已修照"
          >
            ↻ 暗房
          </button>
        </div>

        <div className="mobile-tool-tray" role="tabpanel" aria-label="手機拼貼工具面板">
          {mobileTab === 'layout' && (
            <div className="mobile-collage-panel">
              <div className="mobile-subbar">
                <div className="mobile-collage-submode-compact" role="tablist" aria-label="拼貼子模式">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={config.mode === 'grid'}
                    className={`mobile-chip-btn ${config.mode === 'grid' ? 'active' : ''}`}
                    onClick={() => {
                      setSwapSourceIndex(null);
                      onConfigChange((prev) => ({ ...prev, mode: 'grid' }));
                    }}
                  >
                    ⊞ 網格
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={config.mode === 'shaped'}
                    className={`mobile-chip-btn ${config.mode === 'shaped' ? 'active' : ''}`}
                    onClick={() => {
                      setSwapSourceIndex(null);
                      onConfigChange((prev) => ({ ...prev, mode: 'shaped' }));
                    }}
                  >
                    ✦ 畫中畫
                  </button>
                </div>
                {config.mode === 'grid' ? (
                  <MobileHScroll wrapClassName="flex-1" className="mobile-subbar-scroll" ariaLabel="張數分類">
                    {GRID_LAYOUT_CATEGORIES.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        className={`mobile-chip-btn ${activeCountCat === cat.id ? 'active' : ''}`}
                        onClick={() => handleSelectCountCategory(cat.id)}
                      >
                        {cat.shortLabel}
                      </button>
                    ))}
                  </MobileHScroll>
                ) : (
                  <button
                    type="button"
                    className="mobile-chip-btn active"
                    onClick={handleRandomize}
                    disabled={items.length === 0}
                  >
                    🎲 隨機
                  </button>
                )}
              </div>

              {/* Aspect Ratio Pills (6 base ratios + ⇄ landscape/portrait toggle) */}
              <div className="mobile-subbar">
                <span className="mobile-export-label">比例</span>
                <MobileHScroll wrapClassName="flex-1" className="mobile-subbar-scroll" ariaLabel="畫布比例">
                  {COLLAGE_BASE_ASPECTS.map((base) => {
                    const isActive = getCollageBaseAspect(config.aspect) === base.id;
                    const displayLabel = isActive ? config.aspect : base.defaultAspect;
                    return (
                      <button
                        key={base.id}
                        type="button"
                        className={`mobile-chip-btn ${isActive ? 'active' : ''}`}
                        onClick={() =>
                          onConfigChange((prev) => ({
                            ...prev,
                            aspect: isActive ? swapCollageAspect(prev.aspect) : base.defaultAspect,
                          }))
                        }
                      >
                        {displayLabel}
                      </button>
                    );
                  })}
                </MobileHScroll>
                <button
                  type="button"
                  className="mobile-chip-btn mobile-aspect-swap-btn"
                  disabled={config.aspect === '1:1'}
                  onClick={() =>
                    onConfigChange((prev) => ({
                      ...prev,
                      aspect: swapCollageAspect(prev.aspect),
                    }))
                  }
                  aria-label="切換直橫比例"
                >
                  ⇄ 直橫
                </button>
              </div>

              {config.mode === 'grid' ? (
                <>
                  <MobileHScroll className="mobile-collage-layout-strip" ariaLabel="網格版型">
                    {filteredGridLayouts.map((layout) => (
                      <button
                        key={layout.id}
                        type="button"
                        className={`mobile-collage-layout-btn ${config.gridLayoutId === layout.id ? 'active' : ''}`}
                        onClick={() => {
                          setSwapSourceIndex(null);
                          onConfigChange((prev) => ({ ...prev, gridLayoutId: layout.id }));
                        }}
                      >
                        <LayoutMiniSvg layout={layout} itemCount={items.length} />
                        <span>
                          {layout.id === 'auto-grid' && items.length > 0
                            ? `自動（${items.length}張）`
                            : layout.label}
                        </span>
                      </button>
                    ))}
                  </MobileHScroll>
                  {missingSlotCount > 0 && (
                    <div className="collage-warn-box compact" role="status">
                      <strong>還缺 {missingSlotCount} 張照片，空的格子會留白，不會複製同一張照片。</strong>
                      <div className="collage-warn-actions">
                        <button type="button" className="collage-pill active" onClick={() => addInputRef.current?.click()}>
                          ＋ 加入照片
                        </button>
                        {onAddSamplePhotos && (
                          <button type="button" className="collage-pill" onClick={() => void onAddSamplePhotos()}>
                            ＋ 範例照片
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="mobile-subbar">
                  <button
                    type="button"
                    className={`mobile-chip-btn flex-1 ${config.shapedStyle === 'pip' ? 'active' : ''}`}
                    onClick={() => onConfigChange((p) => ({ ...p, shapedStyle: 'pip' }))}
                  >
                    主圖滿版 ＋ 造型小圖
                  </button>
                  <button
                    type="button"
                    className={`mobile-chip-btn flex-1 ${config.shapedStyle === 'freeform' ? 'active' : ''}`}
                    onClick={() => onConfigChange((p) => ({ ...p, shapedStyle: 'freeform' }))}
                  >
                    多張造型自由疊放
                  </button>
                </div>
              )}
              {config.mode === 'shaped' && config.shapedStyle === 'pip' && (
                <p className="collage-slider-note">
                  {pipInset.isSameAsHero
                    ? '畫中畫小圖目前和主圖是同一張照片，加入第二張照片後小圖就會換成第二張。'
                    : '畫中畫小圖是第二張照片，主圖是第一張。'}
                </p>
              )}
            </div>
          )}

          {mobileTab === 'layers' && (
            <div className="mobile-collage-panel">
              {/* Row 1: Sub-tab Switcher (造型框 ｜ 貼紙 [｜ 底層造型]) + Quick Add/Delete */}
              <div className="mobile-subbar">
                <div className="mobile-collage-submode-compact">
                  {config.mode === 'shaped' && (
                    <button
                      type="button"
                      className={`mobile-chip-btn ${overlaySubTab === 'shaped-base' ? 'active' : ''}`}
                      onClick={() => setOverlaySubTab('shaped-base')}
                    >
                      ✦ 底層
                    </button>
                  )}
                  <button
                    type="button"
                    className={`mobile-chip-btn ${overlaySubTab === 'pip' ? 'active' : ''}`}
                    onClick={() => setOverlaySubTab('pip')}
                  >
                    🖼 造型框
                  </button>
                  <button
                    type="button"
                    className={`mobile-chip-btn ${overlaySubTab === 'sticker' ? 'active' : ''}`}
                    onClick={() => setOverlaySubTab('sticker')}
                  >
                    ✨ 貼紙
                  </button>
                  {hasVideo && (
                    <button
                      type="button"
                      className={`mobile-chip-btn ${overlaySubTab === 'video' ? 'active' : ''}`}
                      onClick={() => setOverlaySubTab('video')}
                    >
                      🎬 影片
                    </button>
                  )}
                </div>
                <div className="flex-1" />
                {overlaySubTab === 'video' && selectedVideoItem && (
                  <button
                    type="button"
                    className={`mobile-chip-btn ${!selectedVideoItem.muted ? 'active' : ''}`}
                    onClick={() => toggleVideoMute(selectedVideoItem.id)}
                  >
                    {selectedVideoItem.muted ? '🔇 靜音' : '🔊 原聲'}
                  </button>
                )}
                {overlaySubTab === 'pip' && (
                  <>
                    <button
                      type="button"
                      className="mobile-chip-btn active"
                      onClick={() => handleAddPipOverlay()}
                      disabled={items.length === 0}
                    >
                      ＋ 造型框
                    </button>
                    <button
                      type="button"
                      className="mobile-chip-btn"
                      onClick={() => pipFileInputRef.current?.click()}
                    >
                      ＋ 選圖
                    </button>
                  </>
                )}
                {selectedOverlay && overlaySubTab !== 'shaped-base' && overlaySubTab !== 'video' && (
                  <>
                    {overlays.length > 1 && overlays[overlays.length - 1]?.id !== selectedOverlay.id && (
                      <button
                        type="button"
                        className="mobile-chip-btn"
                        onClick={() => bringOverlayToFront(selectedOverlay.id)}
                      >
                        ↑ 置頂
                      </button>
                    )}
                    <button
                      type="button"
                      className="mobile-chip-btn danger"
                      onClick={() => handleDeleteOverlay(selectedOverlay.id)}
                    >
                      刪除
                    </button>
                  </>
                )}
              </div>

              {/* Row 2 by active sub-tab (Size/Rotation handled directly via On-Canvas Transform Handles!) */}
              {overlaySubTab === 'video' && selectedVideoItem ? (
                <div className="mobile-video-trim-panel">
                  <SliderRow
                    label="起點 Start"
                    value={selectedVideoItem.trimStart ?? 0}
                    min={0}
                    max={Math.max(0.5, (selectedVideoItem.duration ?? 5) - 0.5)}
                    step={0.1}
                    defaultVal={0}
                    onChange={(v) =>
                      updateVideoTrim(
                        selectedVideoItem.id,
                        v,
                        selectedVideoItem.trimEnd ?? Math.min(30, selectedVideoItem.duration ?? 5),
                      )
                    }
                  />
                  <SliderRow
                    label="終點 End"
                    value={selectedVideoItem.trimEnd ?? Math.min(30, selectedVideoItem.duration ?? 5)}
                    min={0.5}
                    max={Math.max(0.5, selectedVideoItem.duration ?? 5)}
                    step={0.1}
                    defaultVal={Math.min(30, selectedVideoItem.duration ?? 5)}
                    onChange={(v) =>
                      updateVideoTrim(
                        selectedVideoItem.id,
                        selectedVideoItem.trimStart ?? 0,
                        v,
                      )
                    }
                  />
                </div>
              ) : overlaySubTab === 'shaped-base' && config.mode === 'shaped' && activeLayer ? (
                <>
                  <div className="mobile-subbar">
                    <MobileHScroll wrapClassName="flex-1" className="mobile-subbar-scroll" ariaLabel="造型遮罩">
                      {COLLAGE_SHAPES.map((sh) => (
                        <button
                          key={sh.id}
                          type="button"
                          className={`mobile-chip-btn ${activeLayer.shape === sh.id ? 'active' : ''}`}
                          onClick={() => updateActiveLayer({ shape: sh.id as CollageShapeId })}
                        >
                          <span>{sh.icon}</span>
                          <span>{sh.label}</span>
                        </button>
                      ))}
                    </MobileHScroll>
                    <button
                      type="button"
                      className={`mobile-chip-btn ${config.strokeEnabled ? 'active' : ''}`}
                      onClick={() => onConfigChange((p) => ({ ...p, strokeEnabled: !p.strokeEnabled }))}
                    >
                      {config.strokeEnabled ? '● 白邊' : '○ 白邊'}
                    </button>
                    <button type="button" className="mobile-chip-btn" onClick={() => moveActiveLayerZ(1)} aria-label="移至上層">
                      ↑
                    </button>
                  </div>
                  {config.strokeEnabled && (
                    <CameraDial
                      label="白邊粗細"
                      value={config.strokeWidth}
                      min={2}
                      max={24}
                      defaultValue={9}
                      onChange={(v) => onConfigChange((p) => ({ ...p, strokeWidth: v }))}
                    />
                  )}
                </>
              ) : overlaySubTab === 'sticker' ? (
                <MobileHScroll className="mobile-sticker-strip" ariaLabel="裝飾貼紙">
                  {COLLAGE_STICKERS.map((stk) => (
                    <button
                      key={stk.id}
                      type="button"
                      className="mobile-sticker-btn"
                      onClick={() => handleAddStickerOverlay(stk.id)}
                    >
                      <StickerThumbCanvas stickerId={stk.id} />
                      <span>{stk.label}</span>
                    </button>
                  ))}
                </MobileHScroll>
              ) : selectedOverlay && selectedOverlay.kind === 'pip' ? (
                <>
                  <div className="mobile-subbar">
                    <MobileHScroll wrapClassName="flex-1" className="mobile-subbar-scroll" ariaLabel="造型框形狀">
                      {COLLAGE_SHAPES.map((sh) => (
                        <button
                          key={sh.id}
                          type="button"
                          className={`mobile-chip-btn ${selectedOverlay.shape === sh.id ? 'active' : ''}`}
                          onClick={() => updateSelectedOverlay({ shape: sh.id })}
                        >
                          <span>{sh.icon}</span>
                          <span>{sh.label}</span>
                        </button>
                      ))}
                    </MobileHScroll>
                    <button
                      type="button"
                      className={`mobile-chip-btn ${selectedOverlay.strokeEnabled ? 'active' : ''}`}
                      onClick={() => updateSelectedOverlay({ strokeEnabled: !selectedOverlay.strokeEnabled })}
                    >
                      {selectedOverlay.strokeEnabled ? '● 白邊' : '○ 白邊'}
                    </button>
                  </div>
                  {selectedOverlay.strokeEnabled && (
                    <CameraDial
                      label="白邊粗細"
                      value={selectedOverlay.strokeWidth}
                      min={2}
                      max={24}
                      defaultValue={9}
                      onChange={(v) => updateSelectedOverlay({ strokeWidth: v })}
                    />
                  )}
                </>
              ) : (
                <div className="mobile-overlay-empty-hint">
                  點上方「＋ 造型框」或「＋ 選圖」加入後，可直接在畫布拖曳右上角 ⤢ 縮放旋轉、左上角 × 刪除
                </div>
              )}
            </div>
          )}

          {mobileTab === 'style' && (
            <div className="mobile-collage-panel">
              {/* Row 1: Background Swatches */}
              <div className="mobile-subbar">
                <MobileHScroll wrapClassName="flex-1" className="mobile-collage-swatch-strip" ariaLabel="背景色盤">
                  {COLLAGE_BG_SWATCHES.map((sw) => (
                    <button
                      key={sw.id}
                      type="button"
                      className={`mobile-collage-swatch ${config.bgColor === sw.color ? 'active' : ''}`}
                      style={{ backgroundColor: sw.color }}
                      title={sw.label}
                      aria-label={sw.label}
                      onClick={() => onConfigChange((prev) => ({ ...prev, bgColor: sw.color }))}
                    />
                  ))}
                </MobileHScroll>
              </div>

              {/* Row 2: 3-Circle Param Switcher (Padding / Gap / Radius) + Wider CameraDial */}
              <div className="mobile-collage-dial-row">
                <div className="mobile-collage-mini-circles">
                  {(
                    [
                      { id: 'padding', label: '外邊距', modified: config.padding !== 28 },
                      { id: 'gap', label: '格間距', modified: config.gap !== 18 },
                      { id: 'radius', label: '圓角', modified: config.radius !== 10 },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`mobile-circle-btn compact ${mobileStyleDial === p.id ? 'active' : ''}`}
                      onClick={() => setMobileStyleDial(p.id)}
                    >
                      <span className="mobile-circle-icon">
                        {p.id === 'padding' && (
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                            <rect x="3.5" y="3.5" width="17" height="17" rx="2" />
                            <rect x="7.5" y="7.5" width="9" height="9" rx="1" />
                          </svg>
                        )}
                        {p.id === 'gap' && (
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                            <rect x="4" y="4" width="6.5" height="16" rx="1.2" />
                            <rect x="13.5" y="4" width="6.5" height="16" rx="1.2" />
                          </svg>
                        )}
                        {p.id === 'radius' && (
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                            <path d="M5 19V11a6 6 0 0 1 6-6h8" />
                          </svg>
                        )}
                        {p.modified && <i className="mobile-circle-dot" />}
                      </span>
                      <span className="mobile-circle-label">{p.label}</span>
                    </button>
                  ))}
                </div>
                <div className="flex-1 min-w-0">
                  {mobileStyleDial === 'padding' && (
                    <CameraDial
                      label="外邊距"
                      value={config.padding}
                      min={0}
                      max={80}
                      defaultValue={28}
                      onChange={(v) => onConfigChange((p) => ({ ...p, padding: v }))}
                    />
                  )}
                  {mobileStyleDial === 'gap' && (
                    <CameraDial
                      label="格間距"
                      value={config.gap}
                      min={0}
                      max={60}
                      defaultValue={18}
                      disabled={!gapEffective}
                      onChange={(v) => onConfigChange((p) => ({ ...p, gap: v }))}
                    />
                  )}
                  {mobileStyleDial === 'radius' && (
                    <CameraDial
                      label="圓角"
                      value={config.radius}
                      min={0}
                      max={60}
                      defaultValue={10}
                      onChange={(v) => onConfigChange((p) => ({ ...p, radius: v }))}
                    />
                  )}
                </div>
              </div>
              {!gapEffective && (
                <p className="collage-slider-note">只有 2 格以上的版型才有格間距；目前是單格版型，格間距調了也不會有變化。</p>
              )}
            </div>
          )}

          {mobileTab === 'export' && (
            <div className="mobile-export-panel">
              {hasVideo ? (
                <>
                  {exportVideoDurationSec > 30 && (
                    <div className="collage-video-warn compact">
                      匯出將採等時長錄製（約 {Math.ceil(exportVideoDurationSec)} 秒），請保持螢幕開啟、勿切換分頁
                    </div>
                  )}
                  {videoExportProgress ? (
                    <div className="collage-video-progress-box">
                      <div className="collage-video-progress-head">
                        <span>正在錄製… {videoExportProgress.percent}%</span>
                        <span>剩餘 {videoExportProgress.remainingSec} 秒</span>
                      </div>
                      <div className="collage-video-progress-track">
                        <div
                          className="collage-video-progress-fill"
                          style={{ width: `${videoExportProgress.percent}%` }}
                        />
                      </div>
                      <button
                        type="button"
                        className="btn-secondary mobile-export-primary"
                        style={{ width: '100%', marginTop: 6 }}
                        onClick={handleCancelVideoExport}
                      >
                        取消錄製
                      </button>
                    </div>
                  ) : (
                    <div className="mobile-video-export-actions">
                      <button
                        type="button"
                        className="btn-primary mobile-export-primary flex-1"
                        onClick={() => void handleExportVideoCollage()}
                        disabled={items.length === 0 || exporting}
                      >
                        🎬 匯出動態影片（約 {exportVideoDurationSec.toFixed(1)} 秒）
                      </button>
                      <button
                        type="button"
                        className="btn-secondary mobile-export-primary"
                        onClick={() => void handleExportCollage()}
                        disabled={items.length === 0 || exporting}
                      >
                        封面 JPG
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="mobile-export-row">
                    <span className="mobile-export-label">輸出格式</span>
                    <div className="mobile-export-formats">
                      <button
                        type="button"
                        className={`mobile-chip-btn ${exportFormat === 'image/jpeg' ? 'active' : ''}`}
                        onClick={() => setExportFormat('image/jpeg')}
                      >
                        JPG 95%
                      </button>
                      <button
                        type="button"
                        className={`mobile-chip-btn ${exportFormat === 'image/png' ? 'active' : ''}`}
                        onClick={() => setExportFormat('image/png')}
                      >
                        PNG 無損
                      </button>
                    </div>
                    <span className="mobile-export-label">
                      {exportDims.width}×{exportDims.height}px
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn-primary mobile-export-primary"
                    style={{ width: '100%' }}
                    onClick={() => void handleExportCollage()}
                    disabled={items.length === 0 || exporting}
                  >
                    {exporting
                      ? '正在合成高畫質拼貼…'
                      : `匯出高畫質拼貼（${exportFormat === 'image/png' ? 'PNG' : 'JPG'}）↓`}
                  </button>
                  <p className="collage-export-note">
                    預估大小：JPG {estimateExportSizeLabel(exportDims.width, exportDims.height, 'image/jpeg')}／PNG{' '}
                    {estimateExportSizeLabel(exportDims.width, exportDims.height, 'image/png')}。這裡匯出的是拼貼成品，暗房單張請用頂部「下載暗房成品」。
                  </p>
                  {exportNotice && (
                    <div className="collage-export-progress" role="status">
                      {exportNotice}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* Fixed Bottom 4-Tab Collage Nav */}
        <nav className="mobile-bottom-nav collage-4-tabs" role="tablist" aria-label="拼貼主功能切換列">
          {(
            [
              { id: 'layout', label: '版型' },
              { id: 'layers', label: '圖層造型' },
              { id: 'style', label: '邊框底色' },
              { id: 'export', label: '匯出' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={mobileTab === t.id}
              className={`mobile-nav-btn ${mobileTab === t.id ? 'active' : ''}`}
              onClick={() => setMobileTab(t.id)}
            >
              <span className="mobile-nav-icon" aria-hidden="true">
                {t.id === 'layout' && (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
                    <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
                    <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
                    <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
                  </svg>
                )}
                {t.id === 'layers' && (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
                    <path d="M12 3.5 3.5 8.5 12 13.5 20.5 8.5 12 3.5Z" />
                    <path d="M3.5 13 12 18l8.5-5" />
                  </svg>
                )}
                {t.id === 'style' && (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <circle cx="12" cy="12" r="8.5" />
                    <circle cx="9.5" cy="9.5" r="1.2" fill="currentColor" stroke="none" />
                    <circle cx="14.5" cy="9.5" r="1.2" fill="currentColor" stroke="none" />
                    <circle cx="9.5" cy="14.5" r="1.2" fill="currentColor" stroke="none" />
                  </svg>
                )}
                {t.id === 'export' && (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 4v11M8 11l4 4 4-4" />
                    <path d="M5 17.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-1.5" />
                  </svg>
                )}
              </span>
              <span className="mobile-nav-label">{t.label}</span>
            </button>
          ))}
        </nav>
      </div>
    </div>
  );
}

function CollageThumbCanvas({ canvas }: { canvas: HTMLCanvasElement }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.width = 112;
    el.height = 84;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const scale = Math.max(el.width / Math.max(1, canvas.width), el.height / Math.max(1, canvas.height));
    const dw = canvas.width * scale;
    const dh = canvas.height * scale;
    ctx.drawImage(canvas, (el.width - dw) * 0.5, (el.height - dh) * 0.5, dw, dh);
  }, [canvas]);
  return <canvas ref={ref} className="collage-thumb-canvas" />;
}

function StickerThumbCanvas({ stickerId }: { stickerId: CollageStickerId }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.width = 64;
    el.height = 64;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, 64, 64);
    ctx.save();
    ctx.translate(32, 32);
    drawVectorSticker(ctx, stickerId, 24);
    ctx.restore();
  }, [stickerId]);
  return <canvas ref={ref} className="collage-sticker-canvas" />;
}
