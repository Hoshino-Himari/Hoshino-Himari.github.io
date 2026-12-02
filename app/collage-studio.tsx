'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import CameraDial from './CameraDial';
import { MobileHScroll } from './MobileDialDock';
import {
  COLLAGE_BASE_ASPECTS,
  COLLAGE_BG_SWATCHES,
  COLLAGE_SHAPES,
  FILM_FRAME_ASPECTS,
  GRID_LAYOUTS,
  createNewFilmStrip,
  ensureFilmStrips,
  getCollageBaseAspect,
  getCollageDimensions,
  hitTestFilmStrip,
  hitTestGridCell,
  hitTestShapedLayer,
  randomizeFilmStrips,
  randomizeShapedCollage,
  renderCollageCanvas,
  swapCollageAspect,
  type CollageConfig,
  type CollageItem,
  type CollageShapeId,
  type FilmStripObj,
  type GridLayoutSpec,
} from './collage-engine';
import { canvasToBlob, saveImageBlobsToDevice } from './webgl-renderer';

type MobileCollageTab = 'layout' | 'layers' | 'style' | 'export';
type MobileLayerDialKey = 'size' | 'rotation';
type MobileStripDialKey = 'rotation' | 'scale';
type MobileStyleDialKey = 'padding' | 'gap' | 'radius' | 'strokeWidth';

type CollageStudioProps = {
  items: CollageItem[];
  config: CollageConfig;
  onItemsChange: React.Dispatch<React.SetStateAction<CollageItem[]>>;
  onConfigChange: React.Dispatch<React.SetStateAction<CollageConfig>>;
  onAddFiles: (files: FileList | File[]) => Promise<void>;
  onSyncFromDarkroom: () => Promise<void>;
  showToast: (msg: string, ms?: number) => void;
};

type DragState =
  | { kind: 'grid-focus'; itemIndex: number; cellIndex: number; startX: number; startY: number; origFx: number; origFy: number; moved: boolean }
  | { kind: 'shaped-move'; itemId: string; startX: number; startY: number; origX: number; origY: number; moved: boolean }
  | { kind: 'strip-move'; stripId: string; startX: number; startY: number; origX: number; origY: number; moved: boolean }
  | { kind: 'pip-bg-focus'; startX: number; startY: number; origFx: number; origFy: number; moved: boolean };

function LayoutMiniSvg({ layout }: { layout: GridLayoutSpec }) {
  return (
    <svg viewBox="0 0 36 36" className="collage-layout-svg" aria-hidden="true">
      {layout.cells.map((c, idx) => (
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
  onItemsChange,
  onConfigChange,
  onAddFiles,
  onSyncFromDarkroom,
  showToast,
}: CollageStudioProps) {
  const collageStageRef = useRef<HTMLDivElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const addInputRef = useRef<HTMLInputElement | null>(null);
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
  const layerDragRef = useRef<{ id: string; startX: number; moved: boolean } | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedStripId, setSelectedStripId] = useState<string | null>(null);
  const [swapSourceIndex, setSwapSourceIndex] = useState<number | null>(null);
  const [exportFormat, setExportFormat] = useState<'image/jpeg' | 'image/png'>('image/jpeg');
  const [exporting, setExporting] = useState(false);
  const [collageZoom, setCollageZoom] = useState(1);
  const [collagePan, setCollagePan] = useState({ x: 0, y: 0 });
  const [collagePanning, setCollagePanning] = useState(false);
  const [collagePinching, setCollagePinching] = useState(false);
  const [draggingLayerId, setDraggingLayerId] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<MobileCollageTab>('layout');
  const [mobileLayerDial, setMobileLayerDial] = useState<MobileLayerDialKey>('size');
  const [mobileStripDial, setMobileStripDial] = useState<MobileStripDialKey>('rotation');
  const [mobileStyleDial, setMobileStyleDial] = useState<MobileStyleDialKey>('padding');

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
        const nextPan = {
          x: mx - cx - (p.midX0 - cx - p.panX0) * ratio,
          y: my - cy - (p.midY0 - cy - p.panY0) * ratio,
        };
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
    if ((e.target as HTMLElement).closest('.collage-zoom-bar, .collage-empty')) return;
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
    setCollagePan({
      x: p.origX + (e.clientX - p.startX),
      y: p.origY + (e.clientY - p.startY),
    });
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

  // Resolve active shaped layer (defaults to top-most overlay item)
  const overlayItems =
    config.mode === 'shaped' && config.shapedStyle === 'pip'
      ? items.length > 1
        ? items.slice(1)
        : items
      : items;

  const activeLayer =
    overlayItems.find((it) => it.id === selectedId) ??
    (overlayItems.length > 0 ? overlayItems[overlayItems.length - 1] : null);

  // Resolve 35mm film strips & active strip (pure deterministic fallback if uninitialized)
  const filmStrips = useMemo(
    () => ensureFilmStrips(config.filmStrips, items),
    [config.filmStrips, items],
  );
  const activeStrip =
    filmStrips.find((s) => s.id === selectedStripId) ??
    (filmStrips.length > 0 ? filmStrips[0] : null);

  const mutateFilmStrips = (updater: (strips: FilmStripObj[]) => FilmStripObj[]) => {
    onConfigChange((prev) => {
      const base = ensureFilmStrips(prev.filmStrips, items);
      return { ...prev, filmStrips: updater(base) };
    });
  };

  const updateActiveStrip = (patch: Partial<FilmStripObj>) => {
    if (!activeStrip) return;
    const targetId = activeStrip.id;
    mutateFilmStrips((strips) =>
      strips.map((s) => (s.id === targetId ? { ...s, ...patch } : s)),
    );
  };

  const handleAddFilmStrip = () => {
    if (filmStrips.length >= 4) {
      showToast('最多可同時放置 4 排底片條', 1800);
      return;
    }
    const created = createNewFilmStrip(filmStrips, items);
    mutateFilmStrips((strips) => [...strips, created]);
    setSelectedStripId(created.id);
    showToast(`已新增第 ${filmStrips.length + 1} 排底片`, 1500);
  };

  const handleRemoveActiveStrip = () => {
    if (!activeStrip || filmStrips.length <= 1) {
      showToast('至少需保留 1 排底片條', 1600);
      return;
    }
    const targetId = activeStrip.id;
    const remaining = filmStrips.filter((s) => s.id !== targetId);
    mutateFilmStrips((strips) => strips.filter((s) => s.id !== targetId));
    setSelectedStripId(remaining[0]?.id ?? null);
    showToast('已刪除此排底片', 1500);
  };

  const handleChangeStripFrameCount = (delta: -1 | 1) => {
    if (!activeStrip) return;
    const nextCount = Math.max(2, Math.min(6, activeStrip.frameCount + delta));
    if (nextCount === activeStrip.frameCount) return;
    const nextIds = [...activeStrip.itemIds];
    while (nextIds.length < nextCount && items.length > 0) {
      nextIds.push(items[nextIds.length % items.length].id);
    }
    updateActiveStrip({
      frameCount: nextCount,
      itemIds: nextIds.slice(0, nextCount),
    });
  };

  const handleCycleSlotPhoto = (slotIdx: number) => {
    if (!activeStrip || items.length < 2) return;
    const nextIds = [...activeStrip.itemIds];
    while (nextIds.length < activeStrip.frameCount) {
      nextIds.push(items[nextIds.length % items.length].id);
    }
    const curId = nextIds[slotIdx];
    const curItemIdx = items.findIndex((it) => it.id === curId);
    const nextItem = items[(curItemIdx + 1) % items.length];
    nextIds[slotIdx] = nextItem.id;
    updateActiveStrip({ itemIds: nextIds });
  };

  const handleRemoveSlotFromStrip = (slotIdx: number) => {
    if (!activeStrip || activeStrip.frameCount <= 2) {
      showToast('每排至少保留 2 格照片', 1500);
      return;
    }
    const nextIds = [...activeStrip.itemIds];
    while (nextIds.length < activeStrip.frameCount && items.length > 0) {
      nextIds.push(items[nextIds.length % items.length].id);
    }
    nextIds.splice(slotIdx, 1);
    updateActiveStrip({
      frameCount: Math.max(2, activeStrip.frameCount - 1),
      itemIds: nextIds,
    });
  };

  const handleRandomizeFilmStrips = () => {
    if (items.length === 0) return;
    mutateFilmStrips((strips) => randomizeFilmStrips(strips));
    showToast('已隨機交錯排列底片條 🎲', 1600);
  };

  // Render live preview canvas whenever items, config, selection, or swap state changes
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    renderCollageCanvas(canvas, items, config, 1440, {
      selectedId: config.mode === 'shaped' ? activeLayer?.id ?? null : null,
      selectedStripId: config.mode === 'contact' ? activeStrip?.id ?? null : null,
      swapSourceIndex: config.mode === 'grid' ? swapSourceIndex : null,
      showGuides: true,
    });
  }, [items, config, activeLayer?.id, activeStrip?.id, swapSourceIndex]);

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
    if (items.length === 0 || collagePinchRef.current) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const { nx, ny } = getNormPos(e);

    if (config.mode === 'contact') {
      const hit = hitTestFilmStrip(nx, ny, canvas.width, canvas.height, items, config);
      if (!hit) return; // Miss -> bubble to stage to pan the entire collage
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      setSelectedStripId(hit.stripId);
      const target = filmStrips.find((s) => s.id === hit.stripId);
      if (!target) return;
      dragRef.current = {
        kind: 'strip-move',
        stripId: hit.stripId,
        startX: e.clientX,
        startY: e.clientY,
        origX: target.x,
        origY: target.y,
        moved: false,
      };
      return;
    }

    if (config.mode === 'grid') {
      const cellIdx = hitTestGridCell(nx, ny, canvas.width, canvas.height, config);
      if (cellIdx < 0) return; // Miss (padding/gap) -> bubble to stage to pan entire collage
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      const itemIdx = cellIdx % items.length;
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
    } else if (config.shapedStyle === 'pip' && items[0] && collageZoomRef.current <= 1) {
      // In PiP mode at 100%, dragging inside the hero photo rect adjusts hero focus; outside pans entire collage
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
    // Otherwise (empty background / freeform empty space / zoomed PiP background): bubble to stage pan
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (collagePinchRef.current) return;
    const st = dragRef.current;
    if (!st) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    if (!st.moved && Math.hypot(dx, dy) > 4) {
      st.moved = true;
    }
    if (!st.moved) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = 1 / Math.max(120, rect.width);
    const scaleY = 1 / Math.max(120, rect.height);

    if (st.kind === 'grid-focus') {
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
    } else if (st.kind === 'strip-move') {
      const nextX = Math.max(0.05, Math.min(0.95, st.origX + dx * scaleX));
      const nextY = Math.max(0.05, Math.min(0.95, st.origY + dy * scaleY));
      mutateFilmStrips((strips) =>
        strips.map((s) => (s.id === st.stripId ? { ...s, x: nextX, y: nextY } : s)),
      );
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = dragRef.current;
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (!st) return;

    // In Grid mode, a quick click without dragging selects/swaps two cells
    if (st.kind === 'grid-focus' && !st.moved) {
      if (swapSourceIndex === null) {
        setSwapSourceIndex(st.cellIndex);
        showToast(`已選取第 ${st.cellIndex + 1} 格，再點另一格即可互換位置`, 2200);
      } else if (swapSourceIndex === st.cellIndex) {
        setSwapSourceIndex(null);
      } else {
        const idxA = swapSourceIndex % items.length;
        const idxB = st.cellIndex % items.length;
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

  const moveItemOrder = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    onItemsChange((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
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

  const handleRemoveItem = (id: string) => {
    onItemsChange((prev) => prev.filter((it) => it.id !== id));
    if (selectedId === id) setSelectedId(null);
    setSwapSourceIndex(null);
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
    try {
      const exportCanvas = document.createElement('canvas');
      // High-resolution export: long edge = 2400px (zero guide lines)
      renderCollageCanvas(exportCanvas, items, config, 2400, { showGuides: false });
      const blob = await canvasToBlob(exportCanvas, exportFormat, 0.95);
      const ext = exportFormat === 'image/png' ? 'png' : 'jpg';
      const filename = `filterroom_collage_${config.aspect.replace(':', 'x')}.${ext}`;
      const res = await saveImageBlobsToDevice([{ blob, filename }]);
      if (res === 'shared') {
        showToast('已開啟系統分享，點「儲存影像」即可存入相簿');
      } else if (res === 'downloaded') {
        showToast(`已匯出高畫質拼貼（${exportCanvas.width}×${exportCanvas.height} ${ext.toUpperCase()}）`);
      }
    } catch {
      showToast('拼貼匯出失敗，請再試一次', 4000);
    } finally {
      setExporting(false);
    }
  };

  const exportDims = getCollageDimensions(config.aspect, 2400);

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
          {items.length > 0 ? (
            <>
              <div className="stage-badge top-left">
                {config.mode === 'grid'
                  ? '經典網格拼貼'
                  : config.mode === 'contact'
                    ? `35mm 自由底片條 · ${config.filmFrameAspect ?? '3:2'}`
                    : '造型畫中畫拼貼'}{' '}
                · {config.aspect}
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
                  onPointerDown={handleCanvasPointerDown}
                  onPointerMove={handleCanvasPointerMove}
                  onPointerUp={handleCanvasPointerUp}
                  onPointerCancel={handleCanvasPointerUp}
                />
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
              <div className="collage-stage-hint">
                {config.mode === 'contact'
                  ? '點底片條可拖曳移動 · 點空白處可移動整體 · 雙指縮放畫布'
                  : config.mode === 'grid'
                    ? swapSourceIndex !== null
                      ? `已選第 ${swapSourceIndex + 1} 格 · 點另一格互換位置`
                      : '點格內照片微調焦點 · 點框外移動整體 · 雙指縮放畫布'
                    : '點造型小圖移動位置 · 點空白處移動整體 · 雙指縮放畫布'}
              </div>
            </>
          ) : (
            <div className="collage-empty">
              <p>尚未加入拼貼照片</p>
              <div className="collage-empty-actions">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => addInputRef.current?.click()}
                >
                  ＋ 加入照片
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => void onSyncFromDarkroom()}
                >
                  帶入暗房目前照片
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Collage Photo Tray */}
        <div className="collage-tray" aria-label="拼貼照片列表">
          <input
            ref={addInputRef}
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                void onAddFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />
          <div className="collage-tray-head">
            <span>拼貼素材（{items.length} 張）</span>
            <div className="collage-tray-actions">
              <button
                type="button"
                className="batch-mini-btn accent"
                onClick={() => addInputRef.current?.click()}
              >
                ＋ 加入照片
              </button>
              <button
                type="button"
                className="batch-mini-btn"
                onClick={() => void onSyncFromDarkroom()}
                title="重新從暗房帶入最新調色後的已勾選照片"
              >
                ↻ 重新帶入暗房已修照
              </button>
            </div>
          </div>
          <div className="collage-tray-strip">
            {items.map((item, idx) => {
              const isBgPip = config.mode === 'shaped' && config.shapedStyle === 'pip' && idx === 0 && items.length > 1;
              const isSelected = config.mode === 'shaped' && activeLayer?.id === item.id;
              return (
                <div
                  key={item.id}
                  className={`collage-thumb-card ${isSelected ? 'active' : ''}`}
                  onClick={() => {
                    if (config.mode === 'shaped') setSelectedId(item.id);
                  }}
                >
                  <CollageThumbCanvas canvas={item.canvas} />
                  <span className="collage-thumb-idx">
                    {isBgPip ? '主圖' : `#${idx + 1}`}
                  </span>
                  <div className="collage-thumb-controls">
                    <button
                      type="button"
                      className="collage-thumb-btn"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        moveItemOrder(idx, -1);
                      }}
                      disabled={idx === 0}
                      title="往前移"
                      aria-label="往前移"
                    >
                      ‹
                    </button>
                    <button
                      type="button"
                      className="collage-thumb-btn"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        moveItemOrder(idx, 1);
                      }}
                      disabled={idx === items.length - 1}
                      title="往後移"
                      aria-label="往後移"
                    >
                      ›
                    </button>
                    <button
                      type="button"
                      className="collage-thumb-btn danger"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        handleRemoveItem(item.id);
                      }}
                      title="移除此張"
                      aria-label="移除此張"
                    >
                      ×
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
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
          <button
            type="button"
            role="tab"
            aria-selected={config.mode === 'contact'}
            className={`insp-tab ${config.mode === 'contact' ? 'active' : ''}`}
            onClick={() => {
              setSwapSourceIndex(null);
              onConfigChange((prev) => ({ ...prev, mode: 'contact' }));
            }}
          >
            🎞️ 底片條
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
          {config.mode === 'contact' ? (
            <>
              {/* Film Strip List + Add / Remove / Randomize */}
              <div className="collage-section">
                <div className="slider-row-head">
                  <span className="control-label">35mm 底片條管理（{filmStrips.length}/4 排）</span>
                </div>
                <div className="collage-pill-row" style={{ marginBottom: 8 }}>
                  {filmStrips.map((strip, idx) => (
                    <button
                      key={strip.id}
                      type="button"
                      className={`collage-pill ${activeStrip?.id === strip.id ? 'active' : ''}`}
                      onClick={() => setSelectedStripId(strip.id)}
                    >
                      第 {idx + 1} 排（{strip.frameCount}格）
                    </button>
                  ))}
                </div>
                <div className="collage-z-row" style={{ marginBottom: 8 }}>
                  <button
                    type="button"
                    className="batch-mini-btn accent"
                    onClick={handleAddFilmStrip}
                    disabled={filmStrips.length >= 4 || items.length === 0}
                  >
                    ＋ 新增一排底片
                  </button>
                  <button
                    type="button"
                    className="batch-mini-btn"
                    onClick={handleRemoveActiveStrip}
                    disabled={filmStrips.length <= 1}
                  >
                    刪除此排底片
                  </button>
                </div>
                <button
                  type="button"
                  className="collage-random-btn"
                  onClick={handleRandomizeFilmStrips}
                  disabled={items.length === 0}
                >
                  🎲 隨機交錯排版
                </button>
              </div>

              {/* Selected Film Strip Independent Controls */}
              {activeStrip && (
                <div className="collage-section collage-layer-card">
                  <div className="slider-row-head" style={{ marginBottom: 8 }}>
                    <span className="control-label">
                      第 {filmStrips.findIndex((s) => s.id === activeStrip.id) + 1} 排獨立設定
                    </span>
                    <div className="film-count-stepper">
                      <button
                        type="button"
                        className="batch-mini-btn"
                        onClick={() => handleChangeStripFrameCount(-1)}
                        disabled={activeStrip.frameCount <= 2}
                        aria-label="減少格數"
                      >
                        −
                      </button>
                      <span className="film-count-val">{activeStrip.frameCount} 格</span>
                      <button
                        type="button"
                        className="batch-mini-btn"
                        onClick={() => handleChangeStripFrameCount(1)}
                        disabled={activeStrip.frameCount >= 6}
                        aria-label="增加格數"
                      >
                        ＋
                      </button>
                    </div>
                  </div>

                  <div className="slider-group">
                    <label
                      className="slider-row"
                      onDoubleClick={() => updateActiveStrip({ rotation: 0 })}
                      title="雙擊歸零"
                    >
                      <div className="slider-row-head">
                        <span>傾斜角度 Rotation</span>
                        <output className={`slider-val ${activeStrip.rotation !== 0 ? 'changed' : ''}`}>
                          {activeStrip.rotation > 0 ? `+${activeStrip.rotation}°` : `${activeStrip.rotation}°`}
                        </output>
                      </div>
                      <input
                        type="range"
                        className="slider-input"
                        min={-35}
                        max={35}
                        value={activeStrip.rotation}
                        onChange={(e) => updateActiveStrip({ rotation: Number(e.target.value) })}
                      />
                    </label>

                    <label
                      className="slider-row"
                      onDoubleClick={() => updateActiveStrip({ scale: 0.9 })}
                      title="雙擊恢復 90%"
                    >
                      <div className="slider-row-head">
                        <span>底片縮放 Scale</span>
                        <output className="slider-val">{Math.round(activeStrip.scale * 100)}%</output>
                      </div>
                      <input
                        type="range"
                        className="slider-input"
                        min={45}
                        max={140}
                        value={Math.round(activeStrip.scale * 100)}
                        onChange={(e) => updateActiveStrip({ scale: Number(e.target.value) / 100 })}
                      />
                    </label>
                  </div>

                  {/* Per-Strip Frame Slot Photo Manager */}
                  <div className="film-slots-head">
                    <span className="control-label">本排照片（點縮圖可換照）</span>
                    <button
                      type="button"
                      className="batch-mini-btn"
                      onClick={() => addInputRef.current?.click()}
                    >
                      ＋ 加入照片
                    </button>
                  </div>
                  <div className="film-slots-grid">
                    {Array.from({ length: activeStrip.frameCount }).map((_, fIdx) => {
                      const assignedId = activeStrip.itemIds[fIdx];
                      const slotItem =
                        items.find((it) => it.id === assignedId) ??
                        (items.length > 0 ? items[fIdx % items.length] : null);
                      return (
                        <div
                          key={fIdx}
                          className="film-slot-thumb"
                          onClick={() => handleCycleSlotPhoto(fIdx)}
                          title={items.length > 1 ? '點擊替換為下一張素材照片' : '目前僅 1 張素材照片'}
                        >
                          {slotItem && <CollageThumbCanvas canvas={slotItem.canvas} />}
                          <span className="film-slot-badge">#{fIdx + 1}</span>
                          {activeStrip.frameCount > 2 && (
                            <button
                              type="button"
                              className="film-slot-del"
                              aria-label="移除此格"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                handleRemoveSlotFromStrip(fIdx);
                              }}
                            >
                              ×
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Locked Frame Aspect (3:2 / 4:3) */}
              <div className="collage-section">
                <span className="control-label">底片格鎖定畫幅（不隨畫布變形）</span>
                <div className="collage-pill-row">
                  {FILM_FRAME_ASPECTS.map((fa) => (
                    <button
                      key={fa.id}
                      type="button"
                      className={`collage-pill ${(config.filmFrameAspect ?? '3:2') === fa.id ? 'active' : ''}`}
                      onClick={() => onConfigChange((prev) => ({ ...prev, filmFrameAspect: fa.id }))}
                    >
                      {fa.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="collage-section">
                <span className="control-label">底片邊碼型號（齒孔上方橘字）</span>
                <input
                  type="text"
                  className="text-field"
                  value={config.contactFilmStock}
                  onChange={(e) => onConfigChange((prev) => ({ ...prev, contactFilmStock: e.target.value }))}
                  placeholder="FUJI ASTIA SOFT"
                />
              </div>

              <div className="collage-section">
                <span className="control-label">畫布頂部抬頭（選填：地點／日期）</span>
                <input
                  type="text"
                  className="text-field"
                  value={config.contactTitle}
                  onChange={(e) => onConfigChange((prev) => ({ ...prev, contactTitle: e.target.value }))}
                  placeholder="例如：KYOTO · 2026.12"
                />
              </div>

              <div className="collage-section slider-group">
                <label
                  className="slider-row"
                  onDoubleClick={() => onConfigChange((p) => ({ ...p, contactStartFrame: 1 }))}
                  title="雙擊恢復 01A"
                >
                  <div className="slider-row-head">
                    <span>起始膠捲編號</span>
                    <output className="slider-val">
                      {String(config.contactStartFrame ?? 1).padStart(2, '0')}A
                    </output>
                  </div>
                  <input
                    type="range"
                    className="slider-input"
                    min={1}
                    max={36}
                    value={config.contactStartFrame ?? 1}
                    onChange={(e) => onConfigChange((p) => ({ ...p, contactStartFrame: Number(e.target.value) }))}
                  />
                </label>
              </div>
            </>
          ) : config.mode === 'grid' ? (
            <>
              <div className="collage-section">
                <span className="control-label">經典版型（2～6 張）</span>
                <div className="collage-layout-grid">
                  {GRID_LAYOUTS.map((layout) => (
                    <button
                      key={layout.id}
                      type="button"
                      className={`collage-layout-btn ${config.gridLayoutId === layout.id ? 'active' : ''}`}
                      onClick={() => {
                        setSwapSourceIndex(null);
                        onConfigChange((prev) => ({ ...prev, gridLayoutId: layout.id }));
                      }}
                    >
                      <LayoutMiniSvg layout={layout} />
                      <span>{layout.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="collage-section slider-group">
                <label
                  className="slider-row"
                  onDoubleClick={() => onConfigChange((p) => ({ ...p, padding: 28 }))}
                  title="雙擊恢復預設"
                >
                  <div className="slider-row-head">
                    <span>外邊距 Padding</span>
                    <output className="slider-val">{config.padding}</output>
                  </div>
                  <input
                    type="range"
                    className="slider-input"
                    min={0}
                    max={80}
                    value={config.padding}
                    onChange={(e) => onConfigChange((p) => ({ ...p, padding: Number(e.target.value) }))}
                  />
                </label>

                <label
                  className="slider-row"
                  onDoubleClick={() => onConfigChange((p) => ({ ...p, gap: 18 }))}
                  title="雙擊恢復預設"
                >
                  <div className="slider-row-head">
                    <span>格間距 Gap</span>
                    <output className="slider-val">{config.gap}</output>
                  </div>
                  <input
                    type="range"
                    className="slider-input"
                    min={0}
                    max={60}
                    value={config.gap}
                    onChange={(e) => onConfigChange((p) => ({ ...p, gap: Number(e.target.value) }))}
                  />
                </label>

                <label
                  className="slider-row"
                  onDoubleClick={() => onConfigChange((p) => ({ ...p, radius: 10 }))}
                  title="雙擊恢復預設"
                >
                  <div className="slider-row-head">
                    <span>圓角 Radius</span>
                    <output className="slider-val">{config.radius}</output>
                  </div>
                  <input
                    type="range"
                    className="slider-input"
                    min={0}
                    max={60}
                    value={config.radius}
                    onChange={(e) => onConfigChange((p) => ({ ...p, radius: Number(e.target.value) }))}
                  />
                </label>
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
                  <label className="slider-row" style={{ marginTop: 8 }}>
                    <div className="slider-row-head">
                      <span>描邊粗細</span>
                      <output className="slider-val">{config.strokeWidth}</output>
                    </div>
                    <input
                      type="range"
                      className="slider-input"
                      min={2}
                      max={24}
                      value={config.strokeWidth}
                      onChange={(e) => onConfigChange((p) => ({ ...p, strokeWidth: Number(e.target.value) }))}
                    />
                  </label>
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
                    <label
                      className="slider-row"
                      onDoubleClick={() => updateActiveLayer({ size: 0.38 })}
                      title="雙擊恢復預設"
                    >
                      <div className="slider-row-head">
                        <span>造型大小 Size</span>
                        <output className="slider-val">{Math.round(activeLayer.size * 100)}%</output>
                      </div>
                      <input
                        type="range"
                        className="slider-input"
                        min={18}
                        max={85}
                        value={Math.round(activeLayer.size * 100)}
                        onChange={(e) => updateActiveLayer({ size: Number(e.target.value) / 100 })}
                      />
                    </label>

                    <label
                      className="slider-row"
                      onDoubleClick={() => updateActiveLayer({ rotation: 0 })}
                      title="雙擊歸零"
                    >
                      <div className="slider-row-head">
                        <span>傾斜角度 Rotation</span>
                        <output className="slider-val">
                          {activeLayer.rotation > 0 ? `+${activeLayer.rotation}°` : `${activeLayer.rotation}°`}
                        </output>
                      </div>
                      <input
                        type="range"
                        className="slider-input"
                        min={-25}
                        max={25}
                        value={activeLayer.rotation}
                        onChange={(e) => updateActiveLayer({ rotation: Number(e.target.value) })}
                      />
                    </label>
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

          {/* High-Res Export */}
          <div className="collage-section collage-export-box">
            <span className="control-label">高畫質匯出（本機合成不上傳）</span>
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
          </div>

          <div className="privacy-foot">
            所有拼貼合成與向量遮罩皆在瀏覽器本機運算完成，照片絕不上傳伺服器。
          </div>
        </div>
      </aside>

      {/* ==================== Mobile One-Screen Collage Dock (<= 960px) ==================== */}
      <div className="mobile-collage-dock">
        <div className="mobile-tool-tray" role="tabpanel" aria-label="手機拼貼工具面板">
          {mobileTab === 'layout' && (
            <div className="mobile-collage-panel">
              <div className="mobile-subbar">
                <div className="mobile-collage-submode" role="tablist" aria-label="拼貼子模式">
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
                  <button
                    type="button"
                    role="tab"
                    aria-selected={config.mode === 'contact'}
                    className={`mobile-chip-btn ${config.mode === 'contact' ? 'active' : ''}`}
                    onClick={() => {
                      setSwapSourceIndex(null);
                      onConfigChange((prev) => ({ ...prev, mode: 'contact' }));
                    }}
                  >
                    🎞️ 底片條
                  </button>
                </div>
                {(config.mode === 'shaped' || config.mode === 'contact') && (
                  <button
                    type="button"
                    className="mobile-chip-btn active"
                    onClick={config.mode === 'contact' ? handleRandomizeFilmStrips : handleRandomize}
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

              {config.mode === 'contact' ? (
                <div className="mobile-subbar">
                  <MobileHScroll wrapClassName="flex-1" className="mobile-subbar-scroll" ariaLabel="底片條與畫幅">
                    {FILM_FRAME_ASPECTS.map((fa) => (
                      <button
                        key={fa.id}
                        type="button"
                        className={`mobile-chip-btn ${(config.filmFrameAspect ?? '3:2') === fa.id ? 'active' : ''}`}
                        onClick={() => onConfigChange((prev) => ({ ...prev, filmFrameAspect: fa.id }))}
                      >
                        {fa.id}
                      </button>
                    ))}
                    {filmStrips.map((strip, idx) => (
                      <button
                        key={strip.id}
                        type="button"
                        className={`mobile-chip-btn ${activeStrip?.id === strip.id ? 'active' : ''}`}
                        onClick={() => setSelectedStripId(strip.id)}
                      >
                        第{idx + 1}排
                      </button>
                    ))}
                  </MobileHScroll>
                  <button
                    type="button"
                    className="mobile-chip-btn active"
                    onClick={handleAddFilmStrip}
                    disabled={filmStrips.length >= 4 || items.length === 0}
                  >
                    ＋排
                  </button>
                  {filmStrips.length > 1 && (
                    <button
                      type="button"
                      className="mobile-chip-btn"
                      onClick={handleRemoveActiveStrip}
                    >
                      刪排
                    </button>
                  )}
                </div>
              ) : config.mode === 'grid' ? (
                <MobileHScroll className="mobile-collage-layout-strip" ariaLabel="經典網格版型">
                  {GRID_LAYOUTS.map((layout) => (
                    <button
                      key={layout.id}
                      type="button"
                      className={`mobile-collage-layout-btn ${config.gridLayoutId === layout.id ? 'active' : ''}`}
                      onClick={() => {
                        setSwapSourceIndex(null);
                        onConfigChange((prev) => ({ ...prev, gridLayoutId: layout.id }));
                      }}
                    >
                      <LayoutMiniSvg layout={layout} />
                      <span>{layout.label}</span>
                    </button>
                  ))}
                </MobileHScroll>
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
            </div>
          )}

          {mobileTab === 'layers' && (
            <div className="mobile-collage-panel">
              {config.mode === 'contact' && activeStrip ? (
                <>
                  {/* Row 1: Strip Switcher + Frame Count Stepper + Add Photo */}
                  <div className="mobile-subbar">
                    <MobileHScroll wrapClassName="flex-1" className="mobile-subbar-scroll" ariaLabel="選擇底片排">
                      {filmStrips.map((strip, idx) => (
                        <button
                          key={strip.id}
                          type="button"
                          className={`mobile-chip-btn ${activeStrip.id === strip.id ? 'active' : ''}`}
                          onClick={() => setSelectedStripId(strip.id)}
                        >
                          第{idx + 1}排
                        </button>
                      ))}
                      {filmStrips.length < 4 && (
                        <button
                          type="button"
                          className="mobile-chip-btn"
                          onClick={handleAddFilmStrip}
                        >
                          ＋排
                        </button>
                      )}
                    </MobileHScroll>
                    <button
                      type="button"
                      className="mobile-chip-btn"
                      onClick={() => handleChangeStripFrameCount(-1)}
                      disabled={activeStrip.frameCount <= 2}
                      aria-label="減少格數"
                    >
                      −
                    </button>
                    <span className="mobile-export-label">{activeStrip.frameCount}格</span>
                    <button
                      type="button"
                      className="mobile-chip-btn"
                      onClick={() => handleChangeStripFrameCount(1)}
                      disabled={activeStrip.frameCount >= 6}
                      aria-label="增加格數"
                    >
                      ＋
                    </button>
                    <button
                      type="button"
                      className="mobile-chip-btn active"
                      onClick={() => addInputRef.current?.click()}
                    >
                      ＋照
                    </button>
                  </div>

                  {/* Row 2: Active Strip Photo Slots (tap to cycle photo) */}
                  <div className="mobile-subbar">
                    <MobileHScroll wrapClassName="flex-1" className="mobile-collage-photo-strip" ariaLabel="本排照片槽位">
                      {Array.from({ length: activeStrip.frameCount }).map((_, fIdx) => {
                        const assignedId = activeStrip.itemIds[fIdx];
                        const slotItem =
                          items.find((it) => it.id === assignedId) ??
                          (items.length > 0 ? items[fIdx % items.length] : null);
                        return (
                          <div
                            key={fIdx}
                            className="mobile-collage-photo-chip"
                            onClick={() => handleCycleSlotPhoto(fIdx)}
                            title="點擊替換為下一張照片"
                          >
                            {slotItem && <CollageThumbCanvas canvas={slotItem.canvas} />}
                            <span className="mobile-collage-photo-tag">#{fIdx + 1}</span>
                            {activeStrip.frameCount > 2 && (
                              <button
                                type="button"
                                className="mobile-collage-photo-del"
                                aria-label="移除此格"
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  handleRemoveSlotFromStrip(fIdx);
                                }}
                              >
                                ×
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </MobileHScroll>
                  </div>

                  {/* Row 3: Tilt / Scale Circle Buttons + CameraDial */}
                  <div className="mobile-collage-dial-row">
                    <div className="mobile-collage-mini-circles">
                      <button
                        type="button"
                        className={`mobile-circle-btn compact ${mobileStripDial === 'rotation' ? 'active' : ''}`}
                        onClick={() => setMobileStripDial('rotation')}
                      >
                        <span className="mobile-circle-icon">
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                            <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
                            <path d="M21 3v5h-5" />
                          </svg>
                          {activeStrip.rotation !== 0 && <i className="mobile-circle-dot" />}
                        </span>
                        <span className="mobile-circle-label">傾斜</span>
                      </button>
                      <button
                        type="button"
                        className={`mobile-circle-btn compact ${mobileStripDial === 'scale' ? 'active' : ''}`}
                        onClick={() => setMobileStripDial('scale')}
                      >
                        <span className="mobile-circle-icon">
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                            <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                          </svg>
                        </span>
                        <span className="mobile-circle-label">縮放</span>
                      </button>
                    </div>
                    <div className="flex-1 min-w-0">
                      {mobileStripDial === 'rotation' ? (
                        <CameraDial
                          label="底片傾斜"
                          value={activeStrip.rotation}
                          min={-35}
                          max={35}
                          defaultValue={0}
                          unit="°"
                          signed
                          onChange={(v) => updateActiveStrip({ rotation: v })}
                        />
                      ) : (
                        <CameraDial
                          label="底片縮放"
                          value={Math.round(activeStrip.scale * 100)}
                          min={45}
                          max={140}
                          defaultValue={90}
                          unit="%"
                          onChange={(v) => updateActiveStrip({ scale: v / 100 })}
                        />
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  {/* Horizontally scrollable photo items + Add / Sync */}
                  <div className="mobile-subbar">
                    <MobileHScroll wrapClassName="flex-1" className="mobile-collage-photo-strip" ariaLabel="拼貼照片列表">
                      {items.map((item, idx) => {
                        const isBgPip =
                          config.mode === 'shaped' && config.shapedStyle === 'pip' && idx === 0 && items.length > 1;
                        const isSelected =
                          config.mode === 'shaped'
                            ? activeLayer?.id === item.id
                            : swapSourceIndex === idx;
                        return (
                          <div
                            key={item.id}
                            data-layer-idx={idx}
                            className={`mobile-collage-photo-chip ${isSelected ? 'active' : ''} ${draggingLayerId === item.id ? 'is-dragging' : ''}`}
                            onPointerDown={(e) => {
                              if ((e.target as HTMLElement).closest('button')) return;
                              e.currentTarget.setPointerCapture(e.pointerId);
                              layerDragRef.current = { id: item.id, startX: e.clientX, moved: false };
                            }}
                            onPointerMove={(e) => {
                              const d = layerDragRef.current;
                              if (!d || d.id !== item.id) return;
                              if (!d.moved && Math.abs(e.clientX - d.startX) > 10) {
                                d.moved = true;
                                setDraggingLayerId(item.id);
                              }
                              if (!d.moved) return;
                              const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-layer-idx]') as HTMLElement | null;
                              if (!hit) return;
                              const targetIdx = Number(hit.dataset.layerIdx);
                              if (Number.isNaN(targetIdx)) return;
                              onItemsChange((prev) => {
                                const fromIdx = prev.findIndex((x) => x.id === item.id);
                                if (fromIdx < 0 || fromIdx === targetIdx) return prev;
                                const next = [...prev];
                                const [movedItem] = next.splice(fromIdx, 1);
                                next.splice(targetIdx, 0, movedItem);
                                return next;
                              });
                            }}
                            onPointerUp={(e) => {
                              const d = layerDragRef.current;
                              layerDragRef.current = null;
                              setDraggingLayerId(null);
                              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                                e.currentTarget.releasePointerCapture(e.pointerId);
                              }
                              if (d?.moved) {
                                showToast('已調整圖層順序', 1400);
                                return;
                              }
                              if (config.mode === 'shaped') {
                                setSelectedId(item.id);
                              } else if (swapSourceIndex === null) {
                                setSwapSourceIndex(idx);
                                showToast(`已選取 #${idx + 1}，再點另一張或左右拖曳排序`, 1800);
                              } else if (swapSourceIndex === idx) {
                                setSwapSourceIndex(null);
                              } else {
                                onItemsChange((prev) => {
                                  const next = [...prev];
                                  const tmp = next[swapSourceIndex];
                                  next[swapSourceIndex] = next[idx];
                                  next[idx] = tmp;
                                  return next;
                                });
                                setSwapSourceIndex(null);
                                showToast('已互換照片順序', 1500);
                              }
                            }}
                            onPointerCancel={() => {
                              layerDragRef.current = null;
                              setDraggingLayerId(null);
                            }}
                          >
                            <CollageThumbCanvas canvas={item.canvas} />
                            <span className="mobile-collage-photo-tag">{isBgPip ? '主圖' : `#${idx + 1}`}</span>
                            <button
                              type="button"
                              className="mobile-collage-photo-del"
                              aria-label="移除此張"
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
                    </MobileHScroll>
                    <button
                      type="button"
                      className="mobile-chip-btn active"
                      onClick={() => addInputRef.current?.click()}
                    >
                      ＋ 加入
                    </button>
                  </div>

                  {/* Shaped Layer Controls + CameraDial */}
                  {config.mode === 'shaped' && activeLayer && (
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
                          className="mobile-chip-btn"
                          onClick={() => moveActiveLayerZ(1)}
                          title="置頂／移至上層"
                          aria-label="移至上層"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="mobile-chip-btn"
                          onClick={() => moveActiveLayerZ(-1)}
                          title="移至下層"
                          aria-label="移至下層"
                        >
                          ↓
                        </button>
                      </div>

                      <div className="mobile-collage-dial-row">
                        <div className="mobile-collage-mini-circles">
                          <button
                            type="button"
                            className={`mobile-circle-btn compact ${mobileLayerDial === 'size' ? 'active' : ''}`}
                            onClick={() => setMobileLayerDial('size')}
                          >
                            <span className="mobile-circle-icon">
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                                <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                              </svg>
                            </span>
                            <span className="mobile-circle-label">大小</span>
                          </button>
                          <button
                            type="button"
                            className={`mobile-circle-btn compact ${mobileLayerDial === 'rotation' ? 'active' : ''}`}
                            onClick={() => setMobileLayerDial('rotation')}
                          >
                            <span className="mobile-circle-icon">
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                                <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
                                <path d="M21 3v5h-5" />
                              </svg>
                              {activeLayer.rotation !== 0 && <i className="mobile-circle-dot" />}
                            </span>
                            <span className="mobile-circle-label">傾斜</span>
                          </button>
                        </div>
                        <div className="flex-1 min-w-0">
                          {mobileLayerDial === 'size' ? (
                            <CameraDial
                              label="造型大小"
                              value={Math.round(activeLayer.size * 100)}
                              min={18}
                              max={85}
                              defaultValue={38}
                              unit="%"
                              onChange={(v) => updateActiveLayer({ size: v / 100 })}
                            />
                          ) : (
                            <CameraDial
                              label="傾斜角度"
                              value={activeLayer.rotation}
                              min={-25}
                              max={25}
                              defaultValue={0}
                              unit="°"
                              signed
                              onChange={(v) => updateActiveLayer({ rotation: v })}
                            />
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          )}

          {mobileTab === 'style' && (
            <div className="mobile-collage-panel">
              {/* Row 1: Background Swatches + mode-specific toggle */}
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
                {config.mode === 'contact' ? (
                  <button
                    type="button"
                    className="mobile-chip-btn"
                    onClick={() =>
                      onConfigChange((prev) => ({
                        ...prev,
                        contactStartFrame: ((prev.contactStartFrame ?? 1) % 36) + 1,
                      }))
                    }
                    title="切換起始膠捲編號"
                  >
                    #{String(config.contactStartFrame ?? 1).padStart(2, '0')}A
                  </button>
                ) : (
                  mobileStyleDial === 'strokeWidth' && (
                    <button
                      type="button"
                      className={`mobile-chip-btn ${config.strokeEnabled ? 'active' : ''}`}
                      onClick={() => onConfigChange((p) => ({ ...p, strokeEnabled: !p.strokeEnabled }))}
                    >
                      {config.strokeEnabled ? '● 白邊開' : '○ 白邊關'}
                    </button>
                  )
                )}
              </div>

              {config.mode === 'contact' ? (
                <div className="mobile-frame-inputs">
                  <input
                    type="text"
                    className="mobile-frame-input"
                    placeholder="底片型號（如 FUJI ASTIA SOFT）"
                    value={config.contactFilmStock}
                    onChange={(e) => onConfigChange((prev) => ({ ...prev, contactFilmStock: e.target.value }))}
                  />
                  <input
                    type="text"
                    className="mobile-frame-input"
                    placeholder="抬頭（選填：地點／日期）"
                    value={config.contactTitle}
                    onChange={(e) => onConfigChange((prev) => ({ ...prev, contactTitle: e.target.value }))}
                  />
                </div>
              ) : (
                /* Row 3: Circular Param Switcher + CameraDial */
                <div className="mobile-collage-dial-row">
                  <div className="mobile-collage-mini-circles">
                    {(
                      [
                        { id: 'padding', label: '外邊距', modified: config.padding !== 28 },
                        { id: 'gap', label: '格間距', modified: config.gap !== 18 },
                        { id: 'radius', label: '圓角', modified: config.radius !== 10 },
                        { id: 'strokeWidth', label: '白邊', modified: config.strokeEnabled && config.strokeWidth !== 8 },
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
                          {p.id === 'strokeWidth' && (
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                              <circle cx="12" cy="12" r="7.5" />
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
                    {mobileStyleDial === 'strokeWidth' && (
                      <CameraDial
                        label="白邊粗細"
                        value={config.strokeWidth}
                        min={2}
                        max={24}
                        defaultValue={8}
                        disabled={!config.strokeEnabled}
                        onChange={(v) => onConfigChange((p) => ({ ...p, strokeWidth: v }))}
                      />
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {mobileTab === 'export' && (
            <div className="mobile-export-panel">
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
