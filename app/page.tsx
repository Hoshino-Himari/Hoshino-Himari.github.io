'use client';

import {
  ChangeEvent,
  DragEvent,
  Fragment,
  PointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import dynamic from 'next/dynamic';
import { flushSync } from 'react-dom';
import {
  DEFAULT_COLLAGE_CONFIG,
  MAX_VIDEO_FILE_BYTES,
  MAX_VIDEO_TRIM_SEC,
  createCollageItemFromCanvas,
  createCollageVideoItem,
  disposeCollageItem,
  formatDuration,
  pickDefaultGridLayout,
  resolveGridLayoutId,
  type CollageConfig,
  type CollageItem,
  type CollageOverlay,
} from './collage-engine';
import MobileDialDock, { type MobileTabId } from './MobileDialDock';

const CollageStudio = dynamic(
  () => import('./collage-studio').then((m) => m.CollageStudio),
  { ssr: false },
);
import {
  ASPECT_PRESETS,
  computeCenteredAspectRect,
  createDefaultCropState,
  DEFAULT_CROP_STATE,
  getCroppedDimensions,
  getOrientedDimensions,
  isCropDefault,
  renderGeometryCanvas,
  resizeCropRect,
  type AspectPresetId,
  type CropHandle,
  type CropRect,
  type CropState,
} from './crop-utils';
import {
  formatExifQuartzDate,
  formatExifSummary,
  parsePhotoExif,
  type PhotoExif,
} from './exif-utils';
import {
  PHOTO_FILE_ACCEPT,
  WATERMARK_FILE_ACCEPT,
  describeHeicRejection,
  isHeicFile,
  isSupportedImageFile,
  isVideoFile,
} from './media-utils';
import { splitByMediaType, formatSkippedVideosToast } from './export-selection';
import { getSliderResetValue } from './slider-defaults';
import {
  DEFAULT_SHADER_ADJUSTMENTS,
  exportCubeLutString,
  LIGHT_LEAK_STYLES,
  parseCubeLut,
  type BeautyHealSpot,
  type LightLeakStyle,
  type Lut3D,
  type RelightShape,
  type ShaderAdjustments,
} from './lut-engine';
import {
  BEAUTY_PRESETS,
  getBeautyRetouchCacheKey,
  hasActiveCpuBeauty,
  renderPortraitRetouchCanvas,
} from './beauty-retouch';
import {
  BUILTIN_PRESETS,
  CATEGORY_LIST,
  CATEGORY_SAMPLES,
  getCachedPresetLut,
  getPresetLut,
  getSampleCategoryForPreset,
  loadPresetLut,
  LutLoadError,
  type LutPreset,
  type PresetCategory,
  type SampleCategory,
} from './lut-presets';
import {
  canvasHasAlpha,
  canvasToBlob,
  composeFramedCanvas,
  computeHistogram,
  DEFAULT_WATERMARK,
  disposeSharedExportRenderer,
  formatQuartzDate,
  getRelightRadii,
  getSharedExportRenderer,
  isMobilePhotoShareEnv,
  loadImageFile,
  saveImageBlobsToDevice,
  WebGLLutRenderer,
  type FrameStyle,
  type LutCrossfade,
  type HistogramData,
  type WatermarkColor,
  type WatermarkFont,
  type WatermarkPosition,
  type WatermarkSettings,
} from './webgl-renderer';
import { useHorizontalScroll } from './use-horizontal-scroll';
import { buildZipBlob, ZipTooLargeError, type ZipEntry } from './zip-utils';
import SliderRow from './SliderRow';
import { easeInOutCubic, prefersReducedMotion, transitionProgress, withViewTransition } from './motion-utils';
import { clampPan } from './pan-utils';
import { describeSnapshotChange, snapshotsLookSame } from './history-utils';
import {
  detectFaceGeometry,
  EMPTY_FACE_GEOMETRY,
  isFaceModelLoaded,
  type FaceGeometry,
} from './face-beauty';

const MAX_FILE_BYTES = 35 * 1024 * 1024;
const MAX_PIXELS = 24_000_000;
const MAX_HISTORY = 30;
const PREVIEW_MAX_EDGE = 2880;
/** Filter switch crossfade length in the live preview (ms). */
const LUT_FADE_MS = 220;
/** Matches the .stage-toast.leaving animation length in globals.css. */
const TOAST_EXIT_MS = 180;
const BATCH_LIGHT_PREVIEW_EDGE = 1280;
const THUMB_MAX_EDGE = 220;
const FAVORITES_STORAGE_KEY = 'filterroom_favorite_luts_v1';
/** Set once the Before/After divider has shown its one-time "drag me" wiggle. */
const SPLIT_HINT_STORAGE_KEY = 'filterroom_split_hint_seen_v1';
const SPLIT_HINT_MS = 1100;

const SHORTCUT_ITEMS: { keys: string[]; desc: string }[] = [
  { keys: ['←', '→'], desc: '切換上一張 / 下一張照片' },
  { keys: ['P'], desc: '勾選 / 取消勾選目前照片（挑片）' },
  { keys: ['[', ']'], desc: '切換上一個 / 下一個濾鏡' },
  { keys: ['C'], desc: '開啟 / 關閉 Before / After 分割對比' },
  { keys: ['Space'], desc: '按住暫時檢視原圖' },
  { keys: ['Ctrl / ⌘', 'Z'], desc: '還原上一步 (Undo)' },
  { keys: ['Ctrl / ⌘', 'Shift', 'Z'], desc: '重做 (Redo)' },
  { keys: ['+', '-', '0'], desc: '放大 / 縮小 / 恢復 100% 適配' },
  { keys: ['Ctrl / ⌘', 'V'], desc: '直接貼上剪貼簿圖片載入修圖' },
  { keys: ['?'], desc: '顯示 / 關閉快捷鍵說明' },
];


type ExportFormat = 'image/jpeg' | 'image/png' | 'image/webp';
type InspectorTab = 'color' | 'beauty' | 'crop' | 'film' | 'export';

type PhotoFrameSettings = {
  frameStyle: FrameStyle;
  dateStamp: boolean;
  showExif: boolean;
  captionText: string;
  /** Custom user-edited date text; empty string means auto-use EXIF date or today's quartz date */
  dateText: string;
  watermark: WatermarkSettings;
};

const DEFAULT_PHOTO_FRAME: PhotoFrameSettings = {
  frameStyle: 'none',
  dateStamp: false,
  showExif: true,
  captionText: '',
  dateText: '',
  watermark: { ...DEFAULT_WATERMARK },
};

type PhotoItem = {
  id: string;
  name: string;
  /** Lightweight File handle for on-demand full-res export (avoids holding dozens of 24MP bitmaps in RAM) */
  file?: File;
  /** Used for built-in sample images (HTMLImageElement) */
  original?: CanvasImageSource;
  /** Media kind: 'image' (default) or 'video' */
  mediaType?: 'image' | 'video';
  /** Hidden HTMLVideoElement for live 30fps Darkroom WebGL preview */
  videoEl?: HTMLVideoElement;
  /** ObjectURL for video blob (revoked on remove/unmount) */
  videoUrl?: string;
  /** Original full video duration in seconds */
  duration?: number;
  /** Trim start in seconds (0.1s precision) */
  trimStart?: number;
  /** Trim end in seconds (max 60s span) */
  trimEnd?: number;
  /** Audio mute toggle for video playback & export */
  muted?: boolean;
  width: number;
  height: number;
  preview: HTMLCanvasElement;
  thumb: HTMLCanvasElement;
  thumbUrl: string;
  hasAlpha?: boolean;
  isSample?: boolean;
  sampleCategory?: SampleCategory;
  selected?: boolean;
  presetId: string;
  adjustments: ShaderAdjustments;
  crop: CropState;
  frame: PhotoFrameSettings;
  exif?: PhotoExif;
};

function disposePhotoVideo(photo: PhotoItem) {
  if (photo.videoEl) {
    try {
      photo.videoEl.pause();
      photo.videoEl.removeAttribute('src');
      photo.videoEl.load();
    } catch {
      // Ignore cleanup errors
    }
  }
  if (photo.videoUrl) {
    try {
      URL.revokeObjectURL(photo.videoUrl);
    } catch {
      // Ignore cleanup errors
    }
  }
}

type EditSnapshot = {
  presetId: string;
  adjustments: ShaderAdjustments;
  photoId: string;
  crop: CropState;
  frame: PhotoFrameSettings;
};

type FileSystemWritableLike = {
  write: (data: Blob) => Promise<void>;
  close: () => Promise<void>;
};

type FileSystemFileHandleLike = {
  createWritable: () => Promise<FileSystemWritableLike>;
};

type FileSystemDirectoryHandleLike = {
  name: string;
  getFileHandle: (name: string, options?: { create?: boolean }) => Promise<FileSystemFileHandleLike>;
};

type WindowWithDirPicker = Window & {
  showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandleLike>;
};

type NumericAdjustmentKey = {
  [K in keyof ShaderAdjustments]: ShaderAdjustments[K] extends number ? K : never;
}[keyof ShaderAdjustments];

type SliderSpec = {
  key: NumericAdjustmentKey;
  label: string;
  min: number;
  max: number;
  defaultVal: number;
};

const COLOR_SLIDERS: SliderSpec[] = [
  { key: 'lutIntensity', label: 'LUT 強度', min: 0, max: 100, defaultVal: 90 },
  { key: 'skinProtect', label: '膚色保護 Skin Protect', min: 0, max: 100, defaultVal: 0 },
  { key: 'exposure', label: '曝光 Exposure', min: -100, max: 100, defaultVal: 0 },
  { key: 'brightness', label: '亮度 Brightness', min: -100, max: 100, defaultVal: 0 },
  { key: 'contrast', label: '對比 Contrast', min: -100, max: 100, defaultVal: 0 },
  { key: 'highlights', label: '高光 Highlights', min: -100, max: 100, defaultVal: 0 },
  { key: 'shadows', label: '陰影 Shadows', min: -100, max: 100, defaultVal: 0 },
  { key: 'temperature', label: '色溫 Temp', min: -100, max: 100, defaultVal: 0 },
  { key: 'tint', label: '色調 Tint', min: -100, max: 100, defaultVal: 0 },
  { key: 'saturation', label: '飽和度 Saturation', min: -100, max: 100, defaultVal: 0 },
  { key: 'fade', label: '霧面淡化 Fade', min: 0, max: 100, defaultVal: 0 },
];

const RELIGHT_SHAPES: { id: RelightShape; label: string }[] = [
  { id: 'circle', label: '圓形' },
  { id: 'portrait', label: '直立人像' },
  { id: 'landscape', label: '橫向橢圓' },
];

const RELIGHT_SLIDERS: SliderSpec[] = [
  { key: 'relightSubject', label: '主體補光 Subject', min: -50, max: 100, defaultVal: 35 },
  { key: 'relightDepth', label: '立體感 Depth', min: 0, max: 100, defaultVal: 45 },
  { key: 'relightBg', label: '背景亮度 Background', min: -60, max: 30, defaultVal: -15 },
  { key: 'relightWarmth', label: '氣色加暖 Warmth', min: 0, max: 100, defaultVal: 15 },
  { key: 'relightSize', label: '光圈大小 Size', min: 15, max: 100, defaultVal: 48 },
  { key: 'relightFeather', label: '邊緣羽化 Feather', min: 20, max: 100, defaultVal: 75 },
];

const DETAIL_SLIDERS: SliderSpec[] = [
  { key: 'clarity', label: '清晰度 Clarity', min: -50, max: 100, defaultVal: 0 },
  { key: 'sharpen', label: '銳化 Sharpen', min: 0, max: 100, defaultVal: 0 },
];

const HSL_BANDS: {
  id: string;
  label: string;
  color: string;
  hueKey: NumericAdjustmentKey;
  satKey: NumericAdjustmentKey;
}[] = [
  { id: 'blue', label: '天空藍 Blue / Aqua', color: '#38bdf8', hueKey: 'hslBlueHue', satKey: 'hslBlueSat' },
  { id: 'green', label: '草木綠 Green', color: '#4ade80', hueKey: 'hslGreenHue', satKey: 'hslGreenSat' },
  { id: 'orange', label: '暖橘 Orange', color: '#fb923c', hueKey: 'hslOrangeHue', satKey: 'hslOrangeSat' },
  { id: 'red', label: '紅色 Red', color: '#f87171', hueKey: 'hslRedHue', satKey: 'hslRedSat' },
];

const FILM_SLIDERS: SliderSpec[] = [
  { key: 'grain', label: '底片顆粒 Grain', min: 0, max: 100, defaultVal: 0 },
  { key: 'grainSize', label: '顆粒大小 Grain Size', min: 0, max: 100, defaultVal: 35 },
  { key: 'halation', label: '柔焦光暈 Halation', min: 0, max: 100, defaultVal: 0 },
  { key: 'vignette', label: '光學暗角 Vignette', min: 0, max: 100, defaultVal: 0 },
];

const BEAUTY_SKIN_SLIDERS: SliderSpec[] = [
  { key: 'beautyBlemish', label: '自動去痘去斑 Blemish Clear', min: 0, max: 100, defaultVal: 0 },
  { key: 'beautySmooth', label: '高低頻磨皮 Skin Smooth', min: 0, max: 100, defaultVal: 0 },
  { key: 'beautyTexture', label: '真實肌理保留 Texture Keep', min: 15, max: 100, defaultVal: 65 },
  { key: 'beautyWrinkle', label: '淡化法令紋／細紋 Wrinkle Soft', min: 0, max: 100, defaultVal: 0 },
  { key: 'beautyDarkCircle', label: '淡化黑眼圈／淚溝 Under-Eye', min: 0, max: 100, defaultVal: 0 },
];

const BEAUTY_TONE_SLIDERS: SliderSpec[] = [
  { key: 'beautyWhiten', label: '勻膚去黃提亮 Skin Brighten', min: 0, max: 100, defaultVal: 0 },
  { key: 'beautyRosy', label: '自然好氣色腮紅 Rosy Glow', min: 0, max: 100, defaultVal: 0 },
];

const BEAUTY_FACE_SLIDERS: SliderSpec[] = [
  { key: 'beautyTeeth', label: '微笑牙齒美白 Teeth Whiten', min: 0, max: 100, defaultVal: 0 },
  { key: 'beautyLipTint', label: '自然水潤唇色 Lip Tint', min: 0, max: 100, defaultVal: 0 },
  { key: 'beautyBrightEyes', label: '亮眼眼神光 Bright Eyes', min: 0, max: 100, defaultVal: 0 },
  { key: 'beautySlim', label: '自然瘦臉 Face Slim', min: 0, max: 100, defaultVal: 0 },
  { key: 'beautyEyes', label: '自然大眼 Eye Enlarge', min: 0, max: 100, defaultVal: 0 },
  { key: 'hdEnhance', label: '畫質增強 HD Enhance', min: 0, max: 100, defaultVal: 0 },
];

const FRAME_OPTIONS: { id: FrameStyle; title: string; sub: string }[] = [
  { id: 'none', title: '無相框', sub: '滿版原圖匯出' },
  { id: 'gallery', title: '攝影集白邊', sub: '優雅展覽留白' },
  { id: 'polaroid', title: '拍立得相框', sub: '底部標題與日期' },
  { id: 'cinema', title: '35mm 電影框', sub: '底片編號黑邊' },
];

/**
 * Wait until the browser has had a chance to paint (so progress text and a
 * freshly added photo actually show up) before more heavy work. rAF does not
 * fire in a background tab, so a timeout keeps the import going there too.
 */
function yieldToPaint(): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      window.setTimeout(resolve, 0);
    };
    window.requestAnimationFrame(go);
    window.setTimeout(go, 120);
  });
}

function makeScaledCanvas(source: CanvasImageSource, w: number, h: number, maxEdge: number): HTMLCanvasElement {
  const scale = Math.min(1, maxEdge / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * scale));
  const ch = Math.max(1, Math.round(h * scale));

  // Two-stage step-down downsampling when shrinking below 50% avoids single-pass softness/aliasing
  if (scale < 0.5) {
    const midW = Math.min(w, Math.max(cw * 2, Math.round(Math.sqrt(w * cw))));
    const midH = Math.min(h, Math.max(ch * 2, Math.round(Math.sqrt(h * ch))));
    const midCanvas = document.createElement('canvas');
    midCanvas.width = midW;
    midCanvas.height = midH;
    const midCtx = midCanvas.getContext('2d');
    if (midCtx) {
      midCtx.imageSmoothingEnabled = true;
      midCtx.imageSmoothingQuality = 'high';
      midCtx.drawImage(source, 0, 0, midW, midH);
    }

    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(midCanvas, 0, 0, cw, ch);
    }
    return canvas;
  }

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, cw, ch);
  }
  return canvas;
}

function buildHistogramPath(values: number[], width: number, height: number): string {
  if (values.length === 0) return '';
  const step = width / (values.length - 1);
  let d = `M 0 ${height}`;
  for (let i = 0; i < values.length; i += 1) {
    const x = i * step;
    const y = height - values[i] * (height - 4);
    d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  d += ` L ${width} ${height} Z`;
  return d;
}

function createDefaultAdjustmentsForPreset(preset: LutPreset): ShaderAdjustments {
  return {
    ...DEFAULT_SHADER_ADJUSTMENTS,
    lutIntensity: preset.defaultIntensity,
    grain: preset.defaultGrain ?? preset.recipe?.defaultGrain ?? 0,
    halation: preset.defaultHalation ?? preset.recipe?.defaultHalation ?? 0,
    vignette: preset.defaultVignette ?? preset.recipe?.defaultVignette ?? 0,
  };
}

const INITIAL_DEFAULT_ADJUSTMENTS: ShaderAdjustments = createDefaultAdjustmentsForPreset(BUILTIN_PRESETS[0]);

export default function Home() {
  const [studioMode, setStudioMode] = useState<'darkroom' | 'collage'>('darkroom');
  const [collageItems, setCollageItems] = useState<CollageItem[]>([]);
  const [collageConfig, setCollageConfig] = useState<CollageConfig>(DEFAULT_COLLAGE_CONFIG);
  const [collageOverlays, setCollageOverlays] = useState<CollageOverlay[]>([]);
  const collageItemsRef = useRef<CollageItem[]>([]);
  useEffect(() => {
    collageItemsRef.current = collageItems;
  }, [collageItems]);
  useEffect(() => {
    return () => {
      for (const item of collageItemsRef.current) {
        disposeCollageItem(item);
      }
    };
  }, []);

  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  // True until the first sample photo has loaded (or failed to load), so
  // the stage can show an explicit loading state instead of a black void.
  const [initialSampleFailed, setInitialSampleFailed] = useState(false);
  const photosRef = useRef<PhotoItem[]>([]);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);
  useEffect(() => {
    return () => {
      for (const p of photosRef.current) {
        disposePhotoVideo(p);
      }
    };
  }, []);
  const [darkroomVideoPlaying, setDarkroomVideoPlaying] = useState(true);
  const [darkroomVideoExportProgress, setDarkroomVideoExportProgress] = useState<{
    percent: number;
    remainingSec: number;
    totalSec: number;
  } | null>(null);
  const cancelDarkroomVideoExportRef = useRef(false);
  const darkroomRecorderRef = useRef<MediaRecorder | null>(null);
  const videoFrameCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [activePhotoId, setActivePhotoId] = useState<string>('');
  const [filterSelectedOnly, setFilterSelectedOnly] = useState(false);
  const [customPresets, setCustomPresets] = useState<LutPreset[]>([]);
  const [category, setCategory] = useState<PresetCategory>('featured');

  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('color');
  const [splitMode, setSplitMode] = useState(false);
  const [splitPos, setSplitPos] = useState(50);
  // Filter-switch crossfade state for the live preview (see render effect).
  const lastPreviewLutRef = useRef<{ lut: Lut3D; key: string; photoId: string } | null>(null);
  const lutFadeRef = useRef<{ fromLut: Lut3D; fromKey: string; startedAt: number } | null>(null);
  const [lutFadeTick, setLutFadeTick] = useState(0);
  const splitHintRafRef = useRef<number | null>(null);
  const [draggingSplit, setDraggingSplit] = useState(false);
  const [peekOriginal, setPeekOriginal] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [panning, setPanning] = useState(false);
  const [cropDrag, setCropDrag] = useState<CropHandle | null>(null);
  const [straightening, setStraightening] = useState(false);

  const [exportFormat, setExportFormat] = useState<ExportFormat>('image/jpeg');

  const [relightOpen, setRelightOpen] = useState(false);
  const [showRelightGuide, setShowRelightGuide] = useState(true);
  const [draggingRelight, setDraggingRelight] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [hslOpen, setHslOpen] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [lutGridOpen, setLutGridOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [mobileExportMenuOpen, setMobileExportMenuOpen] = useState(false);
  const [mobileMoreMenuOpen, setMobileMoreMenuOpen] = useState(false);
  const [desktopBatchMenuOpen, setDesktopBatchMenuOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTabId>('lut');
  const [mobileBatchOpen, setMobileBatchOpen] = useState(false);
  const [canPickDirectory, setCanPickDirectory] = useState(false);
  const [historyNav, setHistoryNav] = useState({ canUndo: false, canRedo: false });

  const [histogram, setHistogram] = useState<HistogramData>({ r: [], g: [], b: [], luma: [] });
  const [toast, setToast] = useState('');
  // Toast exit animation: 'leaving' plays the slide-down before unmount;
  // toastSeq re-keys the element so each new message replays the entrance.
  const [toastLeaving, setToastLeaving] = useState(false);
  const [toastSeq, setToastSeq] = useState(0);
  const [busyText, setBusyText] = useState('');
  // Photo/video import progress. `committed` counts items already shown in
  // the darkroom (the first one is shown as soon as it decodes, the rest
  // stream in), so the UI can tell "nothing yet" from "loading the rest".
  const [importProgress, setImportProgress] = useState<{
    done: number;
    total: number;
    committed: number;
  } | null>(null);
  const [gpuActive, setGpuActive] = useState(true);
  const [previewMaxEdge, setPreviewMaxEdge] = useState(PREVIEW_MAX_EDGE);
  const [highResVersion, setHighResVersion] = useState(0);
  const [sampleCacheVersion, setSampleCacheVersion] = useState(0);
  const [lutCacheVersion, setLutCacheVersion] = useState(0);
  const [faceAiEnabled, setFaceAiEnabled] = useState(false);
  const [faceStatus, setFaceStatus] = useState<'idle' | 'loading' | 'detected' | 'no-face' | 'error'>('idle');
  const [faceVersion, setFaceVersion] = useState(0);
  const [beautyBrushMode, setBeautyBrushMode] = useState<'none' | 'spot' | 'wrinkle'>('none');
  const [beautyBrushSize, setBeautyBrushSize] = useState(20); // 10..48 -> 0.010..0.048 of short edge
  const [beautyBrushHover, setBeautyBrushHover] = useState<{ x: number; y: number } | null>(null);
  const [beautyWrinkleStroke, setBeautyWrinkleStroke] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [exportUpscale2x, setExportUpscale2x] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cubeInputRef = useRef<HTMLInputElement>(null);
  const watermarkInputRef = useRef<HTMLInputElement>(null);
  const faceCacheRef = useRef<Map<string, FaceGeometry>>(new Map());
  const displayCanvasRef = useRef<HTMLCanvasElement>(null);
  const originalCanvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const stageWrapperRef = useRef<HTMLDivElement>(null);
  const panStartRef = useRef({ clientX: 0, clientY: 0, panX: 0, panY: 0 });
  const cropDragStartRef = useRef<{
    clientX: number;
    clientY: number;
    rect: CropRect;
    boxW: number;
    boxH: number;
  } | null>(null);

  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const geomCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const beautyCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const beautyCacheKeyRef = useRef<string>('');
  const glRendererRef = useRef<WebGLLutRenderer | null>(null);
  const thumbRendererRef = useRef<WebGLLutRenderer | null>(null);
  const thumbCanvasMapRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const mobileThumbCanvasMapRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const gridThumbCanvasMapRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const sampleCacheRef = useRef<Map<SampleCategory, PhotoItem>>(new Map());
  const sampleLoadingRef = useRef<Map<SampleCategory, Promise<PhotoItem | null>>>(new Map());
  const activeHighResRef = useRef<{ photoId: string; canvas: HTMLCanvasElement } | null>(null);
  const handleFilesRef = useRef<(fileList: FileList | File[]) => Promise<void>>(async () => {});
  const toastTimerRef = useRef<number | null>(null);
  const nextIdRef = useRef(1);

  const photoHistoryRef = useRef<Map<string, { stack: EditSnapshot[]; index: number }>>(new Map());
  const historyDebounceRef = useRef<number | null>(null);
  const isRestoringHistoryRef = useRef(false);
  const isDialDraggingRef = useRef(false);
  const latestSnapshotRef = useRef<EditSnapshot | null>(null);

  const allPresets = useMemo(() => [...BUILTIN_PRESETS, ...customPresets], [customPresets]);

  const activePhoto = useMemo(
    () => photos.find((p) => p.id === activePhotoId) ?? photos[0] ?? null,
    [photos, activePhotoId],
  );

  const selectedPresetId = activePhoto?.presetId ?? BUILTIN_PRESETS[0].id;
  const adjustments = activePhoto?.adjustments ?? INITIAL_DEFAULT_ADJUSTMENTS;

  const selectedPreset = useMemo(
    () => allPresets.find((p) => p.id === selectedPresetId) ?? BUILTIN_PRESETS[0],
    [allPresets, selectedPresetId],
  );
  // Loading state for the first screen: no photo yet means the sample is
  // still loading (or failed), and the selected preset's LUT may still be
  // downloading. Both are shown explicitly instead of a black stage.
  const isInitialLoading = !activePhoto;
  const isSelectedLutLoading = Boolean(selectedPreset.lutUrl && !getCachedPresetLut(selectedPreset));
  const visiblePresets = useMemo(() => {
    if (category === 'favorites') return allPresets.filter((p) => favoriteIds.includes(p.id));
    if (category === 'featured') return BUILTIN_PRESETS.filter((p) => p.featured);
    if (category === 'custom') return customPresets;
    return BUILTIN_PRESETS.filter((p) => p.category === category);
  }, [category, customPresets, allPresets, favoriteIds]);

  const batchStripRef = useRef<HTMLDivElement>(null);
  const categoryPillsRef = useRef<HTMLDivElement>(null);
  const lutStripRef = useRef<HTMLDivElement>(null);

  const batchScroll = useHorizontalScroll(batchStripRef, `${photos.length}-${filterSelectedOnly}`);
  const categoryScroll = useHorizontalScroll(categoryPillsRef, `${customPresets.length}-${favoriteIds.length}`);
  const lutScroll = useHorizontalScroll(lutStripRef, `${category}-${visiblePresets.length}`);

  const updateActivePhoto = useCallback(
    (updater: (photo: PhotoItem) => PhotoItem) => {
      if (!activePhoto) return;
      const targetId = activePhoto.id;
      setPhotos((prev) =>
        prev.map((p) => {
          if (p.id !== targetId) return p;
          const updated = updater(p);
          if (updated.isSample && updated.sampleCategory) {
            sampleCacheRef.current.set(updated.sampleCategory, updated);
          }
          return updated;
        }),
      );
    },
    [activePhoto],
  );

  const showToast = useCallback((msg: string, durationMs = 3600) => {
    setToast(msg);
    setToastLeaving(false);
    setToastSeq((n) => n + 1);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastLeaving(true);
      toastTimerRef.current = window.setTimeout(() => {
        setToast('');
        setToastLeaving(false);
      }, TOAST_EXIT_MS);
    }, durationMs);
  }, []);

  const toggleFavoritePreset = useCallback(
    (presetId: string) => {
      setFavoriteIds((prev) => {
        const exists = prev.includes(presetId);
        const next = exists ? prev.filter((id) => id !== presetId) : [presetId, ...prev];
        try {
          window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage quota errors
        }
        return next;
      });
    },
    [],
  );

  // Initialize shared WebGL renderers & load saved favorites once on mount
  useEffect(() => {
    const mainGlCanvas = document.createElement('canvas');
    glCanvasRef.current = mainGlCanvas;
    const mainRenderer = new WebGLLutRenderer(mainGlCanvas);
    glRendererRef.current = mainRenderer;

    const thumbGlCanvas = document.createElement('canvas');
    thumbRendererRef.current = new WebGLLutRenderer(thumbGlCanvas);

    const raf = window.requestAnimationFrame(() => {
      setGpuActive(mainRenderer.isWebGLReady());
      setCanPickDirectory(typeof (window as WindowWithDirPicker).showDirectoryPicker === 'function');
      const maxTex = mainRenderer.getMaxTextureSize();
      const dpr = window.devicePixelRatio || 1;
      const targetEdge = Math.min(dpr >= 1.5 ? 3200 : PREVIEW_MAX_EDGE, maxTex);
      setPreviewMaxEdge(Math.max(1600, targetEdge));
      try {
        const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            setFavoriteIds(parsed.filter((x): x is string => typeof x === 'string'));
          }
        }
      } catch {
        // Ignore malformed localStorage
      }
    });

    return () => {
      window.cancelAnimationFrame(raf);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (historyDebounceRef.current) window.clearTimeout(historyDebounceRef.current);
      mainRenderer.dispose();
      thumbRendererRef.current?.dispose();
      glRendererRef.current = null;
      thumbRendererRef.current = null;
      disposeSharedExportRenderer();
    };
  }, []);

  const gpuWarnedRef = useRef(false);
  useEffect(() => {
    if (gpuActive || gpuWarnedRef.current) return;
    gpuWarnedRef.current = true;
    showToast('此裝置無法使用 WebGL，已改 CPU 預覽；人像美顏需要 WebGL', 6000);
  }, [gpuActive, showToast]);

  // Auto-scroll active photo thumbnail into view when switching photos
  useEffect(() => {
    const container = batchStripRef.current;
    if (!container || !activePhotoId) return;
    const activeEl = container.querySelector('.batch-thumb.active') as HTMLElement | null;
    activeEl?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
  }, [activePhotoId]);

  // Auto-scroll active LUT card into view when switching presets
  useEffect(() => {
    const container = lutStripRef.current;
    if (!container || !selectedPresetId) return;
    const activeEl = container.querySelector('.lut-card.active') as HTMLElement | null;
    activeEl?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
  }, [selectedPresetId, category]);

  const loadSamplePhoto = useCallback((sampleCat: SampleCategory): Promise<PhotoItem | null> => {
    const cached = sampleCacheRef.current.get(sampleCat);
    if (cached) return Promise.resolve(cached);

    const inflight = sampleLoadingRef.current.get(sampleCat);
    if (inflight) return inflight;

    const meta = CATEGORY_SAMPLES[sampleCat];
    const promise = new Promise<PhotoItem | null>((resolve) => {
      const img = new Image();
      img.onload = () => {
        const preview = makeScaledCanvas(img, img.naturalWidth, img.naturalHeight, PREVIEW_MAX_EDGE);
        const thumb = makeScaledCanvas(img, img.naturalWidth, img.naturalHeight, THUMB_MAX_EDGE);
        const item: PhotoItem = {
          id: `sample-${sampleCat}`,
          name: meta.label,
          original: img,
          width: img.naturalWidth,
          height: img.naturalHeight,
          preview,
          thumb,
          thumbUrl: thumb.toDataURL('image/jpeg', 0.8),
          isSample: true,
          sampleCategory: sampleCat,
          presetId: BUILTIN_PRESETS[0].id,
          adjustments: { ...INITIAL_DEFAULT_ADJUSTMENTS },
          crop: createDefaultCropState(),
          frame: { ...DEFAULT_PHOTO_FRAME },
        };
        sampleCacheRef.current.set(sampleCat, item);
        sampleLoadingRef.current.delete(sampleCat);
        setSampleCacheVersion((v) => v + 1);
        resolve(item);
      };
      img.onerror = () => {
        sampleLoadingRef.current.delete(sampleCat);
        resolve(null);
      };
      img.src = meta.src;
    });

    sampleLoadingRef.current.set(sampleCat, promise);
    return promise;
  }, []);

  // Load ONLY the initial category sample image on startup (other categories load on-demand when switched)
  useEffect(() => {
    let cancelled = false;
    const initialCat = getSampleCategoryForPreset(BUILTIN_PRESETS[0]);

    loadSamplePhoto(initialCat).then((sampleItem) => {
      if (cancelled) return;
      if (!sampleItem) {
        setInitialSampleFailed(true);
        return;
      }
      setPhotos((prev) => (prev.length === 0 || prev.every((p) => p.isSample) ? [sampleItem] : prev));
      setActivePhotoId((prev) => (prev && !prev.startsWith('sample-') ? prev : sampleItem.id));
    });

    return () => {
      cancelled = true;
    };
  }, [loadSamplePhoto]);

  const zoomRef = useRef(zoom);
  const panRef = useRef(pan);
  const pinchRef = useRef<{
    dist0: number;
    midX0: number;
    midY0: number;
    zoom0: number;
    panX0: number;
    panY0: number;
  } | null>(null);
  const [pinching, setPinching] = useState(false);

  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  useEffect(() => {
    panRef.current = pan;
  }, [pan]);

  // Clamp pan to the stage so a zoomed-in photo can never be dragged
  // completely out of view (previously a ~300px drag at 150% left only a
  // narrow strip of the photo). The wrapper's bounding rect is scaled by
  // the zoom transform, so divide it back out to get the unscaled size.
  const clampPanForStage = useCallback((nextPan: { x: number; y: number }, nextZoom: number) => {
    const stage = stageRef.current;
    const wrapper = stageWrapperRef.current;
    if (!stage || !wrapper || !(nextZoom > 1)) return { x: 0, y: 0 };
    const stageRect = stage.getBoundingClientRect();
    const wrapperRect = wrapper.getBoundingClientRect();
    const imgW = wrapperRect.width / Math.max(0.01, nextZoom);
    const imgH = wrapperRect.height / Math.max(0.01, nextZoom);
    return clampPan(nextPan, nextZoom, stageRect.width, stageRect.height, imgW, imgH);
  }, []);

  // Re-clamp pan whenever zoom changes (wheel / buttons / keyboard / pinch):
  // a pan that was valid at 150% may be out of bounds at 125%. This is
  // done at each zoom-change site instead of in an effect, so the clamp
  // never triggers a cascading render.
  const clampPanAfterZoom = useCallback(
    (nextZoom: number) => {
      if (nextZoom <= 1) {
        setPan({ x: 0, y: 0 });
        return;
      }
      setPan((prev) => {
        const clamped = clampPanForStage(prev, nextZoom);
        return clamped.x === prev.x && clamped.y === prev.y ? prev : clamped;
      });
    },
    [clampPanForStage],
  );

  const applyZoom = useCallback(
    (nextZoom: number) => {
      const clamped = Math.round(Math.max(0.5, Math.min(4, nextZoom)) * 100) / 100;
      setZoom(clamped);
      clampPanAfterZoom(clamped);
    },
    [clampPanAfterZoom],
  );

  const resetZoom = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  // Mouse wheel & two-finger touch pinch-to-zoom on main canvas stage
  useEffect(() => {
    if (studioMode !== 'darkroom') return;
    const el = stageRef.current;
    if (!el) return;

    const onWheel = (e: globalThis.WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      const next = Math.round(Math.max(0.5, Math.min(4, zoomRef.current * factor)) * 100) / 100;
      zoomRef.current = next;
      setZoom(next);
      clampPanAfterZoom(next);
    };

    const onTouchStart = (e: globalThis.TouchEvent) => {
      if (e.touches.length !== 2) return;
      e.preventDefault();
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist0 = Math.max(10, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY));
      const midX0 = (t0.clientX + t1.clientX) * 0.5;
      const midY0 = (t0.clientY + t1.clientY) * 0.5;
      pinchRef.current = {
        dist0,
        midX0,
        midY0,
        zoom0: zoomRef.current,
        panX0: panRef.current.x,
        panY0: panRef.current.y,
      };
      setPinching(true);
      setPanning(false);
      setDraggingSplit(false);
      setDraggingRelight(false);
      setCropDrag(null);
      cropDragStartRef.current = null;
    };

    const onTouchMove = (e: globalThis.TouchEvent) => {
      const p = pinchRef.current;
      if (!p || e.touches.length !== 2) return;
      e.preventDefault();
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.max(10, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY));
      const mx = (t0.clientX + t1.clientX) * 0.5;
      const my = (t0.clientY + t1.clientY) * 0.5;
      const nextZoom = Math.round(Math.max(0.5, Math.min(4, p.zoom0 * (dist / p.dist0))) * 100) / 100;
      zoomRef.current = nextZoom;
      setZoom(nextZoom);

      if (nextZoom <= 1) {
        panRef.current = { x: 0, y: 0 };
        setPan({ x: 0, y: 0 });
      } else {
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.5;
        const ratio = nextZoom / Math.max(0.01, p.zoom0);
        const nextPan = clampPan(
          {
            x: mx - cx - (p.midX0 - cx - p.panX0) * ratio,
            y: my - cy - (p.midY0 - cy - p.panY0) * ratio,
          },
          nextZoom,
          rect.width,
          rect.height,
          // The wrapper rect is zoom-scaled; divide back out for the
          // unscaled image size. Fall back to the stage size if absent.
          (stageWrapperRef.current?.getBoundingClientRect().width ?? rect.width) / Math.max(0.01, nextZoom),
          (stageWrapperRef.current?.getBoundingClientRect().height ?? rect.height) / Math.max(0.01, nextZoom),
        );
        panRef.current = nextPan;
        setPan(nextPan);
      }
    };

    const onTouchEnd = (e: globalThis.TouchEvent) => {
      if (e.touches.length < 2 && pinchRef.current) {
        pinchRef.current = null;
        setPinching(false);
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
  }, [studioMode, clampPanAfterZoom]);

  const isCropMode = inspectorTab === 'crop';
  const activeCrop = activePhoto?.crop ?? DEFAULT_CROP_STATE;
  const activeFrame = activePhoto?.frame ?? DEFAULT_PHOTO_FRAME;
  const { frameStyle, dateStamp, showExif, captionText, dateText } = activeFrame;
  const activeWatermark: WatermarkSettings = activeFrame.watermark ?? DEFAULT_WATERMARK;

  const updateActiveFrame = useCallback(
    (patch: Partial<PhotoFrameSettings>) => {
      updateActivePhoto((p) => ({
        ...p,
        frame: { ...(p.frame ?? DEFAULT_PHOTO_FRAME), ...patch },
      }));
    },
    [updateActivePhoto],
  );

  const updateActiveWatermark = useCallback(
    (patch: Partial<WatermarkSettings>) => {
      updateActivePhoto((p) => {
        const curFrame = p.frame ?? DEFAULT_PHOTO_FRAME;
        const curWm = curFrame.watermark ?? DEFAULT_WATERMARK;
        return {
          ...p,
          frame: {
            ...curFrame,
            watermark: { ...curWm, ...patch },
          },
        };
      });
    },
    [updateActivePhoto],
  );

  const handleWatermarkImageChange = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const { bitmap, width, height } = await loadImageFile(file);
        try {
          const logoCanvas = makeScaledCanvas(bitmap, width, height, 1024);
          updateActiveWatermark({
            enabled: true,
            type: 'image',
            imageCanvas: logoCanvas,
            imageName: file.name.replace(/\.[^.]+$/, ''),
          });
          showToast(`已載入圖片浮水印：${file.name}`, 2400);
        } finally {
          bitmap.close();
        }
      } catch {
        showToast('無法讀取浮水印圖片，請確認為 PNG / WebP / JPG', 4000);
      }
    },
    [updateActiveWatermark, showToast],
  );

  const handleApplyFrameToSelected = useCallback(() => {
    if (!activePhoto) return;
    const src = activePhoto.frame ?? DEFAULT_PHOTO_FRAME;
    const srcWm = src.watermark ?? DEFAULT_WATERMARK;
    let count = 0;
    setPhotos((prev) =>
      prev.map((p) => {
        if (p.isSample || p.selected === false) return p;
        count += 1;
        return {
          ...p,
          frame: {
            ...(p.frame ?? DEFAULT_PHOTO_FRAME),
            frameStyle: src.frameStyle,
            dateStamp: src.dateStamp,
            showExif: src.showExif,
            captionText: src.captionText,
            dateText: src.dateText,
            watermark: { ...srcWm },
          },
        };
      }),
    );
    showToast(`已套用相框／浮水印到 ${Math.max(1, count)} 張照片`, 2800);
  }, [activePhoto, showToast]);

  const getEffectiveDateText = useCallback((photo: PhotoItem | null) => {
    const customDate = photo?.frame?.dateText?.trim();
    if (customDate) return customDate;
    return formatExifQuartzDate(photo?.exif) ?? formatQuartzDate();
  }, []);

  const getEffectiveExifText = useCallback((photo: PhotoItem | null) => {
    const f = photo?.frame ?? DEFAULT_PHOTO_FRAME;
    if (!f.showExif) return '';
    if (f.frameStyle !== 'gallery' && f.frameStyle !== 'polaroid') return '';
    return formatExifSummary(photo?.exif);
  }, []);

  // Sync Undo/Redo history independently per photo (debounced 280ms so continuous drags merge into 1 step)
  const syncHistoryNavForPhoto = useCallback((photoId: string | null) => {
    if (!photoId) {
      setHistoryNav({ canUndo: false, canRedo: false });
      return;
    }
    const entry = photoHistoryRef.current.get(photoId);
    if (!entry) {
      setHistoryNav({ canUndo: false, canRedo: false });
      return;
    }
    setHistoryNav({
      canUndo: entry.index > 0,
      canRedo: entry.index >= 0 && entry.index < entry.stack.length - 1,
    });
  }, []);

  const pushPhotoSnapshot = useCallback(
    (snap: EditSnapshot, updateNavForId?: string) => {
      const existing = photoHistoryRef.current.get(snap.photoId) ?? { stack: [], index: -1 };
      const cur = existing.index >= 0 ? existing.stack[existing.index] : null;
      if (cur && JSON.stringify(cur) === JSON.stringify(snap)) {
        if (updateNavForId === snap.photoId) syncHistoryNavForPhoto(snap.photoId);
        return;
      }
      const trimmed = existing.stack.slice(0, existing.index + 1);
      trimmed.push(snap);
      if (trimmed.length > MAX_HISTORY) {
        trimmed.shift();
      }
      photoHistoryRef.current.set(snap.photoId, { stack: trimmed, index: trimmed.length - 1 });
      if (updateNavForId === snap.photoId) syncHistoryNavForPhoto(snap.photoId);
    },
    [syncHistoryNavForPhoto],
  );

  // Commit the current state to history immediately, instead of waiting
  // for the 280ms debounce. Undo/Redo and mode switches call this first:
  // otherwise a change made <280ms ago is not in the stack yet, so Undo
  // would jump over it (or land on a step that looks identical) and the
  // change could never be redone to.
  const flushHistorySnapshot = useCallback(() => {
    if (historyDebounceRef.current) {
      window.clearTimeout(historyDebounceRef.current);
      historyDebounceRef.current = null;
    }
    const snap = latestSnapshotRef.current;
    if (snap && !isRestoringHistoryRef.current) {
      pushPhotoSnapshot(snap, snap.photoId);
    }
  }, [pushPhotoSnapshot]);

  // Darkroom <-> collage crossfades through the View Transitions API where
  // supported (flushSync makes React commit inside the transition callback).
  const setStudioModeAnimated = useCallback((mode: 'darkroom' | 'collage') => {
    withViewTransition(() => {
      flushSync(() => setStudioMode(mode));
    });
  }, []);

  // Switching darkroom <-> collage must not discard a pending (debounced)
  // history step: flush first so the state before the switch stays undoable
  // and a later Undo never lands on a stale pre-switch snapshot.
  const switchStudioMode = useCallback(
    (mode: 'darkroom' | 'collage') => {
      if (mode === studioMode) return;
      flushHistorySnapshot();
      setStudioModeAnimated(mode);
    },
    [flushHistorySnapshot, setStudioModeAnimated, studioMode],
  );

  const applySnapshot = useCallback((snap: EditSnapshot) => {
    isRestoringHistoryRef.current = true;
    setPhotos((prev) =>
      prev.map((p) => {
        if (p.id !== snap.photoId) return p;
        const updated: PhotoItem = {
          ...p,
          presetId: snap.presetId,
          adjustments: { ...snap.adjustments },
          crop: { ...snap.crop, rect: { ...snap.crop.rect } },
          frame: { ...snap.frame },
        };
        if (updated.isSample && updated.sampleCategory) {
          sampleCacheRef.current.set(updated.sampleCategory, updated);
        }
        return updated;
      }),
    );
    window.setTimeout(() => {
      isRestoringHistoryRef.current = false;
    }, 360);
  }, []);

  const handleUndo = useCallback(() => {
    if (!activePhoto) return;
    // Commit the current state first so Undo steps back from where the
    // user actually is, not from the last debounced snapshot.
    flushHistorySnapshot();
    const entry = photoHistoryRef.current.get(activePhoto.id);
    if (!entry || entry.index <= 0) return;
    const current = entry.stack[entry.index];
    // Skip steps that would change nothing the user can see (e.g. only the
    // crop aspect label changed while the crop rect stayed the same, which
    // previously made the first Undo look like it did nothing).
    let target = entry.index - 1;
    while (target > 0 && snapshotsLookSame(current, entry.stack[target])) {
      target -= 1;
    }
    if (snapshotsLookSame(current, entry.stack[target])) {
      showToast('已經是最早的調整，沒有可以還原的變化', 2000);
      return;
    }
    const labels = describeSnapshotChange(current, entry.stack[target]);
    entry.index = target;
    applySnapshot(entry.stack[entry.index]);
    syncHistoryNavForPhoto(activePhoto.id);
    showToast(labels.length > 0 ? `已還原：${labels.join('、')} (Undo)` : '已還原上一步 (Undo)', 1800);
  }, [activePhoto, applySnapshot, flushHistorySnapshot, showToast, syncHistoryNavForPhoto]);

  const handleRedo = useCallback(() => {
    if (!activePhoto) return;
    flushHistorySnapshot();
    const entry = photoHistoryRef.current.get(activePhoto.id);
    if (!entry || entry.index >= entry.stack.length - 1) return;
    const current = entry.stack[entry.index];
    let target = entry.index + 1;
    while (target < entry.stack.length - 1 && snapshotsLookSame(current, entry.stack[target])) {
      target += 1;
    }
    if (snapshotsLookSame(current, entry.stack[target])) {
      showToast('已經是最新狀態，沒有可以重做的變化', 2000);
      return;
    }
    const labels = describeSnapshotChange(current, entry.stack[target]);
    entry.index = target;
    applySnapshot(entry.stack[entry.index]);
    syncHistoryNavForPhoto(activePhoto.id);
    showToast(labels.length > 0 ? `已重做：${labels.join('、')} (Redo)` : '已重做 (Redo)', 1800);
  }, [activePhoto, applySnapshot, flushHistorySnapshot, showToast, syncHistoryNavForPhoto]);

  // Update Undo/Redo button availability when switching between photos
  useEffect(() => {
    const id = activePhoto?.id ?? null;
    const raf = window.requestAnimationFrame(() => syncHistoryNavForPhoto(id));
    return () => window.cancelAnimationFrame(raf);
  }, [activePhoto?.id, syncHistoryNavForPhoto]);

  useEffect(() => {
    if (!activePhoto || isRestoringHistoryRef.current) return;
    const photoId = activePhoto.id;
    const snap: EditSnapshot = {
      presetId: selectedPresetId,
      adjustments: { ...adjustments },
      photoId,
      crop: { ...activeCrop, rect: { ...activeCrop.rect } },
      frame: { ...activeFrame },
    };
    latestSnapshotRef.current = snap;

    const existing = photoHistoryRef.current.get(photoId);
    if (!existing || existing.stack.length === 0) {
      const raf = window.requestAnimationFrame(() => pushPhotoSnapshot(snap, photoId));
      return () => window.cancelAnimationFrame(raf);
    }

    if (isDialDraggingRef.current) return;

    if (historyDebounceRef.current) window.clearTimeout(historyDebounceRef.current);
    historyDebounceRef.current = window.setTimeout(() => {
      pushPhotoSnapshot(snap, photoId);
    }, 280);
    return () => {
      if (historyDebounceRef.current) {
        window.clearTimeout(historyDebounceRef.current);
        historyDebounceRef.current = null;
      }
    };
  }, [activePhoto, activeCrop, activeFrame, selectedPresetId, adjustments, pushPhotoSnapshot]);

  const handleDialDragStart = useCallback(() => {
    isDialDraggingRef.current = true;
    if (historyDebounceRef.current) {
      window.clearTimeout(historyDebounceRef.current);
      historyDebounceRef.current = null;
    }
  }, []);

  const handleDialCommit = useCallback(() => {
    isDialDraggingRef.current = false;
    if (historyDebounceRef.current) {
      window.clearTimeout(historyDebounceRef.current);
      historyDebounceRef.current = null;
    }
    window.requestAnimationFrame(() => {
      const snap = latestSnapshotRef.current;
      if (snap && !isRestoringHistoryRef.current) {
        pushPhotoSnapshot(snap, snap.photoId);
      }
    });
  }, [pushPhotoSnapshot]);

  const getCropCacheKey = useCallback((c: CropState) => {
    return `${c.rotate90}:${c.flipH ? 1 : 0}:${c.flipV ? 1 : 0}:${c.straighten.toFixed(1)}:${c.rect.x.toFixed(3)},${c.rect.y.toFixed(3)},${c.rect.w.toFixed(3)},${c.rect.h.toFixed(3)}`;
  }, []);

  const detectAndCacheFace = useCallback(
    async (photo: PhotoItem, silent = false): Promise<FaceGeometry> => {
      const cacheKey = `${photo.id}:${getCropCacheKey(photo.crop)}`;
      const cached = faceCacheRef.current.get(cacheKey);
      if (cached) {
        if (!silent) setFaceStatus(cached.detected ? 'detected' : 'no-face');
        return cached;
      }

      if (!silent) {
        setFaceStatus(isFaceModelLoaded() ? 'loading' : 'loading');
      }
      try {
        const srcCanvas = !isCropDefault(photo.crop)
          ? renderGeometryCanvas(photo.preview, photo.preview.width, photo.preview.height, photo.crop, true)
          : photo.preview;
        const geom = await detectFaceGeometry(srcCanvas);
        faceCacheRef.current.set(cacheKey, geom);
        setFaceVersion((v) => v + 1);
        if (!silent) {
          setFaceStatus(geom.detected ? 'detected' : 'no-face');
        }
        return geom;
      } catch {
        if (!silent) {
          setFaceStatus('error');
          showToast('本機 AI 人臉模型載入失敗，請確認網路連線後重試', 4500);
        }
        return EMPTY_FACE_GEOMETRY;
      }
    },
    [getCropCacheKey, showToast],
  );

  const handleEnableFaceDetect = useCallback(() => {
    if (activePhoto?.mediaType === 'video') return;
    setFaceAiEnabled(true);
    if (activePhoto) {
      void detectAndCacheFace(activePhoto, false);
    }
  }, [activePhoto, detectAndCacheFace]);

  // Once user enables Beauty AI, automatically detect/update landmarks when switching photos or cropping
  useEffect(() => {
    if (!faceAiEnabled || !activePhoto || studioMode !== 'darkroom' || isCropMode) return;
    void detectAndCacheFace(activePhoto, false);
  }, [faceAiEnabled, activePhoto, activeCrop, studioMode, isCropMode, detectAndCacheFace]);

  const handleSelectMobileTab = useCallback((tab: MobileTabId) => {
    setMobileBatchOpen(false);
    setMobileTab(tab);
    if (tab === 'crop') setInspectorTab('crop');
    else if (tab === 'beauty') setInspectorTab('beauty');
    else if (tab === 'film') setInspectorTab('film');
    else if (tab === 'frame') setInspectorTab('export');
    else setInspectorTab('color');
  }, []);

  // Global clipboard paste (Ctrl/Cmd + V) to load copied images / screenshots directly
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const items = e.clipboardData?.items;
      if (!items || items.length === 0) return;
      const pastedImages: File[] = [];
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) {
            if (isHeicFile(f)) continue;
            const ext = f.type.includes('png') ? 'png' : f.type.includes('webp') ? 'webp' : 'jpg';
            const named =
              f.name && f.name !== 'image.png'
                ? f
                : new File([f], `clipboard_${Date.now()}_${i + 1}.${ext}`, { type: f.type });
            pastedImages.push(named);
          }
        }
      }
      if (pastedImages.length > 0) {
        e.preventDefault();
        void handleFilesRef.current(pastedImages);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  // Lazily fetch the selected preset's real .cube LUT FIRST so main canvas renders immediately
  useEffect(() => {
    if (getCachedPresetLut(selectedPreset) || !selectedPreset.lutUrl) return;
    let cancelled = false;
    void loadPresetLut(selectedPreset)
      .then(() => {
        if (!cancelled) setLutCacheVersion((v) => v + 1);
      })
      .catch(() => {
        if (cancelled) return;
        showToast(`濾鏡「${selectedPreset.name}」LUT 載入失敗，請檢查網路後再試`, 5000);
        setLutCacheVersion((v) => v + 1);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedPreset, showToast]);

  // After active LUT is ready, drip-feed remaining visible preset LUTs in batches of 3 via requestIdleCallback
  useEffect(() => {
    const missing = visiblePresets.filter(
      (p) => p.id !== selectedPreset.id && !getCachedPresetLut(p) && p.lutUrl,
    );
    if (missing.length === 0) return;

    let cancelled = false;
    let idleId: number | null = null;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let cursor = 0;
    const BATCH_SIZE = 3;

    const schedule = (fn: () => void) => {
      if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
        idleId = (window as Window & { requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number })
          .requestIdleCallback(fn, { timeout: 600 });
      } else {
        timerId = setTimeout(fn, 90);
      }
    };

    const runNextBatch = () => {
      if (cancelled || cursor >= missing.length) return;
      const batch = missing.slice(cursor, cursor + BATCH_SIZE);
      cursor += BATCH_SIZE;
      void Promise.all(batch.map((p) => loadPresetLut(p).catch(() => undefined))).then(() => {
        if (cancelled) return;
        setLutCacheVersion((v) => v + 1);
        if (cursor < missing.length) {
          schedule(runNextBatch);
        }
      });
    };

    const startAfterPrimary = async () => {
      if (selectedPreset.lutUrl && !getCachedPresetLut(selectedPreset)) {
        try {
          await loadPresetLut(selectedPreset);
        } catch {
          // Selected LUT failure is toasted by the dedicated load effect.
        }
      }
      if (!cancelled) {
        schedule(runNextBatch);
      }
    };

    void startAfterPrimary();

    return () => {
      cancelled = true;
      if (idleId !== null && typeof window !== 'undefined' && 'cancelIdleCallback' in window) {
        (window as Window & { cancelIdleCallback: (id: number) => void }).cancelIdleCallback(idleId);
      }
      if (timerId !== null) clearTimeout(timerId);
    };
  }, [visiblePresets, selectedPreset]);

  // Upgrade ONLY the currently active photo to a high-DPI preview (2880-3200px) on-demand,
  // keeping background batch photos lightweight for memory safety.
  useEffect(() => {
    if (!activePhoto || !activePhoto.file || activePhoto.mediaType === 'video') return;
    if (activeHighResRef.current?.photoId === activePhoto.id) return;

    const currentMax = Math.max(activePhoto.preview.width, activePhoto.preview.height);
    const nativeMax = Math.max(activePhoto.width, activePhoto.height);
    const targetMax = Math.min(previewMaxEdge, nativeMax);
    if (currentMax >= targetMax - 8) {
      activeHighResRef.current = { photoId: activePhoto.id, canvas: activePhoto.preview };
      return;
    }

    let cancelled = false;
    const photoId = activePhoto.id;
    const file = activePhoto.file;

    void loadImageFile(file)
      .then(({ bitmap, width, height }) => {
        if (cancelled) {
          bitmap.close();
          return;
        }
        const hiCanvas = makeScaledCanvas(bitmap, width, height, previewMaxEdge);
        bitmap.close();
        if (cancelled) return;
        activeHighResRef.current = { photoId, canvas: hiCanvas };
        glRendererRef.current?.invalidateSource();
        setHighResVersion((v) => v + 1);
      })
      .catch(() => {
        // Keep lightweight preview if decode fails
      });

    return () => {
      cancelled = true;
    };
  }, [activePhoto, previewMaxEdge]);

  // Render active photo via WebGL GPU (60fps) + non-destructive crop/straighten + optional frame & histogram
  useEffect(() => {
    if (studioMode !== 'darkroom') return;
    if (!activePhoto || !displayCanvasRef.current || !glRendererRef.current || !glCanvasRef.current) return;

    const raf = window.requestAnimationFrame(() => {
      const renderer = glRendererRef.current;
      const glCanvas = glCanvasRef.current;
      const displayCanvas = displayCanvasRef.current;
      if (!renderer || !glCanvas || !displayCanvas) return;

      const activePreview =
        activeHighResRef.current?.photoId === activePhoto.id
          ? activeHighResRef.current.canvas
          : activePhoto.preview;

      const needsGeom = !isCropDefault(activeCrop);
      let sourceCanvas: HTMLCanvasElement = activePreview;
      if (needsGeom) {
        if (!geomCanvasRef.current) {
          geomCanvasRef.current = document.createElement('canvas');
        }
        sourceCanvas = renderGeometryCanvas(
          activePreview,
          activePreview.width,
          activePreview.height,
          activeCrop,
          !isCropMode,
          geomCanvasRef.current,
        );
        renderer.invalidateSource();
      }

      const cachedLut = getCachedPresetLut(selectedPreset);
      const lut = cachedLut ?? getPresetLut(selectedPreset);
      const lutKey = `${selectedPreset.id}:${cachedLut ? 'ready' : 'loading'}`;
      const cropCacheKey = getCropCacheKey(activeCrop);
      const activeFaceGeom = !isCropMode
        ? (faceCacheRef.current.get(`${activePhoto.id}:${cropCacheKey}`) ?? EMPTY_FACE_GEOMETRY)
        : EMPTY_FACE_GEOMETRY;

      // Apply CPU Portrait Retouch (Frequency Separation, Auto Blemish, Wrinkles, Whitening, Teeth, Manual Brush)
      let renderSource: HTMLCanvasElement = sourceCanvas;
      const cpuBeautyActive = !isCropMode && hasActiveCpuBeauty(adjustments);
      if (cpuBeautyActive) {
        const retouchKey = `${getBeautyRetouchCacheKey(activePhoto.id, cropCacheKey, adjustments, activeFaceGeom)}@${sourceCanvas.width}x${sourceCanvas.height}`;
        if (!beautyCanvasRef.current) {
          beautyCanvasRef.current = document.createElement('canvas');
        }
        if (beautyCacheKeyRef.current !== retouchKey) {
          renderPortraitRetouchCanvas(
            sourceCanvas,
            sourceCanvas.width,
            sourceCanvas.height,
            adjustments,
            activeFaceGeom,
            beautyCanvasRef.current,
          );
          beautyCacheKeyRef.current = retouchKey;
          renderer.invalidateSource();
        }
        renderSource = beautyCanvasRef.current;
      } else if (beautyCacheKeyRef.current !== '') {
        beautyCacheKeyRef.current = '';
        renderer.invalidateSource();
      }
      const glAdjustments: ShaderAdjustments = cpuBeautyActive
        ? { ...adjustments, beautySmooth: 0 }
        : adjustments;

      // Filter switch → crossfade old look into new look over LUT_FADE_MS.
      // Only when the LUT changes on the same photo; switching photos snaps.
      const now = performance.now();
      const lastLut = lastPreviewLutRef.current;
      if (!lastLut || lastLut.key !== lutKey || lastLut.photoId !== activePhoto.id) {
        if (lastLut && lastLut.photoId === activePhoto.id && !prefersReducedMotion()) {
          lutFadeRef.current = { fromLut: lastLut.lut, fromKey: lastLut.key, startedAt: now };
        } else {
          lutFadeRef.current = null;
        }
        lastPreviewLutRef.current = { lut, key: lutKey, photoId: activePhoto.id };
      }
      const fade = lutFadeRef.current;
      const fadeMix = fade ? easeInOutCubic(transitionProgress(now, fade.startedAt, LUT_FADE_MS)) : 1;
      const lutFade: LutCrossfade | null =
        fade && fadeMix < 1 ? { fromLut: fade.fromLut, fromKey: fade.fromKey, mix: fadeMix } : null;
      if (fade && fadeMix >= 1) lutFadeRef.current = null;

      renderer.render(
        renderSource,
        renderSource.width,
        renderSource.height,
        lut,
        lutKey,
        glAdjustments,
        activeFaceGeom,
        lutFade,
      );

      // Update live histogram from graded image
      setHistogram(computeHistogram(glCanvas, 48));

      const effDate = getEffectiveDateText(activePhoto);
      const effExif = getEffectiveExifText(activePhoto);

      // Compose frame, date stamp & custom watermark if enabled (paused during interactive crop mode)
      const finalPreview =
        !isCropMode && (frameStyle !== 'none' || dateStamp || activeWatermark.enabled)
          ? composeFramedCanvas(glCanvas, {
              frame: frameStyle,
              dateStamp,
              caption: captionText || selectedPreset.nameEn,
              dateText: effDate,
              exifText: effExif,
              watermark: activeWatermark,
            })
          : glCanvas;

      displayCanvas.width = finalPreview.width;
      displayCanvas.height = finalPreview.height;
      const dCtx = displayCanvas.getContext('2d');
      if (dCtx) {
        dCtx.imageSmoothingEnabled = true;
        dCtx.imageSmoothingQuality = 'high';
        dCtx.clearRect(0, 0, displayCanvas.width, displayCanvas.height);
        dCtx.drawImage(finalPreview, 0, 0);
      }

      // Keep original overlay canvas synced (for split-compare & peek original)
      const origCanvas = originalCanvasRef.current;
      if (origCanvas) {
        const origFramed =
          !isCropMode && frameStyle !== 'none'
            ? composeFramedCanvas(sourceCanvas, {
                frame: frameStyle,
                dateStamp: false,
                caption: 'ORIGINAL',
                dateText: effDate,
                exifText: effExif,
              })
            : sourceCanvas;
        origCanvas.width = origFramed.width;
        origCanvas.height = origFramed.height;
        const oCtx = origCanvas.getContext('2d');
        if (oCtx) {
          oCtx.imageSmoothingEnabled = true;
          oCtx.imageSmoothingQuality = 'high';
          oCtx.clearRect(0, 0, origCanvas.width, origCanvas.height);
          oCtx.drawImage(origFramed, 0, 0);
        }
      }

      // Keep drawing frames until the crossfade finishes.
      if (lutFade) setLutFadeTick((t) => t + 1);
    });

    return () => window.cancelAnimationFrame(raf);
  }, [
    lutFadeTick,
    studioMode,
    activePhoto,
    activeCrop,
    isCropMode,
    selectedPreset,
    adjustments,
    frameStyle,
    dateStamp,
    captionText,
    activeWatermark,
    faceVersion,
    lutCacheVersion,
    highResVersion,
    getCropCacheKey,
    getEffectiveDateText,
    getEffectiveExifText,
  ]);

  // First time Before/After is turned on, the divider wiggles left-right once
  // so people discover it can be dragged. Remembered in localStorage; skipped
  // with reduced motion; cancelled the moment the user grabs the divider.
  const cancelSplitHint = useCallback(() => {
    if (splitHintRafRef.current !== null) {
      window.cancelAnimationFrame(splitHintRafRef.current);
      splitHintRafRef.current = null;
    }
  }, []);

  const splitHintVisible = splitMode && !!activePhoto && !isCropMode && !peekOriginal;
  useEffect(() => {
    if (!splitHintVisible) return;
    let seen = false;
    try {
      seen = window.localStorage.getItem(SPLIT_HINT_STORAGE_KEY) === '1';
      if (!seen) window.localStorage.setItem(SPLIT_HINT_STORAGE_KEY, '1');
    } catch {
      seen = true; // storage blocked: never risk replaying it every time
    }
    if (seen || prefersReducedMotion()) return;
    const startAt = performance.now() + 250;
    const tick = (now: number) => {
      const t = Math.max(0, Math.min(1, (now - startAt) / SPLIT_HINT_MS));
      // One damped sine wave: 50 → ~36 → ~60 → 50
      const offset = -15 * Math.sin(t * Math.PI * 2) * (1 - 0.45 * t);
      setSplitPos(50 + offset);
      if (t < 1) {
        splitHintRafRef.current = window.requestAnimationFrame(tick);
      } else {
        splitHintRafRef.current = null;
        setSplitPos(50);
      }
    };
    splitHintRafRef.current = window.requestAnimationFrame(tick);
    return cancelSplitHint;
  }, [splitHintVisible, cancelSplitHint]);

  const isActiveVideo = activePhoto?.mediaType === 'video';

  const updateActiveVideoTrim = useCallback(
    (rawStart: number, rawEnd: number) => {
      updateActivePhoto((p) => {
        if (p.mediaType !== 'video') return p;
        const dur = Math.max(0.5, p.duration ?? 5);
        let start = Math.max(0, Math.min(dur - 0.5, Math.round(rawStart * 10) / 10));
        let end = Math.max(start + 0.5, Math.min(dur, Math.round(rawEnd * 10) / 10));
        if (end - start > MAX_VIDEO_TRIM_SEC) {
          if (rawStart !== (p.trimStart ?? 0)) {
            end = Math.min(dur, Math.round((start + MAX_VIDEO_TRIM_SEC) * 10) / 10);
          } else {
            start = Math.max(0, Math.round((end - MAX_VIDEO_TRIM_SEC) * 10) / 10);
          }
        }
        if (p.videoEl) {
          p.videoEl.currentTime = start;
        }
        return { ...p, trimStart: start, trimEnd: end };
      });
    },
    [updateActivePhoto],
  );

  const toggleActiveVideoMute = useCallback(() => {
    updateActivePhoto((p) => {
      if (p.mediaType !== 'video') return p;
      const nextMuted = !(p.muted ?? false);
      if (p.videoEl) {
        p.videoEl.muted = nextMuted;
      }
      return { ...p, muted: nextMuted };
    });
  }, [updateActivePhoto]);

  // Pause all Darkroom videos when tab is hidden/minimized to prevent background playback & overheating
  const [isDarkroomPageVisible, setIsDarkroomPageVisible] = useState(true);
  useEffect(() => {
    const pauseAllDarkroomVideos = () => {
      for (const p of photosRef.current) {
        p.videoEl?.pause();
      }
    };
    const handleVisibility = () => {
      const visible = document.visibilityState === 'visible';
      setIsDarkroomPageVisible(visible);
      if (!visible) pauseAllDarkroomVideos();
    };
    const handlePageHide = () => {
      setIsDarkroomPageVisible(false);
      pauseAllDarkroomVideos();
    };
    const handlePageShow = () => {
      setIsDarkroomPageVisible(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('pageshow', handlePageShow);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, []);

  // Live WebGL 3D LUT video preview loop in Darkroom mode (24fps/720px on mobile, 30fps/1080px on desktop)
  useEffect(() => {
    if (studioMode !== 'darkroom' || !isActiveVideo || !activePhoto) return;
    const videoEl = photosRef.current.find((p) => p.id === activePhoto.id)?.videoEl;
    if (!videoEl) return;

    if (!darkroomVideoPlaying || !isDarkroomPageVisible || isCropMode || darkroomVideoExportProgress) {
      videoEl.pause();
      return;
    }

    const start = activePhoto.trimStart ?? 0;
    const end = activePhoto.trimEnd ?? Math.min(30, activePhoto.duration ?? 5);
    if (videoEl.currentTime < start || videoEl.currentTime >= end) {
      videoEl.currentTime = start;
    }
    videoEl.muted = Boolean(activePhoto.muted);
    void videoEl.play().catch(() => {
      videoEl.muted = true;
      void videoEl.play().catch(() => {});
    });

    let rafId = 0;
    let lastDraw = 0;
    const cachedLut = getCachedPresetLut(selectedPreset);
    const lut = cachedLut ?? getPresetLut(selectedPreset);
    const lutKey = `${selectedPreset.id}:${cachedLut ? 'ready' : 'loading'}`;
    const effDate = getEffectiveDateText(activePhoto);
    const effExif = getEffectiveExifText(activePhoto);

    const drawVideoFrame = (now: number) => {
      if (document.hidden) {
        videoEl.pause();
        return;
      }
      const isMobileViewport = window.innerWidth <= 960;
      const frameIntervalMs = isMobileViewport ? 41 : 33;
      if (now - lastDraw >= frameIntervalMs) {
        lastDraw = now;
        const renderer = glRendererRef.current;
        const glCanvas = glCanvasRef.current;
        const displayCanvas = displayCanvasRef.current;

        if (videoEl.currentTime < start - 0.08 || videoEl.currentTime >= end) {
          videoEl.currentTime = start;
        }
        if (videoEl.paused && darkroomVideoPlaying && !document.hidden) {
          void videoEl.play().catch(() => {});
        }

        if (renderer && glCanvas && displayCanvas && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
          const vw = videoEl.videoWidth;
          const vh = videoEl.videoHeight;
          const maxEdge = isMobileViewport ? 720 : 1080;
          const scale = Math.min(1, maxEdge / Math.max(vw, vh));
          const fw = Math.max(2, Math.round(vw * scale));
          const fh = Math.max(2, Math.round(vh * scale));

          if (!videoFrameCanvasRef.current) {
            videoFrameCanvasRef.current = document.createElement('canvas');
          }
          const frameCanvas = videoFrameCanvasRef.current;
          if (frameCanvas.width !== fw) frameCanvas.width = fw;
          if (frameCanvas.height !== fh) frameCanvas.height = fh;
          const fCtx = frameCanvas.getContext('2d');
          fCtx?.drawImage(videoEl, 0, 0, fw, fh);

          let sourceCanvas: HTMLCanvasElement = frameCanvas;
          if (!isCropDefault(activeCrop)) {
            if (!geomCanvasRef.current) {
              geomCanvasRef.current = document.createElement('canvas');
            }
            sourceCanvas = renderGeometryCanvas(frameCanvas, fw, fh, activeCrop, true, geomCanvasRef.current);
          }

          renderer.invalidateSource();
          renderer.render(
            sourceCanvas,
            sourceCanvas.width,
            sourceCanvas.height,
            lut,
            lutKey,
            adjustments,
            EMPTY_FACE_GEOMETRY,
          );

          const finalPreview =
            frameStyle !== 'none' || dateStamp || activeWatermark.enabled
              ? composeFramedCanvas(glCanvas, {
                  frame: frameStyle,
                  dateStamp,
                  caption: captionText || selectedPreset.nameEn,
                  dateText: effDate,
                  exifText: effExif,
                  watermark: activeWatermark,
                })
              : glCanvas;

          if (displayCanvas.width !== finalPreview.width) displayCanvas.width = finalPreview.width;
          if (displayCanvas.height !== finalPreview.height) displayCanvas.height = finalPreview.height;
          const dCtx = displayCanvas.getContext('2d');
          if (dCtx) {
            dCtx.clearRect(0, 0, displayCanvas.width, displayCanvas.height);
            dCtx.drawImage(finalPreview, 0, 0);
          }

          if (splitMode || peekOriginal) {
            const origCanvas = originalCanvasRef.current;
            if (origCanvas) {
              const origFramed =
                frameStyle !== 'none'
                  ? composeFramedCanvas(sourceCanvas, {
                      frame: frameStyle,
                      dateStamp: false,
                      caption: 'ORIGINAL',
                      dateText: effDate,
                      exifText: effExif,
                    })
                  : sourceCanvas;
              if (origCanvas.width !== origFramed.width) origCanvas.width = origFramed.width;
              if (origCanvas.height !== origFramed.height) origCanvas.height = origFramed.height;
              const oCtx = origCanvas.getContext('2d');
              if (oCtx) {
                oCtx.clearRect(0, 0, origCanvas.width, origCanvas.height);
                oCtx.drawImage(origFramed, 0, 0);
              }
            }
          }
        }
      }
      rafId = window.requestAnimationFrame(drawVideoFrame);
    };

    rafId = window.requestAnimationFrame(drawVideoFrame);
    return () => {
      window.cancelAnimationFrame(rafId);
      videoEl.pause();
    };
  }, [
    studioMode,
    isActiveVideo,
    activePhoto,
    darkroomVideoPlaying,
    isDarkroomPageVisible,
    isCropMode,
    darkroomVideoExportProgress,
    activeCrop,
    selectedPreset,
    adjustments,
    frameStyle,
    dateStamp,
    captionText,
    activeWatermark,
    splitMode,
    peekOriginal,
    lutCacheVersion,
    getEffectiveDateText,
    getEffectiveExifText,
  ]);

  // Render live GPU thumbnails for visible presets in < 5ms (desktop strip, mobile strip & grid modal)
  useEffect(() => {
    if (studioMode !== 'darkroom') return;
    if (!activePhoto || !thumbRendererRef.current) return;
    const renderer = thumbRendererRef.current;

    const drawAllThumbs = () => {
      for (const preset of visiblePresets) {
        const stripTarget = thumbCanvasMapRef.current.get(preset.id);
        const mobileTarget = mobileThumbCanvasMapRef.current.get(preset.id);
        const gridTarget = lutGridOpen ? gridThumbCanvasMapRef.current.get(preset.id) : undefined;
        if (!stripTarget && !mobileTarget && !gridTarget) continue;
        const sampleCat = getSampleCategoryForPreset(preset);
        const thumbSrc = activePhoto.isSample
          ? (sampleCacheRef.current.get(sampleCat)?.thumb ?? activePhoto.thumb)
          : activePhoto.thumb;
        const cachedLut = getCachedPresetLut(preset);
        const lut = cachedLut ?? getPresetLut(preset);
        const lutKey = `${preset.id}:${cachedLut ? 'ready' : 'loading'}`;
        renderer.render(thumbSrc, thumbSrc.width, thumbSrc.height, lut, lutKey, {
          ...DEFAULT_SHADER_ADJUSTMENTS,
          lutIntensity: preset.defaultIntensity,
          grain: 0,
          halation: (preset.defaultHalation ?? preset.recipe?.defaultHalation ?? 0) * 0.5,
          vignette: (preset.defaultVignette ?? preset.recipe?.defaultVignette ?? 0) * 0.6,
        });
        const rendered = renderer.getCanvas();
        if (stripTarget) {
          stripTarget.width = thumbSrc.width;
          stripTarget.height = thumbSrc.height;
          const ctx = stripTarget.getContext('2d');
          if (ctx) ctx.drawImage(rendered, 0, 0);
        }
        if (mobileTarget) {
          mobileTarget.width = thumbSrc.width;
          mobileTarget.height = thumbSrc.height;
          const mCtx = mobileTarget.getContext('2d');
          if (mCtx) mCtx.drawImage(rendered, 0, 0);
        }
        if (gridTarget) {
          gridTarget.width = thumbSrc.width;
          gridTarget.height = thumbSrc.height;
          const gCtx = gridTarget.getContext('2d');
          if (gCtx) gCtx.drawImage(rendered, 0, 0);
        }
      }
    };

    const raf = window.requestAnimationFrame(drawAllThumbs);
    return () => window.cancelAnimationFrame(raf);
  }, [
    studioMode,
    activePhoto,
    activePhotoId,
    category,
    photos.length,
    visiblePresets,
    sampleCacheVersion,
    lutCacheVersion,
    lutGridOpen,
    mobileTab,
  ]);

  // Select a LUT preset for the currently active photo only (switches matching category sample in sample mode)
  const handleSelectPreset = useCallback(
    (preset: LutPreset) => {
      const applyPresetToAdj = (prev: ShaderAdjustments): ShaderAdjustments => ({
        ...prev,
        lutIntensity: preset.defaultIntensity,
        grain: preset.defaultGrain ?? preset.recipe?.defaultGrain ?? 0,
        halation: preset.defaultHalation ?? preset.recipe?.defaultHalation ?? 0,
        vignette: preset.defaultVignette ?? preset.recipe?.defaultVignette ?? 0,
      });

      updateActivePhoto((p) => ({
        ...p,
        presetId: preset.id,
        adjustments: applyPresetToAdj(p.adjustments),
      }));

      if (activePhoto?.isSample) {
        const targetSampleCat = getSampleCategoryForPreset(preset);
        if (activePhoto.sampleCategory !== targetSampleCat) {
          void loadSamplePhoto(targetSampleCat).then((sampleItem) => {
            if (!sampleItem) return;
            const syncedSample: PhotoItem = {
              ...sampleItem,
              presetId: preset.id,
              adjustments: applyPresetToAdj(activePhoto.adjustments),
            };
            sampleCacheRef.current.set(targetSampleCat, syncedSample);
            setPhotos((prev) => (prev.length === 0 || prev.every((p) => p.isSample) ? [syncedSample] : prev));
            setActivePhotoId((prev) => (prev && !prev.startsWith('sample-') ? prev : syncedSample.id));
          });
        }
      }
    },
    [activePhoto, loadSamplePhoto, updateActivePhoto],
  );

  const handleResetAdjustments = useCallback(() => {
    updateActivePhoto((p) => ({
      ...p,
      adjustments: createDefaultAdjustmentsForPreset(selectedPreset),
    }));
    showToast('已重設目前照片的所有微調數值');
  }, [selectedPreset, showToast, updateActivePhoto]);

  const handleSliderChange = (key: NumericAdjustmentKey, value: number) => {
    updateActivePhoto((p) => ({
      ...p,
      adjustments: { ...p.adjustments, [key]: value },
    }));
  };

  const handleSelectLightLeak = (style: LightLeakStyle) => {
    updateActivePhoto((p) => ({
      ...p,
      adjustments: {
        ...p.adjustments,
        lightLeakStyle: style,
        lightLeakIntensity:
          style === 'none' ? 0 : p.adjustments.lightLeakIntensity > 0 ? p.adjustments.lightLeakIntensity : 55,
      },
    }));
  };

  const handleRandomLightLeak = () => {
    const candidates = LIGHT_LEAK_STYLES.filter((s) => s.id !== 'none');
    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    updateActivePhoto((p) => ({
      ...p,
      adjustments: {
        ...p.adjustments,
        lightLeakStyle: picked.id,
        lightLeakIntensity: p.adjustments.lightLeakIntensity > 0 ? p.adjustments.lightLeakIntensity : 55,
        lightLeakFlipH: Math.random() < 0.5,
        lightLeakFlipV: Math.random() < 0.5,
        lightLeakSeed: Math.round(Math.random() * 1000) / 1000,
      },
    }));
    showToast(`隨機漏光：${picked.label}`);
  };

  // Handle uploading 1 or multiple photos + .cube files (memory-safe for large DSLR batches)
  const handleFiles = async (fileList: FileList | File[], options?: { syncToCollage?: boolean }) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const shouldSyncCollage = options?.syncToCollage || studioMode === 'collage';

    const cubeFiles = files.filter((f) => f.name.toLowerCase().endsWith('.cube'));
    const nonCubeFiles = files.filter((f) => !f.name.toLowerCase().endsWith('.cube'));
    const heicFiles = nonCubeFiles.filter(isHeicFile);
    const videoFiles = nonCubeFiles.filter((f) => !isHeicFile(f) && isVideoFile(f));
    const imageFiles = nonCubeFiles.filter(isSupportedImageFile);
    const unsupportedCount = nonCubeFiles.length - imageFiles.length - videoFiles.length - heicFiles.length;

    // Import .cube LUTs (applies to active photo only)
    for (const cubeFile of cubeFiles) {
      try {
        const text = await cubeFile.text();
        const fallbackTitle = cubeFile.name.replace(/\.cube$/i, '');
        const lut = parseCubeLut(text, fallbackTitle);
        const id = `custom-cube-${Date.now()}-${nextIdRef.current++}`;
        const newPreset: LutPreset = {
          id,
          name: lut.title,
          nameEn: `${lut.size}³ .cube`,
          category: 'custom',
          tag: 'CUBE',
          description: `自訂匯入 ${lut.size}×${lut.size}×${lut.size} 3D LUT`,
          defaultIntensity: 100,
          customLut: lut,
        };
        setCustomPresets((prev) => [newPreset, ...prev]);
        setCategory('custom');
        updateActivePhoto((p) => ({
          ...p,
          presetId: id,
          adjustments: { ...p.adjustments, lutIntensity: 100, grain: 0, halation: 0, vignette: 0 },
        }));
        showToast(`已匯入 3D LUT：${lut.title}`);
      } catch {
        showToast(`無法解析 ${cubeFile.name}，請確認為標準 .cube 格式`, 5000);
      }
    }

    if (imageFiles.length === 0 && videoFiles.length === 0) {
      if (heicFiles.length > 0) {
        showToast(`無法載入：${describeHeicRejection(heicFiles.length)}`, 6500);
      } else if (unsupportedCount > 0) {
        showToast(
          `無法匯入 ${unsupportedCount} 個不支援的檔案（請使用 JPG / PNG / WebP / GIF / AVIF 或 MP4 / MOV / WebM；HEIC 請先轉檔）`,
          6000,
        );
      }
      return;
    }

    const loaded: PhotoItem[] = [];
    const addedCollageItems: CollageItem[] = [];
    const baseCollageIndex = collageItems.filter((item) => !item.id.startsWith('collage-sample-')).length;
    let tooLargeCount = 0;
    let decodeErrorCount = 0;
    const basePreset = selectedPreset;

    // Show each item as soon as it is decoded instead of waiting for the
    // whole batch: on phones a 10-photo batch could leave the old screen up
    // for many seconds, which looked like the upload had failed.
    const importTotal = imageFiles.length + videoFiles.length;
    let importDone = 0;
    let committedCount = 0;
    setImportProgress({ done: 0, total: importTotal, committed: 0 });
    const commitLoaded = (item: PhotoItem) => {
      loaded.push(item);
      const isFirst = committedCount === 0;
      committedCount += 1;
      setPhotos((prev) => (isFirst ? [...prev.filter((p) => !p.isSample), item] : [...prev, item]));
      if (isFirst) setActivePhotoId(item.id);
    };
    const bumpImportProgress = () => {
      importDone += 1;
      setImportProgress({ done: importDone, total: importTotal, committed: committedCount });
    };

    let videoTooLargeCount = 0;
    try {
      for (let i = 0; i < imageFiles.length; i += 1) {
        const file = imageFiles[i];
        setBusyText(`正在載入照片 (${i + 1}/${imageFiles.length})…`);
        // Let the browser paint the progress (and any photo just committed)
        // before the next heavy decode.
        await yieldToPaint();

        if (file.size > MAX_FILE_BYTES) {
          tooLargeCount += 1;
          bumpImportProgress();
          continue;
        }

        try {
          const [{ bitmap, width, height }, exif] = await Promise.all([
            loadImageFile(file),
            parsePhotoExif(file),
          ]);
          const effScale = width * height > MAX_PIXELS ? Math.sqrt(MAX_PIXELS / (width * height)) : 1;
          const effW = Math.round(width * effScale);
          const effH = Math.round(height * effScale);

          const previewEdge = imageFiles.length === 1 || loaded.length === 0 ? previewMaxEdge : BATCH_LIGHT_PREVIEW_EDGE;
          const preview = makeScaledCanvas(bitmap, width, height, previewEdge);
          const thumb = makeScaledCanvas(bitmap, width, height, THUMB_MAX_EDGE);
          const hasAlpha = canvasHasAlpha(preview);
          const photoId = `photo-${Date.now()}-${nextIdRef.current++}`;
          const cleanName = file.name.replace(/\.[^.]+$/, '');

          if (shouldSyncCollage) {
            const itemCanvas = makeScaledCanvas(bitmap, width, height, 2400);
            addedCollageItems.push(
              createCollageItemFromCanvas(
                `collage-${photoId}`,
                cleanName,
                itemCanvas,
                baseCollageIndex + addedCollageItems.length,
              ),
            );
          }

          // Immediately release full-resolution GPU/RAM bitmap; keep lightweight File handle for export
          bitmap.close();

          commitLoaded({
            id: photoId,
            name: cleanName,
            file,
            width: effW,
            height: effH,
            preview,
            thumb,
            thumbUrl: hasAlpha ? thumb.toDataURL('image/png') : thumb.toDataURL('image/jpeg', 0.85),
            hasAlpha,
            selected: true,
            presetId: basePreset.id,
            adjustments: createDefaultAdjustmentsForPreset(basePreset),
            crop: createDefaultCropState(),
            frame: { ...DEFAULT_PHOTO_FRAME },
            exif,
          });
        } catch {
          decodeErrorCount += 1;
        }
        bumpImportProgress();
      }

      // Load short video files into Darkroom (MP4 / MOV / WebM, <= 100MB)
      for (let i = 0; i < videoFiles.length; i += 1) {
        const vf = videoFiles[i];
        setBusyText(`正在載入短影片 (${i + 1}/${videoFiles.length})…`);
        await yieldToPaint();

        if (vf.size > MAX_VIDEO_FILE_BYTES) {
          videoTooLargeCount += 1;
          bumpImportProgress();
          continue;
        }

        const videoUrl = URL.createObjectURL(vf);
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
            const timeout = setTimeout(() => reject(new Error('video timeout')), 15000);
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

          const vw = Math.max(1, videoEl.videoWidth || 640);
          const vh = Math.max(1, videoEl.videoHeight || 360);
          const preview = makeScaledCanvas(videoEl, vw, vh, 1080);
          const thumb = makeScaledCanvas(videoEl, vw, vh, THUMB_MAX_EDGE);
          const rawDur = Number.isFinite(videoEl.duration) && videoEl.duration > 0 ? videoEl.duration : 5;
          const duration = Math.max(0.5, Math.round(rawDur * 10) / 10);
          const trimEnd = duration > MAX_VIDEO_TRIM_SEC ? 30 : Math.min(MAX_VIDEO_TRIM_SEC, duration);
          const photoId = `video-${Date.now()}-${nextIdRef.current++}`;
          const cleanName = vf.name.replace(/\.[^.]+$/, '');

          commitLoaded({
            id: photoId,
            name: cleanName,
            file: vf,
            mediaType: 'video',
            videoEl,
            videoUrl,
            duration,
            trimStart: 0,
            trimEnd,
            muted: false,
            width: vw,
            height: vh,
            preview,
            thumb,
            thumbUrl: thumb.toDataURL('image/jpeg', 0.85),
            selected: true,
            presetId: basePreset.id,
            adjustments: createDefaultAdjustmentsForPreset(basePreset),
            crop: createDefaultCropState(),
            frame: { ...DEFAULT_PHOTO_FRAME },
          });
        } catch {
          URL.revokeObjectURL(videoUrl);
          decodeErrorCount += 1;
        }
        bumpImportProgress();
      }
    } finally {
      setBusyText('');
      setImportProgress(null);
    }

    const reasons: string[] = [];
    if (tooLargeCount > 0) reasons.push(`${tooLargeCount} 張照片超過 35 MB`);
    if (videoTooLargeCount > 0) reasons.push(`${videoTooLargeCount} 段影片超過 100 MB`);
    if (heicFiles.length > 0) reasons.push(describeHeicRejection(heicFiles.length));
    if (unsupportedCount > 0) reasons.push(`${unsupportedCount} 個格式不支援`);
    if (decodeErrorCount > 0) reasons.push(`${decodeErrorCount} 個檔案解碼失敗`);

    if (loaded.length > 0) {
      // Photos were already added one by one (commitLoaded), replacing the
      // sample photo with the first one.
      if (shouldSyncCollage && addedCollageItems.length > 0) {
        setCollageItems((prev) => {
          const nonSampleCollage = prev.filter((item) => !item.id.startsWith('collage-sample-'));
          const next = [...nonSampleCollage, ...addedCollageItems];
          setCollageConfig((cfg) => ({
            ...cfg,
            gridLayoutId: pickDefaultGridLayout(next.length),
          }));
          return next;
        });
      }

      if (loaded.some((p) => p.hasAlpha) && exportFormat === 'image/jpeg') {
        setExportFormat('image/png');
        showToast('已偵測透明通道，輸出改為 PNG 以免透明變成黑底', 4500);
      }
      if (reasons.length > 0) {
        showToast(`已載入 ${loaded.length} 張照片（${reasons.join('、')}）`, 6500);
      } else if (shouldSyncCollage) {
        showToast(`已加入 ${loaded.length} 張照片至拼貼並同步至修圖室`);
      } else if (loaded.length > 1) {
        showToast(`已載入 ${loaded.length} 張照片，每張皆可獨立調色與挑片`);
      } else {
        showToast(`已載入 ${loaded[0].name}`);
      }
    } else {
      showToast(
        `照片載入失敗（${reasons.join('、') || '未知錯誤'}），請使用 JPG / PNG / WebP / GIF / AVIF（HEIC 請先轉檔）且單張不超過 35 MB`,
        6500,
      );
    }
  };

  const handleRemovePhoto = (id: string) => {
    photoHistoryRef.current.delete(id);
    if (activeHighResRef.current?.photoId === id) {
      activeHighResRef.current = null;
    }
    setPhotos((prev) => {
      const removedIdx = prev.findIndex((p) => p.id === id);
      const target = removedIdx >= 0 ? prev[removedIdx] : undefined;
      if (target?.original instanceof ImageBitmap) target.original.close();
      if (target) disposePhotoVideo(target);
      const next = prev.filter((p) => p.id !== id);
      if (activePhotoId === id && next.length > 0) {
        if (filterSelectedOnly) {
          const prevVisible = prev.filter((p) => p.selected !== false);
          const visIdx = prevVisible.findIndex((p) => p.id === id);
          const nextVisible = next.filter((p) => p.selected !== false);
          if (nextVisible.length > 0) {
            const fallbackVisIdx = Math.max(0, Math.min(nextVisible.length - 1, visIdx - 1));
            setActivePhotoId(nextVisible[fallbackVisIdx].id);
            return next;
          }
        }
        const fallbackIdx = Math.max(0, Math.min(next.length - 1, removedIdx - 1));
        setActivePhotoId(next[fallbackIdx].id);
      }
      return next;
    });
  };

  const handleClearAllPhotos = () => {
    const userCount = photos.filter((p) => !p.isSample).length;
    if (userCount === 0) return;

    for (const p of photos) {
      if (!p.isSample && p.original instanceof ImageBitmap) {
        p.original.close();
      }
      if (!p.isSample) disposePhotoVideo(p);
    }
    photoHistoryRef.current.clear();
    activeHighResRef.current = null;
    setFilterSelectedOnly(false);
    setHistoryNav({ canUndo: false, canRedo: false });
    resetZoom();

    const targetSampleCat = getSampleCategoryForPreset(selectedPreset);
    const cachedSample = sampleCacheRef.current.get(targetSampleCat);
    if (cachedSample) {
      const freshSample: PhotoItem = {
        ...cachedSample,
        presetId: selectedPreset.id,
        adjustments: createDefaultAdjustmentsForPreset(selectedPreset),
        crop: createDefaultCropState(),
        frame: { ...DEFAULT_PHOTO_FRAME },
      };
      sampleCacheRef.current.set(targetSampleCat, freshSample);
      setPhotos([freshSample]);
      setActivePhotoId(freshSample.id);
    } else {
      setPhotos([]);
      setActivePhotoId('');
      void loadSamplePhoto(targetSampleCat).then((sampleItem) => {
        if (!sampleItem) return;
        setPhotos((prev) => (prev.length === 0 ? [sampleItem] : prev));
        setActivePhotoId((prev) => prev || sampleItem.id);
      });
    }
    showToast(`已清空全部 ${userCount} 張照片`);
  };

  const handleTogglePhotoSelect = useCallback((id: string) => {
    setPhotos((prev) =>
      prev.map((p) => (p.id === id ? { ...p, selected: p.selected === false } : p)),
    );
  }, []);

  useEffect(() => {
    handleFilesRef.current = handleFiles;
  });

  // Keyboard shortcuts: ←/→ photos, P pick, [/] LUT, C split compare, Space peek, Undo/Redo, +/-/0 zoom, ? help
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName ?? '';
      const inputType = tag === 'INPUT' ? (el as HTMLInputElement).type : '';
      const isTextField =
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        (tag === 'INPUT' && inputType !== 'range' && inputType !== 'checkbox' && inputType !== 'radio' && inputType !== 'button');
      const isButton =
        tag === 'BUTTON' || el?.getAttribute('role') === 'button' || Boolean(el?.closest('button'));

      if (e.key === 'Escape') {
        setLutGridOpen(false);
        setShortcutsOpen(false);
        setMobileExportMenuOpen(false);
        setMobileMoreMenuOpen(false);
        setDesktopBatchMenuOpen(false);
        return;
      }

      const isMod = e.metaKey || e.ctrlKey;
      if (isMod && e.key.toLowerCase() === 'z') {
        if (isTextField) return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (isMod && e.key.toLowerCase() === 'y') {
        if (isTextField) return;
        e.preventDefault();
        handleRedo();
        return;
      }
      if (isTextField) return;
      if (isMod || e.altKey) return;

      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }

      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const list = filterSelectedOnly ? photos.filter((p) => p.selected !== false) : photos;
        if (list.length > 1 && activePhoto) {
          e.preventDefault();
          const idx = list.findIndex((p) => p.id === activePhoto.id);
          const delta = e.key === 'ArrowRight' ? 1 : -1;
          const nextIdx = idx < 0 ? 0 : (idx + delta + list.length) % list.length;
          setActivePhotoId(list[nextIdx].id);
        }
        return;
      }

      if (e.key.toLowerCase() === 'p') {
        if (activePhoto && !activePhoto.isSample) {
          e.preventDefault();
          const willCheck = activePhoto.selected === false;
          handleTogglePhotoSelect(activePhoto.id);
          showToast(willCheck ? `✓ 已勾選 ${activePhoto.name}` : `已取消勾選 ${activePhoto.name}`, 1600);
        }
        return;
      }

      if (e.key === '[' || e.key === ']') {
        if (visiblePresets.length > 0) {
          e.preventDefault();
          const curIdx = visiblePresets.findIndex((p) => p.id === selectedPresetId);
          const delta = e.key === ']' ? 1 : -1;
          const nextIdx = curIdx < 0 ? 0 : (curIdx + delta + visiblePresets.length) % visiblePresets.length;
          handleSelectPreset(visiblePresets[nextIdx]);
        }
        return;
      }

      if (e.key.toLowerCase() === 'c') {
        if (activePhoto) {
          e.preventDefault();
          setSplitMode((v) => !v);
        }
        return;
      }

      if (e.code === 'Space') {
        if (isButton) return;
        e.preventDefault();
        setPeekOriginal(true);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        const next = Math.round(Math.min(4, zoomRef.current + 0.25) * 100) / 100;
        zoomRef.current = next;
        setZoom(next);
        clampPanAfterZoom(next);
      } else if (e.key === '-') {
        e.preventDefault();
        const next = Math.round(Math.max(0.5, zoomRef.current - 0.25) * 100) / 100;
        zoomRef.current = next;
        setZoom(next);
        clampPanAfterZoom(next);
      } else if (e.key === '0') {
        e.preventDefault();
        setZoom(1);
        setPan({ x: 0, y: 0 });
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setPeekOriginal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    handleUndo,
    handleRedo,
    handleSelectPreset,
    handleTogglePhotoSelect,
    showToast,
    photos,
    activePhoto,
    filterSelectedOnly,
    visiblePresets,
    selectedPresetId,
    lutGridOpen,
    shortcutsOpen,
    clampPanAfterZoom,
  ]);

  const handleSelectAllPhotos = () => {
    setPhotos((prev) => prev.map((p) => ({ ...p, selected: true })));
  };

  const handleDeselectAllPhotos = () => {
    setPhotos((prev) => prev.map((p) => ({ ...p, selected: false })));
  };

  const handleSelectOnlyActive = () => {
    if (!activePhoto) return;
    setPhotos((prev) => prev.map((p) => ({ ...p, selected: p.id === activePhoto.id })));
  };

  // Explicit manual sync: copy active photo's LUT & adjustments to all checked photos (keeping each photo's own crop)
  const handleSyncAdjustmentsToSelected = () => {
    if (!activePhoto) return;
    const targets = photos.filter((p) => !p.isSample && p.selected !== false);
    if (targets.length === 0) {
      showToast('請先勾選至少一張要同步調色的照片');
      return;
    }
    const srcPresetId = activePhoto.presetId;
    const srcAdj = { ...activePhoto.adjustments };

    setPhotos((prev) =>
      prev.map((p) => {
        if (p.isSample || p.selected === false) return p;
        // Record pre-sync and post-sync snapshots so each photo can still Undo
        const curFrame = { ...(p.frame ?? DEFAULT_PHOTO_FRAME) };
        pushPhotoSnapshot({
          photoId: p.id,
          presetId: p.presetId,
          adjustments: { ...p.adjustments },
          crop: { ...p.crop, rect: { ...p.crop.rect } },
          frame: curFrame,
        });
        const nextAdj: ShaderAdjustments = {
          ...srcAdj,
          relightX: p.adjustments.relightX,
          relightY: p.adjustments.relightY,
        };
        pushPhotoSnapshot(
          {
            photoId: p.id,
            presetId: srcPresetId,
            adjustments: nextAdj,
            crop: { ...p.crop, rect: { ...p.crop.rect } },
            frame: curFrame,
          },
          activePhoto.id,
        );
        return {
          ...p,
          presetId: srcPresetId,
          adjustments: nextAdj,
        };
      }),
    );
    showToast(`已套用調色到 ${targets.length} 張照片`, 2800);
  };

  // Non-destructive crop & geometry handlers (stored independently per photo)
  const updateActiveCrop = useCallback(
    (updater: (prev: CropState, photo: PhotoItem) => CropState) => {
      if (!activePhoto) return;
      const targetId = activePhoto.id;
      setPhotos((prev) =>
        prev.map((p) => {
          if (p.id !== targetId) return p;
          const nextCrop = updater(p.crop, p);
          const updated = { ...p, crop: nextCrop };
          if (updated.isSample && updated.sampleCategory) {
            sampleCacheRef.current.set(updated.sampleCategory, updated);
          }
          return updated;
        }),
      );
    },
    [activePhoto],
  );

  const handleSelectAspect = (presetId: AspectPresetId) => {
    const preset = ASPECT_PRESETS.find((a) => a.id === presetId);
    if (!preset) return;
    updateActiveCrop((prev, photo) => {
      const { width: ow, height: oh } = getOrientedDimensions(photo.width, photo.height, prev.rotate90);
      if (presetId === 'free') {
        // "自由" must also release the crop rect: previously it only
        // cleared the aspect label and left the old rect in place, so the
        // UI showed 比例「自由」 while the output was still 1067×1067
        // with the crop box on screen — size, ratio and crop box disagreed.
        return { ...prev, aspectId: 'free', aspectRatio: null, rect: { x: 0, y: 0, w: 1, h: 1 } };
      }
      const ratio = presetId === 'original' ? ow / Math.max(1, oh) : (preset.ratio ?? ow / Math.max(1, oh));
      return {
        ...prev,
        aspectId: presetId,
        aspectRatio: ratio,
        rect: computeCenteredAspectRect(ow, oh, ratio),
      };
    });
  };

  const handleSwapAspect = () => {
    updateActiveCrop((prev, photo) => {
      const { width: ow, height: oh } = getOrientedDimensions(photo.width, photo.height, prev.rotate90);
      const currentRatio =
        prev.aspectRatio ?? ((prev.rect.w * ow) / Math.max(1, prev.rect.h * oh));
      const swapped = 1 / Math.max(0.05, currentRatio);
      return {
        ...prev,
        aspectRatio: swapped,
        rect: computeCenteredAspectRect(ow, oh, swapped),
      };
    });
  };

  const handleRotate90 = (delta: 90 | -90) => {
    updateActiveCrop((prev, photo) => {
      const nextRot = (((prev.rotate90 + delta) % 360) + 360) % 360 as 0 | 90 | 180 | 270;
      const { width: ow, height: oh } = getOrientedDimensions(photo.width, photo.height, nextRot);
      const nextRect = prev.aspectRatio
        ? computeCenteredAspectRect(ow, oh, prev.aspectRatio)
        : { x: 0, y: 0, w: 1, h: 1 };
      return {
        ...prev,
        rotate90: nextRot,
        rect: nextRect,
      };
    });
  };

  const handleFlip = (axis: 'h' | 'v') => {
    updateActiveCrop((prev) => ({
      ...prev,
      flipH: axis === 'h' ? !prev.flipH : prev.flipH,
      flipV: axis === 'v' ? !prev.flipV : prev.flipV,
    }));
  };

  const handleStraightenChange = (angle: number) => {
    const rounded = Math.round(Math.max(-45, Math.min(45, angle)) * 10) / 10;
    updateActiveCrop((prev) => ({ ...prev, straighten: rounded }));
  };

  const handleResetCrop = () => {
    // Commit the pre-reset state first so Undo can step back to the
    // cropped state, then reset. Also reset zoom/pan so the full frame is
    // visible again instead of a zoomed-in crop box.
    flushHistorySnapshot();
    updateActiveCrop(() => createDefaultCropState());
    resetZoom();
    showToast('已重設目前照片的裁切與構圖');
  };

  const handleApplyAspectToAll = () => {
    if (!activePhoto) return;
    const { aspectId, aspectRatio } = activePhoto.crop;
    setPhotos((prev) =>
      prev.map((p) => {
        const { width: ow, height: oh } = getOrientedDimensions(p.width, p.height, p.crop.rotate90);
        if (aspectId === 'free' && !aspectRatio) {
          return { ...p, crop: { ...p.crop, aspectId: 'free', aspectRatio: null, rect: { x: 0, y: 0, w: 1, h: 1 } } };
        }
        const ratio =
          aspectId === 'original'
            ? ow / Math.max(1, oh)
            : (aspectRatio ?? ow / Math.max(1, oh));
        return {
          ...p,
          crop: {
            ...p.crop,
            aspectId,
            aspectRatio: ratio,
            rect: computeCenteredAspectRect(ow, oh, ratio),
          },
        };
      }),
    );
    showToast(`已將目前比例置中套用到全部 ${photos.length} 張照片`);
  };

  const resolvePhotoPreset = (photo: PhotoItem): LutPreset =>
    allPresets.find((p) => p.id === photo.presetId) ?? BUILTIN_PRESETS[0];

  // Render a single photo at full original resolution using its own independent preset, adjustments, crop, EXIF & date
  const renderFullResolution = async (
    photo: PhotoItem,
    renderer: WebGLLutRenderer,
    exportCanvas: HTMLCanvasElement,
  ): Promise<{ canvas: HTMLCanvasElement; preset: LutPreset }> => {
    let decodedBitmap: ImageBitmap | null = null;
    try {
      const photoPreset = resolvePhotoPreset(photo);
      const lut = await loadPresetLut(photoPreset);
      let source: CanvasImageSource = photo.original ?? photo.preview;
      let srcW = photo.width;
      let srcH = photo.height;

      if (photo.file) {
        const loadedImg = await loadImageFile(photo.file);
        decodedBitmap = loadedImg.bitmap;
        if (loadedImg.width * loadedImg.height > MAX_PIXELS) {
          const scale = Math.sqrt(MAX_PIXELS / (loadedImg.width * loadedImg.height));
          const resized = document.createElement('canvas');
          resized.width = Math.round(loadedImg.width * scale);
          resized.height = Math.round(loadedImg.height * scale);
          const rCtx = resized.getContext('2d');
          if (rCtx) {
            rCtx.imageSmoothingEnabled = true;
            rCtx.imageSmoothingQuality = 'high';
            rCtx.drawImage(decodedBitmap, 0, 0, resized.width, resized.height);
          }
          decodedBitmap.close();
          decodedBitmap = null;
          source = resized;
          srcW = resized.width;
          srcH = resized.height;
        } else {
          source = decodedBitmap;
          srcW = loadedImg.width;
          srcH = loadedImg.height;
        }
      }

      let outW = srcW;
      let outH = srcH;
      if (!isCropDefault(photo.crop)) {
        const geom = renderGeometryCanvas(source, srcW, srcH, photo.crop, true);
        source = geom;
        outW = geom.width;
        outH = geom.height;
      }
      const needsFaceForExport =
        (photo.adjustments.beautySlim ?? 0) > 0 ||
        (photo.adjustments.beautyEyes ?? 0) > 0 ||
        (photo.adjustments.beautyBrightEyes ?? 0) > 0 ||
        (photo.adjustments.beautySmooth ?? 0) > 0 ||
        (photo.adjustments.beautyBlemish ?? 0) > 0 ||
        (photo.adjustments.beautyWrinkle ?? 0) > 0 ||
        (photo.adjustments.beautyDarkCircle ?? 0) > 0 ||
        (photo.adjustments.beautyWhiten ?? 0) > 0 ||
        (photo.adjustments.beautyRosy ?? 0) > 0 ||
        (photo.adjustments.beautyTeeth ?? 0) > 0 ||
        (photo.adjustments.beautyLipTint ?? 0) > 0;
      const exportFaceGeom = needsFaceForExport
        ? await detectAndCacheFace(photo, true)
        : EMPTY_FACE_GEOMETRY;

      const exportCpuBeauty = hasActiveCpuBeauty(photo.adjustments);
      if (exportCpuBeauty) {
        source = renderPortraitRetouchCanvas(source, outW, outH, photo.adjustments, exportFaceGeom);
      }
      const exportGlAdj: ShaderAdjustments = exportCpuBeauty
        ? { ...photo.adjustments, beautySmooth: 0 }
        : photo.adjustments;

      renderer.invalidateSource();
      renderer.render(
        source,
        outW,
        outH,
        lut,
        `${photoPreset.id}:export`,
        exportGlAdj,
        exportFaceGeom,
      );

      let outputCanvas: HTMLCanvasElement = exportCanvas;
      if (exportUpscale2x && Math.max(outW, outH) < 1600) {
        const upCanvas = document.createElement('canvas');
        upCanvas.width = outW * 2;
        upCanvas.height = outH * 2;
        const uCtx = upCanvas.getContext('2d');
        if (uCtx) {
          uCtx.imageSmoothingEnabled = true;
          uCtx.imageSmoothingQuality = 'high';
          uCtx.drawImage(exportCanvas, 0, 0, upCanvas.width, upCanvas.height);
          outputCanvas = upCanvas;
        }
      }

      const pFrame = photo.frame ?? DEFAULT_PHOTO_FRAME;
      if (pFrame.frameStyle !== 'none' || pFrame.dateStamp || pFrame.watermark?.enabled) {
        const framed = composeFramedCanvas(outputCanvas, {
          frame: pFrame.frameStyle,
          dateStamp: pFrame.dateStamp,
          caption: pFrame.captionText || photoPreset.nameEn,
          dateText: getEffectiveDateText(photo),
          exifText: getEffectiveExifText(photo),
          watermark: pFrame.watermark,
        });
        return { canvas: framed, preset: photoPreset };
      }
      return { canvas: outputCanvas, preset: photoPreset };
    } finally {
      if (decodedBitmap) decodedBitmap.close();
    }
  };

  const getFileExt = () => (exportFormat === 'image/png' ? 'png' : exportFormat === 'image/webp' ? 'webp' : 'jpg');
  const getExportFormatLabel = () =>
    exportFormat === 'image/png' ? 'PNG 無損' : exportFormat === 'image/webp' ? 'WebP' : 'JPG 95%';
  // Full export filename shown to the user before and after download, so
  // they can tell the format and the file apart (previously the toast only
  // said "已下載 <photo name>" with no filename or extension).
  const getExportFilename = (photo: PhotoItem, presetId: string) =>
    `${photo.name}_${presetId}.${getFileExt()}`;

  const getSelectedExportList = () => {
    const nonSample = photos.filter((p) => !p.isSample);
    const pool = nonSample.length > 0 ? nonSample : photos;
    return pool.filter((p) => p.selected !== false);
  };

  // Render graded + cropped photos (with each photo's own 3D LUT & adjustments) into Collage Studio
  const handleSendToCollage = async () => {
    flushHistorySnapshot();
    const selected = getSelectedExportList();
    const targets = selected.length > 0 ? selected : activePhoto ? [activePhoto] : [];
    if (targets.length === 0) {
      setStudioModeAnimated('collage');
      return;
    }
    setBusyText(`正在套用調色並帶入 ${targets.length} 張照片至拼貼…`);
    try {
      const { renderer } = getSharedExportRenderer();
      const nextItems: CollageItem[] = [];
      const MAX_COLLAGE_SRC_EDGE = 2400;

      for (let i = 0; i < targets.length; i++) {
        const photo = targets[i];
        let decodedBitmap: ImageBitmap | null = null;
        try {
          const photoPreset = resolvePhotoPreset(photo);
          const lut = await loadPresetLut(photoPreset);

          // If this Darkroom item is a video, send it to Collage with live 3D LUT grading + trim + audio!
          if (photo.mediaType === 'video' && photo.file) {
            const hasVideoInNext = nextItems.some((it) => it.mediaType === 'video');
            const vidItem = await createCollageVideoItem(
              `collage-${photo.id}-${Date.now()}-${i}`,
              photo.name,
              photo.file,
              i,
              hasVideoInNext,
            );
            // Render graded first frame as thumbnail canvas
            let thumbSrc: CanvasImageSource = photo.preview;
            let tw = photo.preview.width;
            let th = photo.preview.height;
            if (!isCropDefault(photo.crop)) {
              const geom = renderGeometryCanvas(thumbSrc, tw, th, photo.crop, true);
              thumbSrc = geom;
              tw = geom.width;
              th = geom.height;
            }
            renderer.invalidateSource();
            renderer.render(thumbSrc, tw, th, lut, `${photoPreset.id}:collage`, photo.adjustments);
            const gradedThumb = document.createElement('canvas');
            gradedThumb.width = tw;
            gradedThumb.height = th;
            const tCtx = gradedThumb.getContext('2d');
            if (tCtx) tCtx.drawImage(renderer.getCanvas(), 0, 0, tw, th);

            nextItems.push({
              ...vidItem,
              canvas: gradedThumb,
              trimStart: photo.trimStart ?? 0,
              trimEnd: photo.trimEnd ?? vidItem.trimEnd,
              muted: hasVideoInNext ? true : Boolean(photo.muted),
              videoGrade: {
                lut,
                lutKey: `${photoPreset.id}:collage-vid`,
                adjustments: { ...photo.adjustments },
                crop: { ...photo.crop, rect: { ...photo.crop.rect } },
              },
            });
            continue;
          }

          let source: CanvasImageSource = photo.original ?? photo.preview;
          let srcW = photo.width;
          let srcH = photo.height;

          if (photo.file) {
            const loadedImg = await loadImageFile(photo.file);
            decodedBitmap = loadedImg.bitmap;
            source = decodedBitmap;
            srcW = loadedImg.width;
            srcH = loadedImg.height;
          }

          // Cap source edge cleanly at 2400px for crisp collage export & safe memory
          if (Math.max(srcW, srcH) > MAX_COLLAGE_SRC_EDGE) {
            const scaled = makeScaledCanvas(source, srcW, srcH, MAX_COLLAGE_SRC_EDGE);
            source = scaled;
            srcW = scaled.width;
            srcH = scaled.height;
          }

          let outW = srcW;
          let outH = srcH;
          if (!isCropDefault(photo.crop)) {
            const geom = renderGeometryCanvas(source, srcW, srcH, photo.crop, true);
            source = geom;
            outW = geom.width;
            outH = geom.height;
          }

          renderer.invalidateSource();
          renderer.render(source, outW, outH, lut, `${photoPreset.id}:collage`, photo.adjustments);

          // Copy rendered WebGL output to an independent 2D canvas
          const itemCanvas = document.createElement('canvas');
          itemCanvas.width = outW;
          itemCanvas.height = outH;
          const ctx = itemCanvas.getContext('2d');
          if (ctx) {
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(renderer.getCanvas(), 0, 0, outW, outH);
          }
          nextItems.push(
            createCollageItemFromCanvas(
              `collage-${photo.id}-${Date.now()}-${i}`,
              photo.name,
              itemCanvas,
              i,
            ),
          );
        } finally {
          if (decodedBitmap) decodedBitmap.close();
        }
      }

      setCollageItems((prev) => {
        for (const old of prev) disposeCollageItem(old);
        return nextItems;
      });
      // Keep the layout the user already picked when it still matches the
      // new photo count; only reset it when the count changed categories.
      // Also carry each photo's per-cell zoom/focus/shape over by name, so
      // re-syncing from the darkroom does not silently reset 145%/130%
      // cell zooms back to 100% (the reported delete + bring-back bug).
      const prevTransforms = new Map(
        collageItems.map((it) => [
          it.name,
          {
            mediaZoom: it.mediaZoom,
            focusX: it.focusX,
            focusY: it.focusY,
            shape: it.shape,
            x: it.x,
            y: it.y,
            size: it.size,
            rotation: it.rotation,
          },
        ]),
      );
      for (const item of nextItems) {
        const kept = prevTransforms.get(item.name);
        if (kept) Object.assign(item, kept);
      }
      setCollageConfig((prev) => ({
        ...prev,
        gridLayoutId: resolveGridLayoutId(prev.gridLayoutId, nextItems.length),
      }));
      setStudioModeAnimated('collage');
      const vidCount = nextItems.filter((it) => it.mediaType === 'video').length;
      showToast(
        vidCount > 0
          ? `已帶入 ${nextItems.length} 項已調色素材（含 ${vidCount} 段影片）至拼貼模式`
          : `已帶入 ${nextItems.length} 張暗房修好色的照片至拼貼模式`,
        2600,
      );
    } catch {
      showToast('帶入拼貼失敗，請再試一次', 4000);
    } finally {
      setBusyText('');
    }
  };

  // Add built-in sample photos to the collage so a new user can try a
  // multi-photo layout without uploading anything: with only the 1
  // default sample, picking a "2 張" layout silently duplicated it.
  const handleAddSamplePhotos = async () => {
    const existingNames = new Set(collageItems.map((it) => it.name));
    const cats = (Object.keys(CATEGORY_SAMPLES) as SampleCategory[]).filter(
      (cat) => !existingNames.has(CATEGORY_SAMPLES[cat].label),
    );
    const toLoad = cats.slice(0, 2);
    if (toLoad.length === 0) {
      showToast('範例照片都已經在拼貼裡了，請點「＋ 加入照片」上傳自己的照片');
      return;
    }
    setBusyText('正在加入範例照片…');
    try {
      const added: CollageItem[] = [];
      for (const cat of toLoad) {
        const photo = await loadSamplePhoto(cat);
        if (!photo) continue;
        const src = photo.preview;
        const copy = document.createElement('canvas');
        copy.width = src.width;
        copy.height = src.height;
        copy.getContext('2d')?.drawImage(src, 0, 0);
        added.push(
          createCollageItemFromCanvas(
            `collage-sample-${cat}-${Date.now()}-${added.length}`,
            photo.name,
            copy,
            collageItems.length + added.length,
          ),
        );
      }
      if (added.length === 0) {
        showToast('範例照片載入失敗，請再試一次', 4000);
        return;
      }
      setCollageItems((prev) => {
        const next = [...prev, ...added];
        setCollageConfig((cfg) => ({ ...cfg, gridLayoutId: resolveGridLayoutId(cfg.gridLayoutId, next.length) }));
        return next;
      });
      showToast(
        `已加入 ${added.length} 張範例照片（${added.map((a) => a.name).join('、')}），現在共有 ${collageItems.length + added.length} 張，可以試多張版型`,
        3500,
      );
    } finally {
      setBusyText('');
    }
  };

  // Add extra local image files directly inside Collage Studio (also syncs to Darkroom photos)
  const handleAddCollageFiles = async (fileList: FileList | File[]) => {
    const allFiles = Array.from(fileList);
    if (allFiles.length === 0) return;

    const heicFiles = allFiles.filter(isHeicFile);
    const videoFiles = allFiles.filter((f) => !isHeicFile(f) && isVideoFile(f));
    const imageFiles = allFiles.filter(isSupportedImageFile);
    if (heicFiles.length > 0) {
      showToast(describeHeicRejection(heicFiles.length), 5000);
    }

    if (imageFiles.length > 0) {
      await handleFiles(imageFiles, { syncToCollage: true });
    }

    if (videoFiles.length > 0) {
      const hasExistingVideo = collageItems.some((it) => it.mediaType === 'video');
      const addedVideos: CollageItem[] = [];
      let videoIdx = 0;

      for (const vf of videoFiles) {
        if (vf.size > MAX_VIDEO_FILE_BYTES) {
          const mb = (vf.size / (1024 * 1024)).toFixed(1);
          showToast(`「${vf.name}」（${mb}MB）超過 100MB 上限，請壓縮或縮短後再試`, 4200);
          continue;
        }
        try {
          const baseName = vf.name.replace(/\.[^.]+$/, '');
          const id = `collage-vid-${Date.now()}-${videoIdx}`;
          const item = await createCollageVideoItem(
            id,
            baseName,
            vf,
            collageItems.length + addedVideos.length,
            hasExistingVideo || addedVideos.length > 0,
          );
          addedVideos.push(item);
          videoIdx += 1;
        } catch {
          showToast(`無法讀取影片「${vf.name}」，請確認為 MP4 / MOV / WebM 格式`, 3600);
        }
      }

      if (addedVideos.length > 0) {
        setCollageItems((prev) => {
          const onlySamples = prev.length > 0 && prev.every((it) => it.id.startsWith('collage-sample-'));
          const base = onlySamples ? [] : prev;
          const next = [...base, ...addedVideos];
          setCollageConfig((cfg) => ({
            ...cfg,
            gridLayoutId: pickDefaultGridLayout(next.length),
          }));
          return next;
        });
        showToast(
          addedVideos.length === 1
            ? `已加入影片「${addedVideos[0].name}」（可於面板裁剪秒數與開關原聲）`
            : `已加入 ${addedVideos.length} 段影片素材`,
          2800,
        );
      }
    }
  };

  const handleCancelDarkroomVideoExport = () => {
    cancelDarkroomVideoExportRef.current = true;
    const rec = darkroomRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        // ignore
      }
    }
  };

  // Export a single graded Darkroom video (1080px / 30fps offscreen WebGL + frame/date/watermark + optional audio)
  const handleExportDarkroomVideo = async (target: PhotoItem) => {
    if (!target.videoUrl || darkroomVideoExportProgress) return;
    if (typeof MediaRecorder === 'undefined') {
      showToast('此瀏覽器不支援本機影片錄製匯出，請改用新版 Chrome / Safari / Edge', 4500);
      return;
    }

    cancelDarkroomVideoExportRef.current = false;
    const trimStart = target.trimStart ?? 0;
    const rawDuration = target.duration ?? target.videoEl?.duration ?? 5;
    const trimEnd = Math.min(rawDuration, target.trimEnd ?? Math.min(rawDuration, MAX_VIDEO_TRIM_SEC));
    const totalSec = Math.max(0.2, Math.min(MAX_VIDEO_TRIM_SEC, trimEnd - trimStart));

    setDarkroomVideoExportProgress({
      percent: 0,
      remainingSec: Math.ceil(totalSec),
      totalSec,
    });

    // Pause live preview video while recording to avoid double audio playback
    const wasPreviewPlaying = target.videoEl ? !target.videoEl.paused : false;
    if (target.videoEl && wasPreviewPlaying) {
      target.videoEl.pause();
    }

    let recVideo: HTMLVideoElement | null = null;
    let audioCtx: AudioContext | null = null;
    let combinedStream: MediaStream | null = null;
    let rafId = 0;

    // Create & unlock AudioContext synchronously inside the user gesture (before any await)
    // to prevent iOS Safari / mobile browsers from locking the audio track to silence.
    if (!target.muted) {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          audioCtx = new AudioCtx();
          if (audioCtx.state === 'suspended') {
            void audioCtx.resume().catch(() => {});
          }
        }
      } catch {
        audioCtx = null;
      }
    }

    try {
      const photoPreset = resolvePhotoPreset(target);
      const lut = await loadPresetLut(photoPreset);

      // Fresh cloned <video> element for clean MediaElementAudioSource & independent seeking
      recVideo = document.createElement('video');
      recVideo.src = target.videoUrl;
      recVideo.playsInline = true;
      recVideo.preload = 'auto';
      recVideo.muted = !!target.muted;
      recVideo.crossOrigin = 'anonymous';
      recVideo.load();

      await new Promise<void>((resolve, reject) => {
        if (!recVideo) return reject(new Error('no video'));
        const onLoaded = () => {
          recVideo?.removeEventListener('loadeddata', onLoaded);
          recVideo?.removeEventListener('error', onErr);
          resolve();
        };
        const onErr = () => {
          recVideo?.removeEventListener('loadeddata', onLoaded);
          recVideo?.removeEventListener('error', onErr);
          reject(new Error('video load error'));
        };
        if (recVideo.readyState >= 2) {
          resolve();
        } else {
          recVideo.addEventListener('loadeddata', onLoaded);
          recVideo.addEventListener('error', onErr);
        }
      });

      // Seek to trimStart
      await new Promise<void>((resolve) => {
        if (!recVideo) return resolve();
        if (Math.abs(recVideo.currentTime - trimStart) < 0.05) {
          resolve();
          return;
        }
        const onSeeked = () => {
          recVideo?.removeEventListener('seeked', onSeeked);
          resolve();
        };
        recVideo.addEventListener('seeked', onSeeked);
        recVideo.currentTime = trimStart;
        setTimeout(() => {
          recVideo?.removeEventListener('seeked', onSeeked);
          resolve();
        }, 1200);
      });

      if (cancelDarkroomVideoExportRef.current) {
        showToast('已取消影片匯出');
        return;
      }

      const vw = recVideo.videoWidth || target.width || 1080;
      const vh = recVideo.videoHeight || target.height || 1080;
      const scale = Math.min(1, 1080 / Math.max(vw, vh));
      const fw = Math.max(2, Math.round(vw * scale) - (Math.round(vw * scale) % 2));
      const fh = Math.max(2, Math.round(vh * scale) - (Math.round(vh * scale) % 2));

      const frameCanvas = document.createElement('canvas');
      frameCanvas.width = fw;
      frameCanvas.height = fh;
      const frameCtx = frameCanvas.getContext('2d');

      const geomCanvas = document.createElement('canvas');
      const { canvas: glCanvas, renderer } = getSharedExportRenderer();
      const pFrame = target.frame ?? DEFAULT_PHOTO_FRAME;
      const needsFrame = pFrame.frameStyle !== 'none' || pFrame.dateStamp || !!pFrame.watermark?.enabled;
      const effDate = getEffectiveDateText(target);
      const effExif = getEffectiveExifText(target);
      const lutKey = `${photoPreset.id}:video-export`;

      const renderCurrentFrame = (): HTMLCanvasElement => {
        if (frameCtx && recVideo) {
          frameCtx.drawImage(recVideo, 0, 0, fw, fh);
        }
        const sourceCanvas = !isCropDefault(target.crop)
          ? renderGeometryCanvas(frameCanvas, fw, fh, target.crop, true, geomCanvas)
          : frameCanvas;
        renderer.invalidateSource();
        renderer.render(
          sourceCanvas,
          sourceCanvas.width,
          sourceCanvas.height,
          lut,
          lutKey,
          target.adjustments,
          EMPTY_FACE_GEOMETRY,
        );
        return needsFrame
          ? composeFramedCanvas(glCanvas, {
              frame: pFrame.frameStyle,
              dateStamp: pFrame.dateStamp,
              caption: pFrame.captionText || photoPreset.nameEn,
              dateText: effDate,
              exifText: effExif,
              watermark: pFrame.watermark,
            })
          : glCanvas;
      };

      const firstFrame = renderCurrentFrame();
      const outCanvas = document.createElement('canvas');
      // Round to even dimensions for H.264 / MP4 encoder compatibility
      outCanvas.width = Math.max(2, firstFrame.width - (firstFrame.width % 2));
      outCanvas.height = Math.max(2, firstFrame.height - (firstFrame.height % 2));
      const outCtx = outCanvas.getContext('2d');
      outCtx?.drawImage(firstFrame, 0, 0, outCanvas.width, outCanvas.height);

      const videoStream = outCanvas.captureStream(30);
      const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

      if (!target.muted && audioCtx) {
        try {
          if (audioCtx.state === 'suspended') {
            await audioCtx.resume();
          }
          const srcNode = audioCtx.createMediaElementSource(recVideo);
          const destNode = audioCtx.createMediaStreamDestination();
          srcNode.connect(destNode);
          for (const at of destNode.stream.getAudioTracks()) {
            tracks.push(at);
          }
        } catch {
          // Gracefully degrade to video-only if audio capture is restricted
        }
      }

      combinedStream = new MediaStream(tracks);
      const mimeCandidates = [
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        'video/mp4',
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
      ];
      const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
      const recorder = new MediaRecorder(
        combinedStream,
        mimeType ? { mimeType, videoBitsPerSecond: 6_000_000 } : { videoBitsPerSecond: 6_000_000 },
      );
      darkroomRecorderRef.current = recorder;

      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const stoppedPromise = new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
      });

      recorder.start(250);
      await recVideo.play().catch(() => {});

      const startedAt = performance.now();
      let lastDrawAt = 0;

      const step = (now: number) => {
        if (cancelDarkroomVideoExportRef.current || recorder.state === 'inactive') {
          if (recorder.state !== 'inactive') {
            try {
              recorder.stop();
            } catch {
              // ignore
            }
          }
          return;
        }
        const elapsedSec = (now - startedAt) / 1000;
        const pct = Math.min(99, Math.round((elapsedSec / totalSec) * 100));
        const rem = Math.max(0, Math.ceil(totalSec - elapsedSec));
        setDarkroomVideoExportProgress({ percent: pct, remainingSec: rem, totalSec });

        if (now - lastDrawAt >= 32 && recVideo && recVideo.readyState >= 2) {
          lastDrawAt = now;
          const composed = renderCurrentFrame();
          outCtx?.drawImage(composed, 0, 0, outCanvas.width, outCanvas.height);
        }

        if (elapsedSec >= totalSec || (recVideo && recVideo.currentTime >= trimEnd - 0.03) || recVideo?.ended) {
          setDarkroomVideoExportProgress({ percent: 100, remainingSec: 0, totalSec });
          try {
            recorder.stop();
          } catch {
            // ignore
          }
          return;
        }
        rafId = window.requestAnimationFrame(step);
      };

      rafId = window.requestAnimationFrame(step);
      await stoppedPromise;
      window.cancelAnimationFrame(rafId);

      if (cancelDarkroomVideoExportRef.current) {
        showToast('已取消影片匯出');
        return;
      }

      const finalMime = recorder.mimeType || mimeType || 'video/webm';
      const isMp4 = finalMime.includes('mp4');
      const ext = isMp4 ? 'mp4' : 'webm';
      const blob = new Blob(chunks, { type: finalMime });
      const filename = `${target.name}_${photoPreset.id}.${ext}`;
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = dlUrl;
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(dlUrl), 6000);
      showToast(`已匯出調色影片「${filename}」`, 3200);
    } catch {
      showToast('影片匯出失敗，請再試一次', 4500);
    } finally {
      window.cancelAnimationFrame(rafId);
      darkroomRecorderRef.current = null;
      if (recVideo) {
        recVideo.pause();
        recVideo.removeAttribute('src');
        recVideo.load();
      }
      if (combinedStream) {
        for (const t of combinedStream.getTracks()) t.stop();
      }
      if (audioCtx) {
        void audioCtx.close().catch(() => {});
      }
      setDarkroomVideoExportProgress(null);
      if (target.videoEl && wasPreviewPlaying && darkroomVideoPlaying) {
        void target.videoEl.play().catch(() => {});
      }
    }
  };

  // Export a single photo (defaults to currently viewed photo)
  const handleExportSingle = async (targetPhoto?: PhotoItem) => {
    const target = targetPhoto ?? activePhoto;
    if (!target) return;
    if (target.mediaType === 'video') {
      await handleExportDarkroomVideo(target);
      return;
    }
    if (target.hasAlpha && exportFormat === 'image/jpeg') {
      showToast('此圖含透明通道，JPG 會變成黑底；建議改用 PNG', 4500);
    }
    setBusyText('正在輸出高畫質成品…');
    try {
      const { canvas: exportCanvas, renderer } = getSharedExportRenderer();
      const { canvas: finalCanvas, preset: photoPreset } = await renderFullResolution(
        target,
        renderer,
        exportCanvas,
      );
      const blob = await canvasToBlob(finalCanvas, exportFormat, 0.95);
      const filename = getExportFilename(target, photoPreset.id);
      const res = await saveImageBlobsToDevice([{ blob, filename }]);
      if (res === 'shared') {
        showToast('已開啟系統分享，點「儲存影像」即可存入相簿');
      } else if (res === 'downloaded') {
        showToast(`已下載 ${filename}（${getExportFormatLabel()}）`);
      }
    } catch {
      showToast('匯出失敗，請再試一次', 5000);
    } finally {
      setBusyText('');
    }
  };

  // Batch export checked photos as a single ZIP (each with its own independent grading, crop, EXIF & date)
  const handleExportBatchZip = async () => {
    const list = getSelectedExportList();
    if (list.length === 0) {
      showToast('請先勾選至少一張要下載的照片');
      return;
    }
    const { images, videos } = splitByMediaType(list);
    if (images.length === 0) {
      showToast(formatSkippedVideosToast(0, videos.length, '打包'));
      return;
    }
    if (images.length === 1 && videos.length === 0) {
      await handleExportSingle(images[0]);
      return;
    }

    const entries: ZipEntry[] = [];
    const { canvas: exportCanvas, renderer } = getSharedExportRenderer();
    const ext = getFileExt();

    try {
      for (let i = 0; i < images.length; i += 1) {
        const photo = images[i];
        setBusyText(`打包 ZIP 中 (${i + 1}/${images.length})…`);
        await new Promise((r) => setTimeout(r, 16));
        const { canvas: finalCanvas, preset: photoPreset } = await renderFullResolution(
          photo,
          renderer,
          exportCanvas,
        );
        const blob = await canvasToBlob(finalCanvas, exportFormat, 0.94);
        const buf = new Uint8Array(await blob.arrayBuffer());
        entries.push({
          name: `${String(i + 1).padStart(2, '0')}_${photo.name}_${photoPreset.id}.${ext}`,
          data: buf,
        });
      }
      setBusyText('正在打包 ZIP…');
      const zipBlob = buildZipBlob(entries);
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `filterroom_${images.length}photos.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showToast(formatSkippedVideosToast(images.length, videos.length, '已打包下載'));
    } catch (err) {
      if (err instanceof ZipTooLargeError) {
        showToast(err.message, 6000);
      } else {
        showToast('批次匯出失敗，請再試一次', 5000);
      }
    } finally {
      setBusyText('');
    }
  };

  // Batch sequential direct download (on mobile: shares all rendered photos together to save directly to Photo Library)
  const handleExportBatchDirect = async () => {
    const list = getSelectedExportList();
    if (list.length === 0) {
      showToast('請先勾選至少一張要下載的照片');
      return;
    }
    const { images, videos } = splitByMediaType(list);
    if (images.length === 1 && videos.length === 0) {
      await handleExportSingle(images[0]);
      return;
    }
    if (images.length === 0 && videos.length === 1) {
      await handleExportSingle(videos[0]);
      return;
    }

    const mobileShare = isMobilePhotoShareEnv();
    if (!mobileShare && images.length > 1) {
      showToast('開始逐張下載…若瀏覽器跳出詢問請允許「下載多個檔案」', 5000);
    }
    const { canvas: exportCanvas, renderer } = getSharedExportRenderer();
    const ext = getFileExt();

    try {
      const rendered: { blob: Blob; filename: string }[] = [];
      for (let i = 0; i < images.length; i += 1) {
        const photo = images[i];
        setBusyText(
          mobileShare
            ? `正在輸出成品 (${i + 1}/${images.length})…`
            : `逐張下載中 (${i + 1}/${images.length})…`,
        );
        const { canvas: finalCanvas, preset: photoPreset } = await renderFullResolution(
          photo,
          renderer,
          exportCanvas,
        );
        const blob = await canvasToBlob(finalCanvas, exportFormat, 0.95);
        const filename = `${photo.name}_${photoPreset.id}.${ext}`;
        if (mobileShare) {
          rendered.push({ blob, filename });
        } else {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = filename;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 5000);
          if (i < images.length - 1) {
            await new Promise((r) => setTimeout(r, 300));
          }
        }
      }
      if (mobileShare && rendered.length > 0) {
        const res = await saveImageBlobsToDevice(rendered);
        if (res === 'shared') {
          showToast(`已開啟系統分享，點「儲存 ${rendered.length} 張影像」即可存入相簿`);
        } else if (res === 'downloaded') {
          showToast(`已匯出完成 ${rendered.length} 張照片！`);
        }
      } else if (images.length > 0) {
        showToast(formatSkippedVideosToast(images.length, videos.length, '已逐張下載'));
      }
      for (let i = 0; i < videos.length; i += 1) {
        showToast(`接著匯出影片（${i + 1}/${videos.length}）…`, 2500);
        await handleExportSingle(videos[i]);
      }
    } catch {
      showToast('逐張下載失敗，請再試一次', 5000);
    } finally {
      setBusyText('');
    }
  };

  // Save checked photos directly into a user-chosen folder via File System Access API
  const handleExportToDirectory = async () => {
    const picker = (window as WindowWithDirPicker).showDirectoryPicker;
    if (!picker) return;
    const list = getSelectedExportList();
    if (list.length === 0) {
      showToast('請先勾選至少一張要儲存的照片');
      return;
    }
    const { images, videos } = splitByMediaType(list);
    if (images.length === 0) {
      showToast(formatSkippedVideosToast(0, videos.length, '寫入資料夾'));
      return;
    }

    let dirHandle: FileSystemDirectoryHandleLike;
    try {
      dirHandle = await picker({ mode: 'readwrite' });
    } catch (err) {
      if ((err as DOMException | null)?.name === 'AbortError') return;
      showToast('無法開啟資料夾權限', 4500);
      return;
    }

    const { canvas: exportCanvas, renderer } = getSharedExportRenderer();
    const ext = getFileExt();

    try {
      for (let i = 0; i < images.length; i += 1) {
        const photo = images[i];
        setBusyText(`寫入資料夾 (${i + 1}/${images.length})…`);
        await new Promise((r) => setTimeout(r, 16));
        const { canvas: finalCanvas, preset: photoPreset } = await renderFullResolution(
          photo,
          renderer,
          exportCanvas,
        );
        const blob = await canvasToBlob(finalCanvas, exportFormat, 0.95);
        const filename = `${String(i + 1).padStart(2, '0')}_${photo.name}_${photoPreset.id}.${ext}`;
        const fileHandle = await dirHandle.getFileHandle(filename, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(blob);
        await writable.close();
      }
      showToast(
        videos.length > 0
          ? `已儲存 ${images.length} 張照片至「${dirHandle.name}」；已略過 ${videos.length} 段影片`
          : `已儲存 ${images.length} 張照片至「${dirHandle.name}」資料夾！`,
        5000,
      );
    } catch {
      showToast('寫入資料夾失敗，請改用逐張下載或 ZIP', 5000);
    } finally {
      setBusyText('');
    }
  };

  // Export current look as a standard 33x33x33 .cube 3D LUT file
  const handleExportCube = async () => {
    try {
      const lut = await loadPresetLut(selectedPreset);
      const cubeStr = exportCubeLutString(lut, adjustments, `Filterroom_${selectedPreset.nameEn}`, 33);
      const blob = new Blob([cubeStr], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Filterroom_${selectedPreset.id}.cube`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showToast('已匯出色調 .cube（不含顆粒／光暈／美顏等空間效果）');
    } catch (err) {
      if (err instanceof LutLoadError) {
        showToast(`濾鏡「${selectedPreset.name}」LUT 載入失敗，無法匯出 .cube`, 5000);
      } else {
        showToast('匯出 .cube 失敗，請再試一次', 4000);
      }
    }
  };

  const handleCropPointerDown = (e: PointerEvent<HTMLElement>, handle: CropHandle) => {
    if (!activePhoto || !stageWrapperRef.current) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = stageWrapperRef.current.getBoundingClientRect();
    cropDragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      rect: { ...activeCrop.rect },
      boxW: Math.max(1, rect.width),
      boxH: Math.max(1, rect.height),
    };
    setCropDrag(handle);
  };

  const isBeautyBrushActive =
    inspectorTab === 'beauty' &&
    beautyBrushMode !== 'none' &&
    !isCropMode &&
    !isActiveVideo &&
    !peekOriginal &&
    !!activePhoto;

  // Split divider, crop box, radial relight handle, beauty brush, & zoom-pan pointer handlers
  const handleStagePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (pinchRef.current || e.button !== 0 || draggingSplit || cropDrag || draggingRelight) return;
    if ((e.target as HTMLElement).closest('.stage-controls, .split-divider, .crop-box, .crop-handle, .relight-handle')) {
      return;
    }

    // Interactive Beauty Brush: Spot Healing Tap or Wrinkle Softener Stroke
    if (isBeautyBrushActive && stageWrapperRef.current) {
      const rect = stageWrapperRef.current.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
      const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
      if (nx >= 0 && nx <= 1 && ny >= 0 && ny <= 1) {
        e.currentTarget.setPointerCapture(e.pointerId);
        if (beautyBrushMode === 'spot') {
          const newSpot: BeautyHealSpot = {
            id: `spot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            mode: 'spot',
            x: Math.round(nx * 10000) / 10000,
            y: Math.round(ny * 10000) / 10000,
            radius: Math.round(beautyBrushSize) / 1000,
            strength: 0.96,
          };
          updateActivePhoto((p) => ({
            ...p,
            adjustments: {
              ...p.adjustments,
              beautyHealSpots: [...(p.adjustments.beautyHealSpots ?? []), newSpot],
            },
          }));
        } else if (beautyBrushMode === 'wrinkle') {
          setBeautyWrinkleStroke({ x1: nx, y1: ny, x2: nx, y2: ny });
        }
        return;
      }
    }

    if (zoom <= 1) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    panStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
    setPanning(true);
  };

  const handleStagePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (pinchRef.current) return;
    if (isBeautyBrushActive && stageWrapperRef.current) {
      const rect = stageWrapperRef.current.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
      const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
      if (nx >= 0 && nx <= 1 && ny >= 0 && ny <= 1) {
        setBeautyBrushHover({ x: nx, y: ny });
      } else {
        setBeautyBrushHover(null);
      }
      if (beautyWrinkleStroke) {
        setBeautyWrinkleStroke((prev) =>
          prev
            ? {
                ...prev,
                x2: Math.max(0, Math.min(1, nx)),
                y2: Math.max(0, Math.min(1, ny)),
              }
            : null,
        );
        return;
      }
    } else if (beautyBrushHover) {
      setBeautyBrushHover(null);
    }

    if (draggingRelight && stageWrapperRef.current) {
      const rect = stageWrapperRef.current.getBoundingClientRect();
      const nx = Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / Math.max(1, rect.width)));
      const ny = Math.max(0.02, Math.min(0.98, (e.clientY - rect.top) / Math.max(1, rect.height)));
      updateActivePhoto((p) => ({
        ...p,
        adjustments: {
          ...p.adjustments,
          relightX: Math.round(nx * 1000) / 1000,
          relightY: Math.round(ny * 1000) / 1000,
        },
      }));
      return;
    }
    if (cropDrag && cropDragStartRef.current && activePhoto) {
      const start = cropDragStartRef.current;
      const dx = (e.clientX - start.clientX) / start.boxW;
      const dy = (e.clientY - start.clientY) / start.boxH;
      const { width: ow, height: oh } = getOrientedDimensions(
        activePhoto.width,
        activePhoto.height,
        activeCrop.rotate90,
      );
      const nextRect = resizeCropRect(
        start.rect,
        cropDrag,
        dx,
        dy,
        ow,
        oh,
        activeCrop.aspectRatio,
      );
      updateActiveCrop((prev) => ({ ...prev, rect: nextRect }));
      return;
    }
    if (draggingSplit && stageWrapperRef.current) {
      const rect = stageWrapperRef.current.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
      setSplitPos(Math.max(2, Math.min(98, pct)));
      return;
    }
    if (panning) {
      const dx = e.clientX - panStartRef.current.clientX;
      const dy = e.clientY - panStartRef.current.clientY;
      // 1:1 drag, clamped to the stage so the photo cannot be dragged
      // out of view (previously unclamped: a 300px drag at 150% left
      // only a narrow strip, while a 100px drag barely moved anything
      // visible because the image was already far off-stage).
      setPan(
        clampPanForStage(
          { x: panStartRef.current.panX + dx, y: panStartRef.current.panY + dy },
          zoom,
        ),
      );
    }
  };

  const handleStagePointerUp = () => {
    if (beautyWrinkleStroke) {
      const s = beautyWrinkleStroke;
      setBeautyWrinkleStroke(null);
      const newStroke: BeautyHealSpot = {
        id: `wrinkle-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        mode: 'wrinkle',
        x: Math.round(s.x1 * 10000) / 10000,
        y: Math.round(s.y1 * 10000) / 10000,
        x2: Math.round(s.x2 * 10000) / 10000,
        y2: Math.round(s.y2 * 10000) / 10000,
        radius: Math.round(beautyBrushSize) / 1000,
        strength: 0.78,
      };
      updateActivePhoto((p) => ({
        ...p,
        adjustments: {
          ...p.adjustments,
          beautyHealSpots: [...(p.adjustments.beautyHealSpots ?? []), newStroke],
        },
      }));
    }
    if (draggingRelight) setDraggingRelight(false);
    if (cropDrag) {
      setCropDrag(null);
      cropDragStartRef.current = null;
    }
    if (draggingSplit) setDraggingSplit(false);
    if (panning) setPanning(false);
  };

  const handleStageDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isCropMode || isBeautyBrushActive) return;
    if ((e.target as HTMLElement).closest('.stage-controls, .split-divider, .relight-handle')) return;
    if (zoom > 1.05 || zoom < 0.95) {
      resetZoom();
    } else {
      applyZoom(2);
    }
  };

  const onDropStage = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files?.length) void handleFiles(e.dataTransfer.files);
  };

  const onPhotoInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) void handleFiles(e.target.files);
    e.target.value = '';
  };

  const onCubeInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) void handleFiles(e.target.files);
    e.target.value = '';
  };

  const isBatchMode = photos.length > 1;
  const hasUserPhotos = photos.some((p) => !p.isSample);
  const selectedCount = photos.filter((p) => !p.isSample && p.selected !== false).length;
  const allSelected = photos.length > 0 && photos.every((p) => p.selected !== false);

  return (
    <div
      className={`studio-shell ${studioMode === 'darkroom' ? 'mode-darkroom' : 'mode-collage'} ${panning ? 'is-stage-panning' : ''} ${isBatchMode ? 'is-batch-mode' : ''}`}
    >
      {/* ==================== Top Header ==================== */}
      <header className="studio-header">
        <div className="header-left-group">
          <div className="brand-group">
            <div className="brand-mark">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand-mark.png?v=2" alt="濾光室 Filterroom" className="brand-mark-img" draggable={false} />
            </div>
            <div className="brand-text">
              <h1>
                濾光室<span className="brand-en"> Filterroom</span>
              </h1>
              <span>3D LUT DARKROOM • {gpuActive ? 'WEBGL GPU' : '2D ENGINE'}</span>
            </div>
          </div>

          <div className="mode-switcher" role="tablist" aria-label="工作模式">
            <button
              type="button"
              role="tab"
              aria-selected={studioMode === 'darkroom'}
              className={`mode-switch-btn ${studioMode === 'darkroom' ? 'active' : ''}`}
              onClick={() => switchStudioMode('darkroom')}
            >
              <span className="mode-label-full">暗房修圖</span>
              <span className="mode-label-short">修圖</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={studioMode === 'collage'}
              className={`mode-switch-btn ${studioMode === 'collage' ? 'active' : ''}`}
              onClick={() => {
                if (collageItems.length === 0) {
                  void handleSendToCollage();
                } else {
                  switchStudioMode('collage');
                }
              }}
            >
              <span className="mode-label-full">照片拼貼</span>
              <span className="mode-label-short">拼貼</span>
            </button>
          </div>
        </div>

        {studioMode === 'darkroom' && (
          <div className="header-center" role="toolbar" aria-label="預覽工具">
            <button
              type="button"
              className="tool-btn"
              onClick={handleUndo}
              disabled={!historyNav.canUndo}
              title="還原上一步 (Ctrl/Cmd + Z)"
            >
              ↶ 還原
            </button>
            <button
              type="button"
              className="tool-btn"
              onClick={handleRedo}
              disabled={!historyNav.canRedo}
              title="重做 (Ctrl/Cmd + Shift + Z)"
            >
              ↷ 重做
            </button>
            <button
              type="button"
              className={`tool-btn ${splitMode ? 'active' : ''}`}
              onClick={() => setSplitMode((v) => !v)}
              disabled={!activePhoto}
              aria-pressed={splitMode}
            >
              ◧ Before / After
            </button>
            <button
              type="button"
              className={`tool-btn tool-btn-optional ${peekOriginal ? 'active' : ''}`}
              aria-pressed={peekOriginal}
              aria-label="按住暫時檢視原圖"
              style={{ touchAction: 'none' }}
              onPointerDown={(e) => {
                e.preventDefault();
                setPeekOriginal(true);
              }}
              onPointerUp={() => setPeekOriginal(false)}
              onPointerLeave={() => setPeekOriginal(false)}
              onPointerCancel={() => setPeekOriginal(false)}
              onContextMenu={(e) => e.preventDefault()}
              disabled={!activePhoto}
            >
              ◉ 按住看原圖 (Space)
            </button>
            <button
              type="button"
              className="tool-btn tool-btn-optional"
              onClick={handleResetAdjustments}
              disabled={!activePhoto}
            >
              ↺ 重設微調
            </button>
            <button
              type="button"
              className={`tool-btn tool-btn-optional ${shortcutsOpen ? 'active' : ''}`}
              onClick={() => setShortcutsOpen((v) => !v)}
              title="鍵盤快捷鍵說明 (?)"
              aria-label="鍵盤快捷鍵說明"
            >
              ?
            </button>
          </div>
        )}

        {/* Desktop Header Actions (> 960px) */}
        <div className="header-actions desktop-only">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => cubeInputRef.current?.click()}
            title="匯入標準 .cube 3D LUT 檔（Lightroom / DaVinci Resolve）"
          >
            ＋ <span className="btn-label-desktop">匯入 </span>.cube
            {customPresets.length > 0 ? `（${customPresets.length}）` : ''}
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => fileInputRef.current?.click()}
          >
            ↑ 上傳照片
          </button>
          {(hasUserPhotos || isBatchMode) && (
            <div className="header-batch-anchor mobile-menu-anchor">
              <button
                type="button"
                className="btn-secondary"
                aria-expanded={desktopBatchMenuOpen}
                aria-haspopup="menu"
                onClick={() => {
                  setMobileExportMenuOpen(false);
                  setMobileMoreMenuOpen(false);
                  setDesktopBatchMenuOpen((v) => !v);
                }}
              >
                批次 ▾
              </button>
              {desktopBatchMenuOpen && (
                <div className="mobile-popover-menu" role="menu" aria-label="批次操作">
                  {hasUserPhotos && (
                    <button
                      type="button"
                      role="menuitem"
                      className="mobile-popover-item"
                      onClick={() => {
                        setDesktopBatchMenuOpen(false);
                        handleClearAllPhotos();
                      }}
                      disabled={!!busyText}
                    >
                      清空全部
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    className="mobile-popover-item"
                    onClick={() => {
                      setDesktopBatchMenuOpen(false);
                      void handleExportSingle();
                    }}
                    disabled={!activePhoto || !!busyText}
                  >
                    下載此張 ↓
                  </button>
                  {isBatchMode && selectedCount > 1 && (
                    <button
                      type="button"
                      role="menuitem"
                      className="mobile-popover-item"
                      onClick={() => {
                        setDesktopBatchMenuOpen(false);
                        void handleExportBatchZip();
                      }}
                      disabled={!activePhoto || !!busyText}
                    >
                      打包 ZIP ({selectedCount})
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
          <button
            type="button"
            className="btn-primary"
            onClick={() =>
              isBatchMode
                ? selectedCount > 1
                  ? void handleExportBatchDirect()
                  : selectedCount === 1
                    ? void handleExportBatchDirect()
                    : void handleExportSingle()
                : void handleExportSingle()
            }
            disabled={!activePhoto || !!busyText}
            title={
              studioMode === 'collage'
                ? '下載暗房修圖的單張成品（不是拼貼）；拼貼成品請用拼貼面板的「匯出拼貼」'
                : '下載目前照片的修圖成品'
            }
          >
            {busyText
              ? busyText
              : studioMode === 'collage'
                ? '下載暗房成品 ↓'
                : isBatchMode
                  ? selectedCount > 1
                    ? `逐張下載 (${selectedCount}) ↓`
                    : selectedCount === 1
                      ? '下載已選 (1) ↓'
                      : '下載此張 ↓'
                  : '下載成品 ↓'}
          </button>
        </div>

        {/* Mobile Header Actions (<= 960px): max 3 clean buttons */}
        <div className="header-actions mobile-only">
          <button
            type="button"
            className="btn-secondary mobile-hdr-btn"
            onClick={() => {
              setMobileExportMenuOpen(false);
              setMobileMoreMenuOpen(false);
              fileInputRef.current?.click();
            }}
          >
            ↑ 上傳
          </button>
          <div className="mobile-menu-anchor">
            <button
              type="button"
              className="btn-primary mobile-hdr-btn"
              disabled={!activePhoto || !!busyText}
              aria-expanded={mobileExportMenuOpen}
              onClick={() => {
                setMobileMoreMenuOpen(false);
                setMobileExportMenuOpen((v) => !v);
              }}
            >
              {busyText ? '處理中…' : '匯出 ▾'}
            </button>
            {mobileExportMenuOpen && (
              <div className="mobile-popover-menu" role="menu" aria-label="匯出選項">
                <div className="mobile-popover-format-row" role="group" aria-label="輸出格式">
                  {(
                    [
                      ['image/jpeg', 'JPG'],
                      ['image/png', 'PNG'],
                      ['image/webp', 'WebP'],
                    ] as const
                  ).map(([mime, label]) => (
                    <button
                      key={mime}
                      type="button"
                      className={`mobile-popover-format-btn ${exportFormat === mime ? 'active' : ''}`}
                      onClick={() => setExportFormat(mime)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {activePhoto &&
                  Math.max(
                    getCroppedDimensions(activePhoto.width, activePhoto.height, activeCrop).width,
                    getCroppedDimensions(activePhoto.width, activePhoto.height, activeCrop).height,
                  ) < 1600 && (
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={exportUpscale2x}
                      className={`mobile-popover-item ${exportUpscale2x ? 'accent' : ''}`}
                      onClick={() => setExportUpscale2x((v) => !v)}
                    >
                      <span>{exportUpscale2x ? '✓ 2× 高清放大匯出' : '○ 2× 高清放大匯出'}</span>
                      <small>長邊 &lt; 1600px</small>
                    </button>
                  )}
                <button
                  type="button"
                  role="menuitem"
                  className={`mobile-popover-item ${!isBatchMode ? 'accent' : ''}`}
                  onClick={() => {
                    setMobileExportMenuOpen(false);
                    void handleExportSingle();
                  }}
                >
                  <span>下載此張</span>
                  <small>{activePhoto?.name}</small>
                </button>
                {isBatchMode && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      className="mobile-popover-item accent"
                      disabled={selectedCount === 0}
                      onClick={() => {
                        setMobileExportMenuOpen(false);
                        void handleExportBatchDirect();
                      }}
                    >
                      <span>逐張下載（{selectedCount} 張）</span>
                      <small>免解壓縮</small>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="mobile-popover-item"
                      disabled={selectedCount === 0}
                      onClick={() => {
                        setMobileExportMenuOpen(false);
                        void handleExportBatchZip();
                      }}
                    >
                      <span>打包 ZIP（{selectedCount} 張）</span>
                      <small>單一壓縮檔</small>
                    </button>
                    {canPickDirectory && (
                      <button
                        type="button"
                        role="menuitem"
                        className="mobile-popover-item"
                        disabled={selectedCount === 0}
                        onClick={() => {
                          setMobileExportMenuOpen(false);
                          void handleExportToDirectory();
                        }}
                      >
                        <span>📁 存到資料夾（{selectedCount} 張）</span>
                      </button>
                    )}
                  </>
                )}
                <button
                  type="button"
                  role="menuitem"
                  className="mobile-popover-item"
                  onClick={() => {
                    setMobileExportMenuOpen(false);
                    void handleExportCube();
                  }}
                >
                  <span>匯出色調 .cube</span>
                  <small>目前調色配方</small>
                </button>
              </div>
            )}
          </div>
          <div className="mobile-menu-anchor">
            <button
              type="button"
              className="btn-secondary mobile-more-btn"
              aria-label="更多操作"
              aria-expanded={mobileMoreMenuOpen}
              onClick={() => {
                setMobileExportMenuOpen(false);
                setMobileMoreMenuOpen((v) => !v);
              }}
            >
              ⋯
            </button>
            {mobileMoreMenuOpen && (
              <div className="mobile-popover-menu" role="menu" aria-label="更多操作">
                <button
                  type="button"
                  role="menuitem"
                  className="mobile-popover-item"
                  onClick={() => {
                    setMobileMoreMenuOpen(false);
                    cubeInputRef.current?.click();
                  }}
                >
                  <span>＋ 匯入 .cube 3D LUT</span>
                </button>
                {hasUserPhotos && (
                  <button
                    type="button"
                    role="menuitem"
                    className="mobile-popover-item danger"
                    disabled={!!busyText}
                    onClick={() => {
                      setMobileMoreMenuOpen(false);
                      handleClearAllPhotos();
                    }}
                  >
                    <span>清空全部照片</span>
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  className="mobile-popover-item"
                  onClick={() => {
                    setMobileMoreMenuOpen(false);
                    setShortcutsOpen(true);
                  }}
                >
                  <span>快捷鍵與操作提示</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {(mobileExportMenuOpen || mobileMoreMenuOpen || desktopBatchMenuOpen) && (
        <div
          className="mobile-menu-backdrop"
          aria-hidden="true"
          onClick={() => {
            setMobileExportMenuOpen(false);
            setMobileMoreMenuOpen(false);
            setDesktopBatchMenuOpen(false);
          }}
        />
      )}

      {/* Mobile Quick Toolbar (<= 960px, Darkroom mode only) */}
      {studioMode === 'darkroom' && (
        <div className="mobile-quick-bar" role="toolbar" aria-label="手機快捷工具列">
          <button
            type="button"
            className="mobile-quick-btn"
            onClick={handleUndo}
            disabled={!historyNav.canUndo}
            aria-label="上一步（還原）"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 14 4 9l5-5" />
              <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
            </svg>
          </button>
          <button
            type="button"
            className="mobile-quick-btn"
            onClick={handleRedo}
            disabled={!historyNav.canRedo}
            aria-label="下一步（重做）"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m15 14 5-5-5-5" />
              <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
            </svg>
          </button>
          <button
            type="button"
            className={`mobile-quick-btn ${splitMode ? 'active' : ''}`}
            onClick={() => setSplitMode((v) => !v)}
            disabled={!activePhoto}
          >
            ◧ 對比
          </button>
          <button
            type="button"
            className={`mobile-quick-btn ${peekOriginal ? 'active' : ''}`}
            style={{ touchAction: 'none' }}
            onPointerDown={(e) => {
              e.preventDefault();
              setPeekOriginal(true);
            }}
            onPointerUp={() => setPeekOriginal(false)}
            onPointerLeave={() => setPeekOriginal(false)}
            onPointerCancel={() => setPeekOriginal(false)}
            onContextMenu={(e) => e.preventDefault()}
            disabled={!activePhoto}
          >
            ◉ 原圖
          </button>
          <button
            type="button"
            className="mobile-quick-btn"
            onClick={handleResetAdjustments}
            disabled={!activePhoto}
          >
            ↺ 重設
          </button>
        </div>
      )}

      {/* ==================== Main Workspace ==================== */}
      {studioMode === 'collage' ? (
        <CollageStudio
          items={collageItems}
          config={collageConfig}
          overlays={collageOverlays}
          onItemsChange={setCollageItems}
          onConfigChange={setCollageConfig}
          onOverlaysChange={setCollageOverlays}
          onAddFiles={handleAddCollageFiles}
          onSyncFromDarkroom={handleSendToCollage}
          onAddSamplePhotos={handleAddSamplePhotos}
          showToast={showToast}
        />
      ) : (
      <div className="studio-body">
        <section className="stage-column">
          {/* Canvas Stage */}
          <div
            ref={stageRef}
            className={`canvas-stage ${isDragOver ? 'drag-over' : ''} ${zoom > 1 ? (panning ? 'is-panning' : 'can-pan') : ''} ${activePhoto?.hasAlpha ? 'has-alpha' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={onDropStage}
            onPointerDown={handleStagePointerDown}
            onPointerMove={handleStagePointerMove}
            onPointerUp={handleStagePointerUp}
            onPointerCancel={handleStagePointerUp}
            onDoubleClick={handleStageDoubleClick}
          >
            {/* First-screen loading state: previously the stage and all
                filter thumbnails were simply black for tens of seconds
                with no hint that anything was loading. */}
            {isInitialLoading && !importProgress && (
              <div className="stage-loading" role="status" aria-live="polite">
                <span className="stage-spinner" aria-hidden="true" />
                <strong>{initialSampleFailed ? '範例照片載入失敗' : '正在載入範例照片…'}</strong>
                <span>
                  {initialSampleFailed
                    ? '請拖放自己的照片開始修圖（支援 JPG / PNG / WebP / GIF / AVIF）'
                    : '正在載入底片街景範例與 3D LUT，請稍候'}
                </span>
              </div>
            )}
            {/* Import in progress and nothing of it on screen yet: cover the
                old photo so it is obvious the upload is being processed. */}
            {importProgress && importProgress.committed === 0 && (
              <div className="stage-loading import-loading" role="status" aria-live="polite">
                <span className="stage-spinner" aria-hidden="true" />
                <strong>
                  正在載入照片 {Math.min(importProgress.done + 1, importProgress.total)} / {importProgress.total}
                </strong>
                <span>第一張好了就會先顯示，其餘的會在背景繼續載入</span>
              </div>
            )}
            {activePhoto && isSelectedLutLoading && (
              <span className="stage-badge lut-loading-badge" role="status">
                正在載入 LUT…
              </span>
            )}
            {activePhoto && (
              <>
                <span className="stage-badge top-left">
                  {isCropMode
                    ? '裁切構圖模式（拖曳邊角縮放，切回其他分頁立即套用）'
                    : peekOriginal
                      ? 'BEFORE · 原圖'
                      : splitMode
                        ? 'Before ◄ ► After'
                        : activePhoto.isSample
                          ? `${activePhoto.name}（可拖放自己的照片）`
                          : activePhoto.name}
                </span>
                <span className="stage-badge top-right">
                  {selectedPreset.name} · {adjustments.lutIntensity}%
                </span>
                <span className="stage-badge bottom-left">
                  {(() => {
                    const dims = getCroppedDimensions(activePhoto.width, activePhoto.height, activeCrop);
                    return `${dims.width} × ${dims.height} px`;
                  })()}
                </span>

                {!isCropMode && splitMode && !peekOriginal && (
                  <>
                    <span className="split-side-tag before">BEFORE 原圖</span>
                    <span className="split-side-tag after">AFTER 濾鏡</span>
                  </>
                )}

                <div
                  ref={stageWrapperRef}
                  className="canvas-wrapper"
                  style={{
                    transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                    transition:
                      panning || pinching || draggingSplit || cropDrag || draggingRelight
                        ? 'none'
                        : 'transform 0.14s ease-out',
                  }}
                >
                  <canvas ref={displayCanvasRef} className="stage-canvas" />

                  {/* Original layer for split-compare or peek-original */}
                  {!isCropMode && (
                    <div
                      className="original-overlay"
                      style={{
                        clipPath: peekOriginal
                          ? 'inset(0 0 0 0)'
                          : splitMode
                            ? `inset(0 ${(100 - splitPos).toFixed(2)}% 0 0)`
                            : 'inset(0 100% 0 0)',
                      }}
                    >
                      <canvas ref={originalCanvasRef} />
                    </div>
                  )}

                  {/* Interactive Radial Relight Guide & Draggable Center Point */}
                  {!isCropMode && !peekOriginal && adjustments.relightEnabled && showRelightGuide && (() => {
                    const dims = getCroppedDimensions(activePhoto.width, activePhoto.height, activeCrop);
                    const { rx, ry } = getRelightRadii(
                      dims.width,
                      dims.height,
                      adjustments.relightSize,
                      adjustments.relightShape,
                    );
                    const cxPct = `${(adjustments.relightX * 100).toFixed(2)}%`;
                    const cyPct = `${(adjustments.relightY * 100).toFixed(2)}%`;
                    return (
                      <div className="relight-overlay" aria-hidden="false">
                        <div
                          className={`relight-ring ${draggingRelight ? 'dragging' : ''}`}
                          style={{
                            left: cxPct,
                            top: cyPct,
                            width: `${(rx * 200).toFixed(2)}%`,
                            height: `${(ry * 200).toFixed(2)}%`,
                          }}
                        />
                        <button
                          type="button"
                          className={`relight-handle ${draggingRelight ? 'dragging' : ''}`}
                          style={{ left: cxPct, top: cyPct }}
                          aria-label="拖曳移動局部補光中心點"
                          title="拖曳移動補光中心至人物或主體"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.currentTarget.setPointerCapture(e.pointerId);
                            setDraggingRelight(true);
                          }}
                        />
                      </div>
                    );
                  })()}

                  {/* Interactive Beauty Brush Cursor & Wrinkle Stroke Guide */}
                  {isBeautyBrushActive && (beautyBrushHover || beautyWrinkleStroke) && (() => {
                    const dims = getCroppedDimensions(activePhoto.width, activePhoto.height, activeCrop);
                    const shortEdge = Math.min(dims.width, dims.height);
                    const rxPct = ((beautyBrushSize / 1000) * shortEdge / Math.max(1, dims.width)) * 200;
                    const ryPct = ((beautyBrushSize / 1000) * shortEdge / Math.max(1, dims.height)) * 200;
                    return (
                      <div className="beauty-brush-overlay" aria-hidden="true">
                        {beautyBrushHover && (
                          <div
                            className={`beauty-brush-cursor ${beautyBrushMode}`}
                            style={{
                              left: `${(beautyBrushHover.x * 100).toFixed(2)}%`,
                              top: `${(beautyBrushHover.y * 100).toFixed(2)}%`,
                              width: `${rxPct.toFixed(2)}%`,
                              height: `${ryPct.toFixed(2)}%`,
                            }}
                          />
                        )}
                        {beautyWrinkleStroke && (
                          <svg className="beauty-wrinkle-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
                            <line
                              x1={beautyWrinkleStroke.x1 * 100}
                              y1={beautyWrinkleStroke.y1 * 100}
                              x2={beautyWrinkleStroke.x2 * 100}
                              y2={beautyWrinkleStroke.y2 * 100}
                              stroke="rgba(255, 224, 166, 0.9)"
                              strokeWidth="0.65"
                              strokeDasharray="1.5 1"
                              strokeLinecap="round"
                            />
                          </svg>
                        )}
                      </div>
                    );
                  })()}

                  {!isCropMode && splitMode && !peekOriginal && (
                    <button
                      type="button"
                      className="split-divider"
                      style={{
                        left: `${splitPos}%`,
                        transform: `translateX(-50%) scaleX(${1 / Math.max(0.5, zoom)})`,
                      }}
                      aria-label="調整 Before 與 After 分割線，可用左右方向鍵"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        e.currentTarget.setPointerCapture(e.pointerId);
                        cancelSplitHint();
                        setDraggingSplit(true);
                      }}
                      onKeyDown={(e) => {
                        cancelSplitHint();
                        if (e.key === 'ArrowLeft') {
                          e.preventDefault();
                          setSplitPos((p) => Math.max(0, p - 2));
                        } else if (e.key === 'ArrowRight') {
                          e.preventDefault();
                          setSplitPos((p) => Math.min(100, p + 2));
                        }
                      }}
                    >
                      <span
                        className="split-knob"
                        style={{
                          transform: `translate(-50%, -50%) scaleY(${1 / Math.max(0.5, zoom)})`,
                        }}
                        aria-hidden="true"
                      />
                    </button>
                  )}

                  {/* Interactive Crop Box Overlay (shown in Crop tab) */}
                  {isCropMode && (
                    <div className="crop-overlay">
                      <div
                        className="crop-box"
                        style={{
                          left: `${(activeCrop.rect.x * 100).toFixed(3)}%`,
                          top: `${(activeCrop.rect.y * 100).toFixed(3)}%`,
                          width: `${(activeCrop.rect.w * 100).toFixed(3)}%`,
                          height: `${(activeCrop.rect.h * 100).toFixed(3)}%`,
                        }}
                        onPointerDown={(e) => handleCropPointerDown(e, 'move')}
                      >
                        <div className={`crop-grid thirds ${cropDrag !== null && !straightening ? 'visible' : ''}`} />
                        <div className={`crop-grid straighten ${straightening ? 'visible' : ''}`} />
                        {(['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const).map((h) => (
                          <button
                            key={h}
                            type="button"
                            className={`crop-handle ${h}`}
                            aria-label={`調整裁切框 ${h}`}
                            onPointerDown={(e) => handleCropPointerDown(e, h)}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Floating Stage Controls: Before/After & Zoom */}
                <div
                  className="stage-controls"
                  role="toolbar"
                  aria-label="縮放與前後對比工具"
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className={`stage-ctrl-btn ${splitMode ? 'active' : ''}`}
                    onClick={() => setSplitMode((v) => !v)}
                    title="切換 Before / After 分割對比"
                  >
                    ◧ Before / After
                  </button>
                  <span className="stage-ctrl-sep" aria-hidden="true" />
                  <button
                    type="button"
                    className="stage-ctrl-btn"
                    onClick={() => applyZoom(zoom - 0.25)}
                    disabled={zoom <= 0.5}
                    aria-label="縮小"
                    title="縮小 (-)"
                  >
                    −
                  </button>
                  <button
                    type="button"
                    className="stage-ctrl-btn"
                    onClick={resetZoom}
                    title="重設為 100% 適配 (0)"
                  >
                    {Math.round(zoom * 100)}%
                  </button>
                  <button
                    type="button"
                    className="stage-ctrl-btn"
                    onClick={() => applyZoom(zoom + 0.25)}
                    disabled={zoom >= 4}
                    aria-label="放大"
                    title="放大 (+)"
                  >
                    ＋
                  </button>
                  {(zoom !== 1 || pan.x !== 0 || pan.y !== 0) && (
                    <button
                      type="button"
                      className="stage-ctrl-btn"
                      onClick={resetZoom}
                      title="恢復適配畫面"
                    >
                      適配
                    </button>
                  )}
                </div>

                {/* Compact Darkroom Video Playback & Trim Bar */}
                {isActiveVideo && activePhoto && (() => {
                  const totalDur = Math.max(0.2, activePhoto.duration ?? 5);
                  const tStart = activePhoto.trimStart ?? 0;
                  const tEnd = activePhoto.trimEnd ?? Math.min(totalDur, MAX_VIDEO_TRIM_SEC);
                  const clipDur = Math.max(0.1, tEnd - tStart);
                  return (
                    <div
                      className="darkroom-video-bar desktop-only-float"
                      role="region"
                      aria-label="影片播放與秒數裁剪控制列"
                      onPointerDown={(e) => e.stopPropagation()}
                    >
                      <div className="darkroom-video-bar-actions">
                        <button
                          type="button"
                          className="darkroom-video-btn"
                          onClick={() => setDarkroomVideoPlaying((v) => !v)}
                          aria-label={darkroomVideoPlaying ? '暫停影片' : '播放影片'}
                          title={darkroomVideoPlaying ? '暫停' : '播放'}
                        >
                          {darkroomVideoPlaying ? '⏸' : '▶'}
                        </button>
                        <button
                          type="button"
                          className={`darkroom-video-btn ${!activePhoto.muted ? 'active' : ''}`}
                          onClick={toggleActiveVideoMute}
                          aria-label={activePhoto.muted ? '開啟影片原聲' : '靜音'}
                          title={activePhoto.muted ? '已靜音（點擊開啟原聲）' : '原聲開啟（點擊靜音）'}
                        >
                          {activePhoto.muted ? '🔇' : '🔊'}
                        </button>
                        <span className="darkroom-video-dur-pill" title="已裁剪片段長度（上限 60 秒）">
                          {clipDur.toFixed(1)}s
                        </span>
                      </div>
                      <div className="darkroom-video-trim-group">
                        <label className="darkroom-video-trim-item">
                          <span>起 {tStart.toFixed(1)}s</span>
                          <input
                            type="range"
                            min={0}
                            max={Math.max(0, totalDur - 0.1)}
                            step={0.1}
                            value={tStart}
                            onChange={(e) => updateActiveVideoTrim(Number(e.target.value), tEnd)}
                          />
                        </label>
                        <label className="darkroom-video-trim-item">
                          <span>終 {tEnd.toFixed(1)}s</span>
                          <input
                            type="range"
                            min={0.1}
                            max={totalDur}
                            step={0.1}
                            value={tEnd}
                            onChange={(e) => updateActiveVideoTrim(tStart, Number(e.target.value))}
                          />
                        </label>
                      </div>
                    </div>
                  );
                })()}
              </>
            )}

            {darkroomVideoExportProgress && (
              <div
                className="darkroom-video-export-overlay"
                role="dialog"
                aria-modal="true"
                aria-label="正在匯出調色影片"
                onPointerDown={(e) => e.stopPropagation()}
              >
                <div className="darkroom-video-export-card">
                  <div className="darkroom-video-export-head">
                    <strong>正在匯出調色影片…</strong>
                    <span>
                      {darkroomVideoExportProgress.percent}% · 剩餘約 {darkroomVideoExportProgress.remainingSec} 秒
                    </span>
                  </div>
                  <div className="darkroom-video-export-track">
                    <div
                      className="darkroom-video-export-fill"
                      style={{ width: `${darkroomVideoExportProgress.percent}%` }}
                    />
                  </div>
                  {darkroomVideoExportProgress.totalSec > 30 && (
                    <p className="darkroom-video-export-warn">
                      ⚠ 匯出採等時長錄製（約 {Math.ceil(darkroomVideoExportProgress.totalSec)} 秒），過程中請保持螢幕開啟、勿切換分頁。
                    </p>
                  )}
                  <button
                    type="button"
                    className="btn-secondary btn-full"
                    onClick={handleCancelDarkroomVideoExport}
                  >
                    取消錄製
                  </button>
                </div>
              </div>
            )}

            {isDragOver && (
              <div className="drop-hint-overlay">
                <strong>放開即可匯入</strong>
                <span>支援 JPG / PNG / WebP / GIF / AVIF、短影片（MP4 / MOV / WebM）或 .cube（HEIC 請先轉檔）</span>
              </div>
            )}

            {toast && (
              <div key={toastSeq} className={`stage-toast ${toastLeaving ? 'leaving' : ''}`} role="status">
                {toast}
              </div>
            )}
          </div>

          {/* Desktop Batch Filmstrip (shown on > 960px when >= 2 photos) */}
          {isBatchMode && (
              <div
                className="batch-strip-shell"
                aria-label="批次修圖膠捲列"
              >
              <div className="batch-meta">
                <strong>
                  已挑 {selectedCount} / {photos.length} 張
                </strong>
                <div className="batch-meta-actions">
                  <button
                    type="button"
                    className="batch-mini-btn"
                    onClick={handleSelectAllPhotos}
                    disabled={allSelected}
                  >
                    全選
                  </button>
                  <button
                    type="button"
                    className="batch-mini-btn"
                    onClick={handleDeselectAllPhotos}
                    disabled={selectedCount === 0}
                  >
                    全不選
                  </button>
                  <button
                    type="button"
                    className="batch-mini-btn"
                    onClick={handleSelectOnlyActive}
                    disabled={!activePhoto}
                    title="只勾選目前檢視的這張照片"
                  >
                    只選此張
                  </button>
                  <button
                    type="button"
                    className={`batch-mini-btn ${filterSelectedOnly ? 'active' : ''}`}
                    aria-pressed={filterSelectedOnly}
                    onClick={() => {
                      const next = !filterSelectedOnly;
                      setFilterSelectedOnly(next);
                      if (next && activePhoto && activePhoto.selected === false) {
                        const firstChecked = photos.find((p) => p.selected !== false);
                        if (firstChecked) setActivePhotoId(firstChecked.id);
                      }
                    }}
                    title="只顯示已勾選的照片（未勾選照片仍保留不刪除）"
                  >
                    只顯示已勾選（{selectedCount}）
                  </button>
                  <button
                    type="button"
                    className="batch-mini-btn accent"
                    onClick={handleSyncAdjustmentsToSelected}
                    disabled={!activePhoto || selectedCount === 0}
                    title="將目前這張照片的 LUT、光影、細節、HSL、底片質感與漏光複製到所有已勾選照片（保留各自裁切）"
                  >
                    套用這張調色到已勾選（{selectedCount} 張）
                  </button>
                  <button
                    type="button"
                    className="batch-mini-btn collage-cta"
                    onClick={() => void handleSendToCollage()}
                    disabled={!activePhoto || !!busyText}
                    title="將目前已勾選且套用各自 3D LUT、調色與裁切的照片直接帶入照片拼貼模式"
                  >
                    ⊞ 拼貼已勾選（{selectedCount > 0 ? selectedCount : 1} 張）
                  </button>
                  <button
                    type="button"
                    className="batch-mini-btn danger"
                    onClick={handleClearAllPhotos}
                    disabled={!hasUserPhotos || !!busyText}
                    title="刪除全部已上傳的照片並清空膠捲列"
                  >
                    全部刪除
                  </button>
                </div>
              </div>
              <div className="hscroll-wrap">
                {batchScroll.canScrollLeft && (
                  <>
                    <div className="hscroll-fade left" aria-hidden="true" />
                    <button
                      type="button"
                      className="hscroll-arrow left"
                      aria-label="向左捲動照片列"
                      onClick={() => batchScroll.scrollByPage(-1)}
                    >
                      ‹
                    </button>
                  </>
                )}
                <div
                  ref={batchStripRef}
                  className={`batch-strip hscroll-draggable ${batchScroll.isDragging ? 'is-dragging' : ''}`}
                >
                  {(() => {
                    const stripPhotos = filterSelectedOnly
                      ? photos.filter((p) => p.selected !== false)
                      : photos;
                    if (stripPhotos.length === 0) {
                      return (
                        <div className="batch-empty-hint">
                          <span>目前尚未勾選任何照片</span>
                          <button
                            type="button"
                            className="batch-mini-btn"
                            onClick={() => setFilterSelectedOnly(false)}
                          >
                            顯示全部（{photos.length}）
                          </button>
                        </div>
                      );
                    }
                    return stripPhotos.map((photo) => {
                      const isChecked = photo.selected !== false;
                      return (
                        <div key={photo.id} className="batch-thumb-wrap">
                          <button
                            type="button"
                            className={`batch-check ${isChecked ? 'checked' : ''}`}
                            role="checkbox"
                            aria-checked={isChecked}
                            aria-label={`${isChecked ? '取消勾選' : '勾選'} ${photo.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleTogglePhotoSelect(photo.id);
                            }}
                          >
                            ✓
                          </button>
                          <button
                            type="button"
                            className={`batch-thumb ${photo.id === activePhoto?.id ? 'active' : ''} ${isChecked ? '' : 'unselected'}`}
                            onClick={() => setActivePhotoId(photo.id)}
                            title={photo.name}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={photo.thumbUrl} alt={photo.name} draggable={false} />
                            {photo.mediaType === 'video' && (
                              <span className="batch-video-badge">
                                ▶ {formatDuration(photo.duration ?? 0)}
                              </span>
                            )}
                          </button>
                          <button
                            type="button"
                            className="batch-remove"
                            aria-label={`移除 ${photo.name}`}
                            onClick={() => handleRemovePhoto(photo.id)}
                          >
                            ×
                          </button>
                        </div>
                      );
                    });
                  })()}
                  <button
                    type="button"
                    className="batch-add-btn"
                    title="加入更多照片（JPG / PNG / WebP / GIF / AVIF、短影片，單張 ≤35MB）"
                    aria-label="加入更多照片"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    +
                  </button>
                </div>
                {batchScroll.canScrollRight && (
                  <>
                    <div className="hscroll-fade right" aria-hidden="true" />
                    <button
                      type="button"
                      className="hscroll-arrow right"
                      aria-label="向右捲動照片列"
                      onClick={() => batchScroll.scrollByPage(1)}
                    >
                      ›
                    </button>
                  </>
                )}
              </div>
              </div>
          )}

          {/* Bottom LUT Preset Dock */}
          <div className="lut-dock">
            <div className="category-bar">
              <div className="hscroll-wrap">
                {categoryScroll.canScrollLeft && (
                  <>
                    <div className="hscroll-fade left" aria-hidden="true" />
                    <button
                      type="button"
                      className="hscroll-arrow compact left"
                      aria-label="向左捲動分類列"
                      onClick={() => categoryScroll.scrollByPage(-1)}
                    >
                      ‹
                    </button>
                  </>
                )}
                <div
                  ref={categoryPillsRef}
                  className={`category-pills hscroll-draggable ${categoryScroll.isDragging ? 'is-dragging' : ''}`}
                  role="tablist"
                  aria-label="3D LUT 分類"
                >
                  {CATEGORY_LIST.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      role="tab"
                      aria-selected={category === cat.id}
                      className={`cat-pill ${category === cat.id ? 'active' : ''}`}
                      onClick={() => setCategory(cat.id)}
                    >
                      {cat.label}
                      {cat.id === 'favorites' && favoriteIds.length > 0 ? ` (${favoriteIds.length})` : ''}
                      {cat.id === 'custom' && customPresets.length > 0 ? ` (${customPresets.length})` : ''}
                    </button>
                  ))}
                </div>
                {categoryScroll.canScrollRight && (
                  <>
                    <div className="hscroll-fade right" aria-hidden="true" />
                    <button
                      type="button"
                      className="hscroll-arrow compact right"
                      aria-label="向右捲動分類列"
                      onClick={() => categoryScroll.scrollByPage(1)}
                    >
                      ›
                    </button>
                  </>
                )}
              </div>
              <div className="category-bar-right">
                <button
                  type="button"
                  className="grid-toggle-btn"
                  onClick={() => setLutGridOpen(true)}
                  disabled={visiblePresets.length === 0}
                  title="以多欄網格一次瀏覽目前分類的所有濾鏡"
                >
                  ⊞ 展開總覽
                </button>
                <span className="lut-count">{visiblePresets.length} LUTS</span>
              </div>
            </div>

            <div className="hscroll-wrap full-width">
              {lutScroll.canScrollLeft && (
                <>
                  <div className="hscroll-fade left" aria-hidden="true" />
                  <button
                    type="button"
                    className="hscroll-arrow left"
                    aria-label="向左捲動濾鏡列"
                    onClick={() => lutScroll.scrollByPage(-1)}
                  >
                    ‹
                  </button>
                </>
              )}
              <div
                ref={lutStripRef}
                className={`lut-strip hscroll-draggable ${lutScroll.isDragging ? 'is-dragging' : ''}`}
              >
                {visiblePresets.length === 0 ? (
                  <div className="lut-empty-custom">
                    {category === 'favorites' ? (
                      <>
                        <span>尚未收藏常用濾鏡 — 點擊任一濾鏡卡片右上角的 ☆ 即可加入收藏</span>
                        <button type="button" className="btn-secondary" onClick={() => setCategory('featured')}>
                          前往精選濾鏡
                        </button>
                      </>
                    ) : (
                      <>
                        <span>尚未匯入自訂 .cube 檔 — 支援 Lightroom / DaVinci Resolve 標準 3D LUT</span>
                        <button type="button" className="btn-secondary" onClick={() => cubeInputRef.current?.click()}>
                          ＋ 選擇 .cube 檔案
                        </button>
                      </>
                    )}
                  </div>
                ) : (
                  visiblePresets.map((preset) => {
                    const isFav = favoriteIds.includes(preset.id);
                    // Thumbnails render from the LUT cache; until a preset's
                    // LUT has loaded its card is a skeleton, not a black box.
                    const lutReady = Boolean(getCachedPresetLut(preset));
                    return (
                      <div key={preset.id} className="lut-card-wrap">
                        <button
                          type="button"
                          className={`lut-fav-btn ${isFav ? 'favorited' : ''}`}
                          aria-label={isFav ? `取消收藏 ${preset.name}` : `收藏 ${preset.name}`}
                          title={isFav ? '取消收藏' : '加入常用收藏'}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFavoritePreset(preset.id);
                          }}
                        >
                          {isFav ? '★' : '☆'}
                        </button>
                        <button
                          type="button"
                          className={`lut-card ${selectedPreset.id === preset.id ? 'active' : ''}`}
                          onClick={() => handleSelectPreset(preset)}
                        >
                          <div className={`lut-thumb-box ${lutReady ? '' : 'is-loading'}`}>
                            <canvas
                              ref={(el) => {
                                if (el) thumbCanvasMapRef.current.set(preset.id, el);
                                else thumbCanvasMapRef.current.delete(preset.id);
                              }}
                            />
                            {!lutReady && <span className="lut-loading-tag">載入 LUT 中…</span>}
                            <span className="lut-tag">{preset.tag}</span>
                          </div>
                          <span className="lut-card-title">{preset.name}</span>
                          <span className="lut-card-sub">{preset.nameEn}</span>
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
              {lutScroll.canScrollRight && (
                <>
                  <div className="hscroll-fade right" aria-hidden="true" />
                  <button
                    type="button"
                    className="hscroll-arrow right"
                    aria-label="向右捲動濾鏡列"
                    onClick={() => lutScroll.scrollByPage(1)}
                  >
                    ›
                  </button>
                </>
              )}
            </div>
          </div>
        </section>

        {/* ==================== Right Darkroom Inspector ==================== */}
        <aside className="inspector">
          {/* Live RGB Histogram */}
          <div className="histogram-box">
            <div className="histogram-head">
              <strong>{selectedPreset.name}</strong>
              <span>RGB 色階分佈</span>
            </div>
            <svg className="histogram-svg" viewBox="0 0 240 58" preserveAspectRatio="none" aria-label="即時色階直方圖">
              <path d={buildHistogramPath(histogram.r, 240, 58)} fill="rgba(239, 68, 68, 0.35)" />
              <path d={buildHistogramPath(histogram.g, 240, 58)} fill="rgba(34, 197, 94, 0.32)" />
              <path d={buildHistogramPath(histogram.b, 240, 58)} fill="rgba(59, 130, 246, 0.38)" />
              <path d={buildHistogramPath(histogram.luma, 240, 58)} fill="rgba(243, 244, 246, 0.2)" />
            </svg>
          </div>

          {/* Inspector Section Tabs */}
          <div className="inspector-tabs darkroom-5-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={inspectorTab === 'color'}
              className={`insp-tab ${inspectorTab === 'color' ? 'active' : ''}`}
              onClick={() => setInspectorTab('color')}
            >
              光影
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={inspectorTab === 'beauty'}
              className={`insp-tab ${inspectorTab === 'beauty' ? 'active' : ''}`}
              onClick={() => setInspectorTab('beauty')}
            >
              美顏
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={inspectorTab === 'film'}
              className={`insp-tab ${inspectorTab === 'film' ? 'active' : ''}`}
              onClick={() => setInspectorTab('film')}
            >
              質感
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={inspectorTab === 'crop'}
              className={`insp-tab ${inspectorTab === 'crop' ? 'active' : ''}`}
              onClick={() => setInspectorTab('crop')}
            >
              裁切
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={inspectorTab === 'export'}
              className={`insp-tab ${inspectorTab === 'export' ? 'active' : ''}`}
              onClick={() => setInspectorTab('export')}
            >
              相框
            </button>
          </div>

          <div className="inspector-scroll">
            {inspectorTab === 'color' && (
              <>
                <p className="section-desc">
                  <strong>{selectedPreset.nameEn}</strong> — {selectedPreset.description}
                </p>
                <div className="slider-group">
                  {COLOR_SLIDERS.map((s, idx) => {
                    const val = adjustments[s.key];
                    return (
                      <div key={s.key}>
                        {idx === 1 && <div className="slider-divider" />}
                        <SliderRow
                          label={s.label}
                          value={val}
                          min={s.min}
                          max={s.max}
                          defaultVal={getSliderResetValue(s.key, selectedPreset, s.defaultVal)}
                          onChange={(v) => handleSliderChange(s.key, v)}
                        />
                      </div>
                    );
                  })}
                </div>

                {/* Collapsible: Radial Relight (Subject Soft Light & Background Control) */}
                <div className="accordion-card">
                  <button
                    type="button"
                    className="accordion-head"
                    aria-expanded={relightOpen}
                    onClick={() => setRelightOpen((v) => !v)}
                  >
                    <span className="accordion-head-left">
                      <span>局部補光（人物／主體）</span>
                      {adjustments.relightEnabled && (
                        <i className="accordion-dot" aria-label="已啟用" />
                      )}
                    </span>
                    <span className={`accordion-chevron ${relightOpen ? 'open' : ''}`} aria-hidden="true">
                      ▾
                    </span>
                  </button>
                  {relightOpen && (
                    <div className="accordion-body">
                      <div className="toggle-row">
                        <div className="toggle-row-info">
                          <strong>開啟局部補光</strong>
                          <span>可直接在畫布拖曳光圈中心至人物或主體</span>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={adjustments.relightEnabled}
                          className={`switch-btn ${adjustments.relightEnabled ? 'on' : ''}`}
                          onClick={() =>
                            updateActivePhoto((p) => ({
                              ...p,
                              adjustments: {
                                ...p.adjustments,
                                relightEnabled: !p.adjustments.relightEnabled,
                              },
                            }))
                          }
                        />
                      </div>

                      {!adjustments.relightEnabled && (
                        <p className="relight-off-note">局部補光未啟用，下方數值目前不會套用到照片。</p>
                      )}
                      <div className="relight-actions-row">
                        <button
                          type="button"
                          className={`transform-btn ${showRelightGuide ? 'active' : ''}`}
                          disabled={!adjustments.relightEnabled}
                          onClick={() => setShowRelightGuide((v) => !v)}
                          title="顯示或隱藏畫布上的光圈輔助線"
                        >
                          {showRelightGuide ? '◎ 隱藏輔助線' : '◎ 顯示輔助線'}
                        </button>
                        <button
                          type="button"
                          className="transform-btn"
                          disabled={
                            !adjustments.relightEnabled ||
                            (Math.abs(adjustments.relightX - 0.5) < 0.005 &&
                              Math.abs(adjustments.relightY - 0.5) < 0.005)
                          }
                          onClick={() =>
                            updateActivePhoto((p) => ({
                              ...p,
                              adjustments: { ...p.adjustments, relightX: 0.5, relightY: 0.5 },
                            }))
                          }
                          title="將局部補光中心重設回畫面正中央"
                        >
                          ⌖ 置中重設
                        </button>
                      </div>

                      <div className="relight-shape-row" role="group" aria-label="補光光圈形狀">
                        {RELIGHT_SHAPES.map((shape) => (
                          <button
                            key={shape.id}
                            type="button"
                            className={`aspect-btn ${adjustments.relightShape === shape.id ? 'active' : ''}`}
                            disabled={!adjustments.relightEnabled}
                            onClick={() =>
                              updateActivePhoto((p) => ({
                                ...p,
                                adjustments: { ...p.adjustments, relightShape: shape.id },
                              }))
                            }
                          >
                            {shape.label}
                          </button>
                        ))}
                      </div>

                      {RELIGHT_SLIDERS.map((s) => {
                        const val = adjustments[s.key];
                        return (
                          <SliderRow
                            key={s.key}
                            label={s.label}
                            value={val}
                            min={s.min}
                            max={s.max}
                            defaultVal={s.defaultVal}
                            disabled={!adjustments.relightEnabled}
                            onChange={(v) => handleSliderChange(s.key, v)}
                          />
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Collapsible: Details (Clarity & Sharpen) */}
                <div className="accordion-card">
                  <button
                    type="button"
                    className="accordion-head"
                    aria-expanded={detailOpen}
                    onClick={() => setDetailOpen((v) => !v)}
                  >
                    <span className="accordion-head-left">
                      <span>細節銳化</span>
                      {(adjustments.clarity !== 0 || adjustments.sharpen > 0) && (
                        <i className="accordion-dot" aria-label="已調整" />
                      )}
                    </span>
                    <span className={`accordion-chevron ${detailOpen ? 'open' : ''}`} aria-hidden="true">
                      ▾
                    </span>
                  </button>
                  {detailOpen && (
                    <div className="accordion-body">
                      {DETAIL_SLIDERS.map((s) => {
                        const val = adjustments[s.key];
                        return (
                          <SliderRow
                            key={s.key}
                            label={s.label}
                            value={val}
                            min={s.min}
                            max={s.max}
                            defaultVal={s.defaultVal}
                            onChange={(v) => handleSliderChange(s.key, v)}
                          />
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Collapsible: 4-Band Selective HSL */}
                <div className="accordion-card">
                  <button
                    type="button"
                    className="accordion-head"
                    aria-expanded={hslOpen}
                    onClick={() => setHslOpen((v) => !v)}
                  >
                    <span className="accordion-head-left">
                      <span>分色微調 HSL</span>
                      {HSL_BANDS.some(
                        (b) => adjustments[b.hueKey] !== 0 || adjustments[b.satKey] !== 0,
                      ) && <i className="accordion-dot" aria-label="已調整" />}
                    </span>
                    <span className={`accordion-chevron ${hslOpen ? 'open' : ''}`} aria-hidden="true">
                      ▾
                    </span>
                  </button>
                  {hslOpen && (
                    <div className="accordion-body">
                      {HSL_BANDS.map((band) => {
                        const hueVal = adjustments[band.hueKey];
                        const satVal = adjustments[band.satKey];
                        return (
                          <div key={band.id} className="hsl-band">
                            <div className="hsl-band-title">
                              <span className="hsl-swatch" style={{ background: band.color }} aria-hidden="true" />
                              <span>{band.label}</span>
                            </div>
                            <SliderRow
                              label="色相 Hue"
                              value={hueVal}
                              min={-100}
                              max={100}
                              defaultVal={0}
                              onChange={(v) => handleSliderChange(band.hueKey, v)}
                            />
                            <SliderRow
                              label="飽和度 Sat"
                              value={satVal}
                              min={-100}
                              max={100}
                              defaultVal={0}
                              onChange={(v) => handleSliderChange(band.satKey, v)}
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <p className="slider-tip">
                  點數字可直接輸入數值 · 方向鍵 ±1，Shift+方向鍵 ±10 · 雙擊拉桿名稱恢復此濾鏡預設。HSL／曝光／對比等色調會烘焙進
                  .cube；顆粒、光暈、暗角與美顏不會。
                </p>
              </>
            )}

            {inspectorTab === 'crop' && (
              <>
                <p className="section-desc">
                  非破壞性<strong>裁切、水平拉直與翻轉</strong>：每張照片獨立記憶構圖，水平旋轉自動縮放無黑邊，切回其他分頁立即套用。
                </p>

                {activePhoto && (
                  <div className="crop-meta-pill">
                    <span>裁切輸出尺寸</span>
                    <strong>
                      {(() => {
                        const dims = getCroppedDimensions(activePhoto.width, activePhoto.height, activeCrop);
                        return `${dims.width} × ${dims.height} px`;
                      })()}
                    </strong>
                  </div>
                )}

                <div className="control-block">
                  <span className="control-label">裁切比例</span>
                  <div className="aspect-grid">
                    {ASPECT_PRESETS.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        className={`aspect-btn ${activeCrop.aspectId === a.id ? 'active' : ''}`}
                        onClick={() => handleSelectAspect(a.id)}
                        disabled={!activePhoto}
                      >
                        {a.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="transform-btn"
                    style={{ width: '100%', marginTop: 8 }}
                    onClick={handleSwapAspect}
                    disabled={!activePhoto}
                    title="互換裁切框的長寬比例（例如 4:5 ↔ 5:4、3:2 ↔ 2:3）"
                  >
                    ⇄ 橫直互換
                  </button>
                </div>

                <div className="control-block">
                  <SliderRow
                    label="水平拉直 Straighten"
                    value={activeCrop.straighten}
                    min={-45}
                    max={45}
                    step={0.1}
                    defaultVal={0}
                    disabled={!activePhoto}
                    onChange={(v) => handleStraightenChange(v)}
                    onRangePointerDown={() => setStraightening(true)}
                    onRangePointerUp={() => setStraightening(false)}
                  />
                </div>

                <div className="control-block">
                  <span className="control-label">旋轉與翻轉</span>
                  <div className="transform-grid">
                    <button
                      type="button"
                      className="transform-btn"
                      onClick={() => handleRotate90(-90)}
                      disabled={!activePhoto}
                    >
                      ↺ 左轉 90°
                    </button>
                    <button
                      type="button"
                      className="transform-btn"
                      onClick={() => handleRotate90(90)}
                      disabled={!activePhoto}
                    >
                      ↻ 右轉 90°
                    </button>
                    <button
                      type="button"
                      className={`transform-btn ${activeCrop.flipH ? 'active' : ''}`}
                      onClick={() => handleFlip('h')}
                      disabled={!activePhoto}
                    >
                      ⇆ 水平翻轉
                    </button>
                    <button
                      type="button"
                      className={`transform-btn ${activeCrop.flipV ? 'active' : ''}`}
                      onClick={() => handleFlip('v')}
                      disabled={!activePhoto}
                    >
                      ⇅ 垂直翻轉
                    </button>
                  </div>
                </div>

                <div className="export-actions">
                  {isBatchMode && (
                    <button
                      type="button"
                      className="btn-secondary btn-full"
                      onClick={handleApplyAspectToAll}
                      disabled={!activePhoto}
                    >
                      將目前比例套用到全部照片（{photos.length} 張）
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-secondary btn-full"
                    onClick={handleResetCrop}
                    disabled={!activePhoto || isCropDefault(activeCrop)}
                  >
                    ↺ 重設構圖
                  </button>
                </div>
              </>
            )}

            {inspectorTab === 'beauty' && (
              isActiveVideo ? (
                <div className="beauty-notice-box">
                  <strong>✨ 人像美顏僅支援靜態照片</strong>
                  <p>
                    為確保影片 30fps 即時預覽與手機端流暢效能，AI 人像美顏（瘦臉／大眼／磨皮）僅支援靜態照片；你仍可自由套用所有 3D LUT、光影、HSL、局部補光、銀鹽顆粒、紅光暈／黑柔、漏光、裁切、相框與浮水印。
                  </p>
                </div>
              ) : (
                <>
                  <div className="beauty-notice-box">
                    <strong>本機 AI 人像精修（100% 離線運算）</strong>
                    <p>
                      採用 468 特徵點精準保護眼鏡框、鼻翼、髮絲與下顎線，支援高低頻保留肌理磨皮、自動去痘去斑、淡化法令紋／黑眼圈、牙齒美白與手動點消筆（照片 100% 本機處理，絕不上傳）。
                    </p>
                    {faceStatus === 'idle' && (
                      <button
                        type="button"
                        className="btn-primary btn-full"
                        disabled={!activePhoto}
                        onClick={handleEnableFaceDetect}
                      >
                        ✦ 啟用本機 AI 人臉偵測（468 點精準修圖）
                      </button>
                    )}
                    {faceStatus === 'loading' && (
                      <div className="beauty-status-pill loading">⏳ 正在下載並初始化本機 AI 模型（約 4MB）…</div>
                    )}
                    {faceStatus === 'detected' && (
                      <div className="beauty-status-pill ok">✓ 已偵測到人臉（468 特徵點精準對齊）</div>
                    )}
                    {faceStatus === 'no-face' && (
                      <div className="beauty-status-pill warn">
                        未偵測到正面人臉，五官微調暫不套用（去痘、磨皮、美白與手動點消筆仍可使用）
                      </div>
                    )}
                    {faceStatus === 'error' && (
                      <button type="button" className="btn-secondary btn-full" onClick={handleEnableFaceDetect}>
                        載入失敗，點擊重試
                      </button>
                    )}
                  </div>

                  {/* One-Tap Beauty Presets */}
                  <div className="beauty-section-block">
                    <div className="beauty-section-head">
                      <span className="control-label">一鍵美顏預設 Beauty Presets</span>
                      <button
                        type="button"
                        className="beauty-mini-link"
                        disabled={!activePhoto}
                        onClick={() => {
                          updateActivePhoto((p) => ({
                            ...p,
                            adjustments: {
                              ...p.adjustments,
                              beautyBlemish: 0,
                              beautySmooth: 0,
                              beautyTexture: 65,
                              beautyWrinkle: 0,
                              beautyDarkCircle: 0,
                              beautyWhiten: 0,
                              beautyRosy: 0,
                              beautyTeeth: 0,
                              beautyLipTint: 0,
                              beautyBrightEyes: 0,
                              beautySlim: 0,
                              beautyEyes: 0,
                              beautyHealSpots: [],
                            },
                          }));
                          showToast('已重設全部美顏與手動點修');
                        }}
                      >
                        ↺ 歸零
                      </button>
                    </div>
                    <div className="beauty-preset-grid">
                      {BEAUTY_PRESETS.map((bp) => (
                        <button
                          key={bp.id}
                          type="button"
                          className="beauty-preset-btn"
                          title={bp.desc}
                          disabled={!activePhoto}
                          onClick={() => {
                            if (faceStatus === 'idle') handleEnableFaceDetect();
                            updateActivePhoto((p) => ({
                              ...p,
                              adjustments: {
                                ...p.adjustments,
                                ...bp.values,
                              },
                            }));
                            showToast(`已套用「${bp.label}」美顏預設`);
                          }}
                        >
                          <span className="beauty-preset-title">{bp.label}</span>
                          <span className="beauty-preset-sub">{bp.desc}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Interactive Canvas Manual Healing Brush */}
                  <div className="beauty-section-block">
                    <div className="beauty-section-head">
                      <span className="control-label">手動點消筆 Manual Heal Brush</span>
                      {(adjustments.beautyHealSpots?.length ?? 0) > 0 && (
                        <span className="beauty-count-badge">{adjustments.beautyHealSpots?.length} 筆</span>
                      )}
                    </div>
                    <div className="beauty-brush-row">
                      <button
                        type="button"
                        className={`aspect-btn ${beautyBrushMode === 'none' ? 'active' : ''}`}
                        onClick={() => setBeautyBrushMode('none')}
                      >
                        關閉
                      </button>
                      <button
                        type="button"
                        className={`aspect-btn ${beautyBrushMode === 'spot' ? 'active' : ''}`}
                        disabled={!activePhoto}
                        onClick={() => setBeautyBrushMode((m) => (m === 'spot' ? 'none' : 'spot'))}
                      >
                        ✦ 點消痘痘
                      </button>
                      <button
                        type="button"
                        className={`aspect-btn ${beautyBrushMode === 'wrinkle' ? 'active' : ''}`}
                        disabled={!activePhoto}
                        onClick={() => setBeautyBrushMode((m) => (m === 'wrinkle' ? 'none' : 'wrinkle'))}
                      >
                        〰 去紋筆
                      </button>
                    </div>
                    {beautyBrushMode !== 'none' && (
                      <div className="beauty-brush-panel">
                        <p className="beauty-brush-hint">
                          {beautyBrushMode === 'spot'
                            ? '直接在照片上點擊任何痘痘、斑點或雜點即可無痕消除（保留周圍真實肌理）'
                            : '在照片上沿著法令紋、眼下細紋或抬頭紋拖曳，即可自然淡化暗溝'}
                        </p>
                        <SliderRow
                          label="筆刷大小 Brush Size"
                          value={beautyBrushSize}
                          min={10}
                          max={48}
                          defaultVal={20}
                          onChange={(v) => setBeautyBrushSize(v)}
                        />
                        <div className="beauty-brush-actions">
                          <button
                            type="button"
                            className="btn-secondary"
                            disabled={(adjustments.beautyHealSpots?.length ?? 0) === 0}
                            onClick={() => {
                              updateActivePhoto((p) => ({
                                ...p,
                                adjustments: {
                                  ...p.adjustments,
                                  beautyHealSpots: (p.adjustments.beautyHealSpots ?? []).slice(0, -1),
                                },
                              }));
                            }}
                          >
                            ↶ 復原上一筆
                          </button>
                          <button
                            type="button"
                            className="btn-secondary"
                            disabled={(adjustments.beautyHealSpots?.length ?? 0) === 0}
                            onClick={() => {
                              updateActivePhoto((p) => ({
                                ...p,
                                adjustments: {
                                  ...p.adjustments,
                                  beautyHealSpots: [],
                                },
                              }));
                            }}
                          >
                            清除手動點修
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Categorized Pro Sliders */}
                  <div className="beauty-group-title">肌膚修瑕 Skin &amp; Blemish</div>
                  <div className="slider-group">
                    {BEAUTY_SKIN_SLIDERS.map((s) => {
                      const val = adjustments[s.key] ?? s.defaultVal;
                      return (
                        <SliderRow
                          key={s.key}
                          label={s.label}
                          value={val}
                          min={s.min}
                          max={s.max}
                          defaultVal={s.defaultVal}
                          disabled={!activePhoto}
                          onChange={(nextVal) => {
                            if (faceStatus === 'idle' && nextVal !== s.defaultVal) {
                              handleEnableFaceDetect();
                            }
                            handleSliderChange(s.key, nextVal);
                          }}
                        />
                      );
                    })}
                  </div>

                  <div className="beauty-group-title">膚色與氣色 Tone &amp; Glow</div>
                  <div className="slider-group">
                    {BEAUTY_TONE_SLIDERS.map((s) => {
                      const val = adjustments[s.key] ?? s.defaultVal;
                      return (
                        <SliderRow
                          key={s.key}
                          label={s.label}
                          value={val}
                          min={s.min}
                          max={s.max}
                          defaultVal={s.defaultVal}
                          disabled={!activePhoto}
                          onChange={(nextVal) => {
                            if (faceStatus === 'idle' && nextVal > 0) {
                              handleEnableFaceDetect();
                            }
                            handleSliderChange(s.key, nextVal);
                          }}
                        />
                      );
                    })}
                  </div>

                  <div className="beauty-group-title">五官與微笑精修 Face &amp; Smile</div>
                  {!gpuActive && (
                    <div className="beauty-status-pill warn">WebGL 不可用，瘦臉／大眼／亮眼已停用（去痘、磨皮、美白、牙齒美白仍可用）</div>
                  )}
                  <div className="slider-group">
                    {BEAUTY_FACE_SLIDERS.map((s) => {
                      const val = adjustments[s.key] ?? s.defaultVal;
                      const needsGpu =
                        s.key === 'beautySlim' ||
                        s.key === 'beautyEyes' ||
                        s.key === 'beautyBrightEyes' ||
                        s.key === 'hdEnhance';
                      return (
                        <SliderRow
                          key={s.key}
                          label={s.label}
                          value={val}
                          min={s.min}
                          max={s.max}
                          defaultVal={s.defaultVal}
                          disabled={!activePhoto || (needsGpu && !gpuActive)}
                          onChange={(nextVal) => {
                            if (faceStatus === 'idle' && nextVal > 0 && s.key !== 'hdEnhance') {
                              handleEnableFaceDetect();
                            }
                            handleSliderChange(s.key, nextVal);
                          }}
                        />
                      );
                    })}
                  </div>
                </>
              )
            )}

            {inspectorTab === 'film' && (
              <>
                <p className="section-desc">
                  模擬真實底片的<strong>銀鹽顆粒</strong>、<strong>底片紅光暈 / 黑柔濾鏡</strong>與鏡頭邊角暗角，全由 WebGL GPU 即時運算。
                </p>
                <div className="slider-group">
                  {FILM_SLIDERS.map((s) => {
                    const val = adjustments[s.key] ?? s.defaultVal;
                    const resetVal = getSliderResetValue(s.key, selectedPreset, s.defaultVal);
                    return (
                      <Fragment key={s.key}>
                        {s.key === 'halation' && (
                          <div className="halation-mode-block">
                            <span className="control-label">光暈模式 Glow Mode</span>
                            <div className="aspect-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
                              <button
                                type="button"
                                className={`aspect-btn ${(adjustments.halationMode ?? 'halation') === 'halation' ? 'active' : ''}`}
                                onClick={() =>
                                  updateActivePhoto((p) => ({
                                    ...p,
                                    adjustments: {
                                      ...p.adjustments,
                                      halationMode: 'halation',
                                      halation: p.adjustments.halation === 0 ? 35 : p.adjustments.halation,
                                    },
                                  }))
                                }
                              >
                                底片紅光暈 Halation
                              </button>
                              <button
                                type="button"
                                className={`aspect-btn ${adjustments.halationMode === 'promist' ? 'active' : ''}`}
                                onClick={() =>
                                  updateActivePhoto((p) => ({
                                    ...p,
                                    adjustments: {
                                      ...p.adjustments,
                                      halationMode: 'promist',
                                      halation: p.adjustments.halation === 0 ? 35 : p.adjustments.halation,
                                    },
                                  }))
                                }
                              >
                                黑柔濾鏡 Pro-Mist
                              </button>
                            </div>
                          </div>
                        )}
                        <SliderRow
                          label={
                            s.key === 'halation'
                              ? adjustments.halationMode === 'promist'
                                ? '黑柔強度 Pro-Mist'
                                : '紅光暈強度 Halation'
                              : s.label
                          }
                          value={val}
                          min={s.min}
                          max={s.max}
                          defaultVal={resetVal}
                          onChange={(v) => handleSliderChange(s.key, v)}
                        />
                        {s.key === 'halation' && (
                          <SliderRow
                            label="擴散半徑 Radius"
                            value={adjustments.halationRadius ?? 50}
                            min={20}
                            max={100}
                            defaultVal={50}
                            onChange={(v) => handleSliderChange('halationRadius', v)}
                          />
                        )}
                      </Fragment>
                    );
                  })}
                </div>

                <div className="leak-section">
                  <span className="control-label">底片漏光 Light Leaks</span>
                  <div className="leak-grid">
                    {LIGHT_LEAK_STYLES.map((style) => (
                      <button
                        key={style.id}
                        type="button"
                        className={`leak-card ${adjustments.lightLeakStyle === style.id ? 'active' : ''}`}
                        onClick={() => handleSelectLightLeak(style.id)}
                      >
                        <span
                          className="leak-swatch"
                          style={{ background: style.previewGradient }}
                          aria-hidden="true"
                        />
                        <span>{style.label}</span>
                      </button>
                    ))}
                  </div>

                  <SliderRow
                    label="漏光強度 Intensity"
                    value={adjustments.lightLeakIntensity}
                    min={0}
                    max={100}
                    defaultVal={0}
                    disabled={adjustments.lightLeakStyle === 'none'}
                    onChange={(v) => handleSliderChange('lightLeakIntensity', v)}
                  />

                  <div className="leak-actions-row">
                    <button
                      type="button"
                      className={`transform-btn ${adjustments.lightLeakFlipH ? 'active' : ''}`}
                      disabled={adjustments.lightLeakStyle === 'none'}
                      onClick={() =>
                        updateActivePhoto((p) => ({
                          ...p,
                          adjustments: { ...p.adjustments, lightLeakFlipH: !p.adjustments.lightLeakFlipH },
                        }))
                      }
                      title="水平翻轉漏光位置以避開人物臉部"
                    >
                      ⇆ 左右翻轉
                    </button>
                    <button
                      type="button"
                      className={`transform-btn ${adjustments.lightLeakFlipV ? 'active' : ''}`}
                      disabled={adjustments.lightLeakStyle === 'none'}
                      onClick={() =>
                        updateActivePhoto((p) => ({
                          ...p,
                          adjustments: { ...p.adjustments, lightLeakFlipV: !p.adjustments.lightLeakFlipV },
                        }))
                      }
                      title="垂直翻轉漏光位置"
                    >
                      ⇅ 上下翻轉
                    </button>
                  </div>

                  <button
                    type="button"
                    className="btn-secondary btn-full"
                    onClick={handleRandomLightLeak}
                  >
                    🎲 隨機漏光
                  </button>
                </div>
              </>
            )}

            {inspectorTab === 'export' && (
              <>
                <div className="control-block">
                  <span className="control-label">底片相框樣式（單張獨立記憶）</span>
                  <div className="frame-grid">
                    {FRAME_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`frame-option ${frameStyle === opt.id ? 'active' : ''}`}
                        onClick={() => updateActiveFrame({ frameStyle: opt.id })}
                      >
                        <strong>{opt.title}</strong>
                        <span>{opt.sub}</span>
                      </button>
                    ))}
                  </div>
                  {frameStyle !== 'none' && (
                    <input
                      type="text"
                      className="text-field"
                      placeholder={`相框標題（預設：${selectedPreset.nameEn}）`}
                      value={captionText}
                      onChange={(e) => updateActiveFrame({ captionText: e.target.value })}
                    />
                  )}
                  {(frameStyle === 'gallery' || frameStyle === 'polaroid') && (
                    <>
                      <div className="toggle-row" style={{ marginTop: 6 }}>
                        <div className="toggle-row-info">
                          <strong>顯示 EXIF 拍攝資訊</strong>
                          <span>支援 JPEG EXIF 與 PNG eXIf（WebP／HEIC 無相機資訊）</span>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={showExif}
                          className={`switch-btn ${showExif ? 'on' : ''}`}
                          onClick={() => updateActiveFrame({ showExif: !showExif })}
                        />
                      </div>
                      {showExif && (
                        <div className="exif-preview-chip">
                          {formatExifSummary(activePhoto?.exif) ||
                            '目前照片無 EXIF 資訊（相機 JPEG 或含 eXIf 的 PNG 會自動讀取）'}
                        </div>
                      )}
                    </>
                  )}
                </div>

                <div className="control-block">
                  <div className="toggle-row">
                    <div className="toggle-row-info">
                      <strong>底片機日期印記</strong>
                      <span>
                        {!dateText.trim() && formatExifQuartzDate(activePhoto?.exif)
                          ? '已自動套用照片 EXIF 真實拍攝日期'
                          : '經典橘紅石英發光日期'}
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={dateStamp}
                      className={`switch-btn ${dateStamp ? 'on' : ''}`}
                      onClick={() => updateActiveFrame({ dateStamp: !dateStamp })}
                    />
                  </div>
                  {(dateStamp || frameStyle === 'polaroid') && (
                    <input
                      type="text"
                      className="text-field"
                      value={dateText || (activePhoto ? getEffectiveDateText(activePhoto) : '')}
                      onChange={(e) => updateActiveFrame({ dateText: e.target.value })}
                      placeholder="'26 11 29"
                    />
                  )}
                </div>

                {/* Custom Watermark (Text or Transparent PNG/WebP Logo, Corner or -30° Tiled) */}
                <div className="control-block">
                  <div className="toggle-row">
                    <div className="toggle-row-info">
                      <strong>自訂浮水印 Watermark</strong>
                      <span>支援文字簽名或透明 PNG Logo（角落／滿版斜紋）</span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={activeWatermark.enabled}
                      className={`switch-btn ${activeWatermark.enabled ? 'on' : ''}`}
                      onClick={() => updateActiveWatermark({ enabled: !activeWatermark.enabled })}
                    />
                  </div>

                  {activeWatermark.enabled && (
                    <div className="watermark-panel">
                      <div className="aspect-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
                        <button
                          type="button"
                          className={`aspect-btn ${activeWatermark.type === 'text' ? 'active' : ''}`}
                          onClick={() => updateActiveWatermark({ type: 'text' })}
                        >
                          文字浮水印
                        </button>
                        <button
                          type="button"
                          className={`aspect-btn ${activeWatermark.type === 'image' ? 'active' : ''}`}
                          onClick={() => {
                            if (!activeWatermark.imageCanvas) {
                              watermarkInputRef.current?.click();
                            } else {
                              updateActiveWatermark({ type: 'image' });
                            }
                          }}
                        >
                          圖片 Logo
                        </button>
                      </div>

                      {activeWatermark.type === 'text' ? (
                        <>
                          <input
                            type="text"
                            className="text-field"
                            value={activeWatermark.text}
                            onChange={(e) => updateActiveWatermark({ text: e.target.value })}
                            placeholder="@yourname"
                          />
                          <div className="aspect-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                            {(
                              [
                                ['sans', '無襯線'],
                                ['serif', '攝影襯線'],
                                ['mono', '等寬'],
                              ] as [WatermarkFont, string][]
                            ).map(([id, label]) => (
                              <button
                                key={id}
                                type="button"
                                className={`aspect-btn ${activeWatermark.font === id ? 'active' : ''}`}
                                onClick={() => updateActiveWatermark({ font: id })}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                          <div className="aspect-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                            {(
                              [
                                ['white', '純白'],
                                ['black', '霧黑'],
                                ['gold', '暖金'],
                              ] as [WatermarkColor, string][]
                            ).map(([id, label]) => (
                              <button
                                key={id}
                                type="button"
                                className={`aspect-btn ${activeWatermark.color === id ? 'active' : ''}`}
                                onClick={() => updateActiveWatermark({ color: id })}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </>
                      ) : (
                        <div className="leak-actions-row">
                          <button
                            type="button"
                            className="transform-btn active"
                            onClick={() => watermarkInputRef.current?.click()}
                          >
                            ↑ {activeWatermark.imageName ? `更換：${activeWatermark.imageName}` : '上傳透明 PNG / WebP'}
                          </button>
                          {activeWatermark.imageCanvas && (
                            <button
                              type="button"
                              className="transform-btn"
                              onClick={() => updateActiveWatermark({ imageCanvas: null, imageName: '', type: 'text' })}
                            >
                              清除
                            </button>
                          )}
                        </div>
                      )}

                      <div className="aspect-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
                        <button
                          type="button"
                          className={`aspect-btn ${activeWatermark.layout === 'corner' ? 'active' : ''}`}
                          onClick={() => updateActiveWatermark({ layout: 'corner' })}
                        >
                          角落定位
                        </button>
                        <button
                          type="button"
                          className={`aspect-btn ${activeWatermark.layout === 'tiled' ? 'active' : ''}`}
                          onClick={() => updateActiveWatermark({ layout: 'tiled' })}
                        >
                          滿版斜紋（-30°）
                        </button>
                      </div>

                      {activeWatermark.layout === 'corner' && (
                        <div className="aspect-grid" style={{ gridTemplateColumns: 'repeat(5, 1fr)' }}>
                          {(
                            [
                              ['br', '右下'],
                              ['bl', '左下'],
                              ['tr', '右上'],
                              ['tl', '左上'],
                              ['center', '置中'],
                            ] as [WatermarkPosition, string][]
                          ).map(([pos, label]) => (
                            <button
                              key={pos}
                              type="button"
                              className={`aspect-btn ${activeWatermark.position === pos ? 'active' : ''}`}
                              onClick={() => updateActiveWatermark({ position: pos })}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="slider-group">
                        <SliderRow
                          label="透明度 Opacity"
                          value={activeWatermark.opacity}
                          min={10}
                          max={100}
                          defaultVal={65}
                          onChange={(v) => updateActiveWatermark({ opacity: v })}
                        />
                        <SliderRow
                          label="大小縮放 Scale"
                          value={activeWatermark.scale}
                          min={10}
                          max={100}
                          defaultVal={38}
                          onChange={(v) => updateActiveWatermark({ scale: v })}
                        />
                        {activeWatermark.layout === 'tiled' && (
                          <SliderRow
                            label="斜紋間距 Spacing"
                            value={activeWatermark.tileGap}
                            min={20}
                            max={100}
                            defaultVal={50}
                            onChange={(v) => updateActiveWatermark({ tileGap: v })}
                          />
                        )}
                      </div>
                    </div>
                  )}

                  {isBatchMode && selectedCount > 1 && (
                    <button
                      type="button"
                      className="btn-secondary btn-full"
                      style={{ marginTop: 8 }}
                      onClick={handleApplyFrameToSelected}
                      disabled={!activePhoto}
                    >
                      套用相框／浮水印到已勾選（{selectedCount} 張）
                    </button>
                  )}
                </div>

                <div className="control-block">
                  <span className="control-label">輸出格式</span>
                  <div className="format-pills">
                    {(
                      [
                        ['image/jpeg', 'JPG 95%'],
                        ['image/png', 'PNG 無損'],
                        ['image/webp', 'WebP'],
                      ] as const
                    ).map(([mime, label]) => (
                      <button
                        key={mime}
                        type="button"
                        className={`format-pill ${exportFormat === mime ? 'active' : ''}`}
                        onClick={() => setExportFormat(mime)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {activePhoto &&
                    Math.max(
                      getCroppedDimensions(activePhoto.width, activePhoto.height, activeCrop).width,
                      getCroppedDimensions(activePhoto.width, activePhoto.height, activeCrop).height,
                    ) < 1600 && (
                      <div className="toggle-row" style={{ marginTop: 8 }}>
                        <div className="toggle-row-info">
                          <strong>2× 高清放大匯出</strong>
                          <span>原圖長邊小於 1600px，匯出時以 2 倍解析度輸出</span>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={exportUpscale2x}
                          className={`switch-btn ${exportUpscale2x ? 'on' : ''}`}
                          onClick={() => setExportUpscale2x((v) => !v)}
                        />
                      </div>
                    )}
                </div>

                {/* Batch summary: previously "加入更多照片" only opened a
                    file picker with no list, count or format info, so new
                    users could not find the batch workflow at all. */}
                <div className="batch-summary-box">
                  <strong>
                    批次修圖：已加入 {photos.filter((p) => !p.isSample).length} 張自己的照片
                    {isBatchMode ? `（已勾選 ${selectedCount} 張）` : '（目前只有範例照片）'}
                  </strong>
                  <span>
                    支援 JPG / PNG / WebP / GIF / AVIF、短影片 MP4 / MOV / WebM，單張照片 ≤35MB；HEIC
                    請先轉檔。加入後可在下方膠捲列勾選，套用同一調色後逐張下載或打包 ZIP。
                  </span>
                </div>

                <div className="export-actions">
                  {isBatchMode && selectedCount > 1 ? (
                    <>
                      <div className="export-split-row">
                        <button
                          type="button"
                          className="btn-primary"
                          onClick={() => void handleExportBatchDirect()}
                          disabled={!activePhoto || !!busyText}
                          title="依序逐張下載原解析度照片（不須解壓縮）"
                        >
                          {busyText || `逐張下載（${selectedCount} 張）↓`}
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => void handleExportBatchZip()}
                          disabled={!activePhoto || !!busyText}
                          title="將已勾選照片打包成單一 ZIP 檔下載"
                        >
                          打包 ZIP（{selectedCount} 張）
                        </button>
                      </div>
                      {canPickDirectory && (
                        <button
                          type="button"
                          className="btn-secondary btn-full"
                          onClick={() => void handleExportToDirectory()}
                          disabled={!activePhoto || !!busyText}
                          title="直接將勾選照片寫入本機指定資料夾（免解壓縮）"
                        >
                          📁 存到資料夾（{selectedCount} 張）
                        </button>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn-primary btn-full"
                      onClick={() => (isBatchMode ? void handleExportBatchDirect() : void handleExportSingle())}
                      disabled={!activePhoto || !!busyText || (isBatchMode && selectedCount === 0)}
                    >
                      {busyText
                        ? busyText
                        : isBatchMode
                          ? selectedCount === 1
                            ? '下載已勾選成品（1 張）↓'
                            : '請先勾選要下載的照片'
                          : '下載高畫質成品 ↓'}
                    </button>
                  )}
                  {isBatchMode && (
                    <button
                      type="button"
                      className="btn-secondary btn-full"
                      onClick={() => void handleExportSingle()}
                      disabled={!activePhoto || !!busyText}
                    >
                      僅下載目前這張（{activePhoto?.name}）↓
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-secondary btn-full"
                    onClick={() => void handleExportCube()}
                  >
                    匯出色調 .cube（不含顆粒／光暈／美顏）
                  </button>
                  {activePhoto && (
                    <p className="export-filename-hint">
                      將下載：{getExportFilename(activePhoto, selectedPreset.id)}（{getExportFormatLabel()}）
                    </p>
                  )}
                  <button
                    type="button"
                    className="btn-secondary btn-full"
                    onClick={() => fileInputRef.current?.click()}
                    title="加入更多照片：JPG / PNG / WebP / GIF / AVIF、短影片 MP4 / MOV / WebM，單張 ≤35MB"
                  >
                    ＋ 加入更多照片（批次修圖）
                  </button>
                </div>
              </>
            )}
          </div>

          <div className="privacy-foot">
            <span>
              <i className="privacy-dot" />
              100% 本機處理，照片絕不上傳
            </span>
            <a
              href="https://github.com/YahiaAngelo/Film-Luts"
              target="_blank"
              rel="noreferrer"
              style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '2px' }}
              title="G'MIC / Pat David Film Emulation LUTs (MIT License)"
            >
              LUTs: Film-Luts (MIT)
            </a>
          </div>
        </aside>
      </div>
      )}

      {studioMode === 'darkroom' && (
        <MobileDialDock
          mobileTab={mobileTab}
          onSelectMobileTab={handleSelectMobileTab}
          category={category}
          onSelectCategory={setCategory}
          visiblePresets={visiblePresets}
          selectedPreset={selectedPreset}
          favoriteIds={favoriteIds}
          customPresetsCount={customPresets.length}
          onSelectPreset={handleSelectPreset}
          onToggleFavorite={toggleFavoritePreset}
          onOpenLutGrid={() => setLutGridOpen(true)}
          onOpenCubeImport={() => cubeInputRef.current?.click()}
          mobileThumbCanvasMapRef={mobileThumbCanvasMapRef}
          adjustments={adjustments}
          onSliderChange={handleSliderChange}
          onDialDragStart={handleDialDragStart}
          onDialCommit={handleDialCommit}
          onUpdateAdjustments={(updater) =>
            updateActivePhoto((p) => ({
              ...p,
              adjustments: updater(p.adjustments),
            }))
          }
          showRelightGuide={showRelightGuide}
          onToggleRelightGuide={() => setShowRelightGuide((v) => !v)}
          onSelectLightLeak={handleSelectLightLeak}
          onRandomLightLeak={handleRandomLightLeak}
          activeCrop={activeCrop}
          hasActivePhoto={!!activePhoto}
          onSelectAspect={handleSelectAspect}
          onSwapAspect={handleSwapAspect}
          onStraightenChange={handleStraightenChange}
          onStraightenStart={() => {
            setStraightening(true);
            handleDialDragStart();
          }}
          onStraightenEnd={() => {
            setStraightening(false);
            handleDialCommit();
          }}
          onRotate90={handleRotate90}
          onFlip={handleFlip}
          onResetCrop={handleResetCrop}
          frameStyle={frameStyle}
          onSelectFrameStyle={(style) => updateActiveFrame({ frameStyle: style })}
          showExif={showExif}
          onToggleShowExif={() => updateActiveFrame({ showExif: !showExif })}
          dateStamp={dateStamp}
          onToggleDateStamp={() => updateActiveFrame({ dateStamp: !dateStamp })}
          captionText={captionText}
          onChangeCaptionText={(val) => updateActiveFrame({ captionText: val })}
          effectiveDateText={dateText || (activePhoto ? getEffectiveDateText(activePhoto) : '')}
          onChangeDateText={(val) => updateActiveFrame({ dateText: val })}
          isBatchMode={isBatchMode}
          selectedCount={selectedCount}
          onApplyFrameToSelected={handleApplyFrameToSelected}
          watermark={activeWatermark}
          onUpdateWatermark={updateActiveWatermark}
          onUploadWatermarkImage={() => watermarkInputRef.current?.click()}
          faceStatus={faceStatus}
          onEnableFaceDetect={handleEnableFaceDetect}
          beautyBrushMode={beautyBrushMode}
          onChangeBeautyBrushMode={setBeautyBrushMode}
          beautyBrushSize={beautyBrushSize}
          onChangeBeautyBrushSize={setBeautyBrushSize}
          isActiveVideo={isActiveVideo}
          videoControlsBar={
            isActiveVideo && activePhoto ? (() => {
              const totalDur = Math.max(0.2, activePhoto.duration ?? 5);
              const tStart = activePhoto.trimStart ?? 0;
              const tEnd = activePhoto.trimEnd ?? Math.min(totalDur, MAX_VIDEO_TRIM_SEC);
              const clipDur = Math.max(0.1, tEnd - tStart);
              return (
                <div
                  className="darkroom-video-bar"
                  role="region"
                  aria-label="影片播放與秒數裁剪控制列"
                >
                  <div className="darkroom-video-bar-actions">
                    <button
                      type="button"
                      className="darkroom-video-btn"
                      onClick={() => setDarkroomVideoPlaying((v) => !v)}
                      aria-label={darkroomVideoPlaying ? '暫停影片' : '播放影片'}
                    >
                      {darkroomVideoPlaying ? '⏸' : '▶'}
                    </button>
                    <button
                      type="button"
                      className={`darkroom-video-btn ${!activePhoto.muted ? 'active' : ''}`}
                      onClick={toggleActiveVideoMute}
                      aria-label={activePhoto.muted ? '開啟影片原聲' : '靜音'}
                    >
                      {activePhoto.muted ? '🔇' : '🔊'}
                    </button>
                    <span className="darkroom-video-dur-pill">{clipDur.toFixed(1)}s</span>
                  </div>
                  <div className="darkroom-video-trim-group">
                    <label className="darkroom-video-trim-item">
                      <span>起 {tStart.toFixed(1)}s</span>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(0, totalDur - 0.1)}
                        step={0.1}
                        value={tStart}
                        onChange={(e) => updateActiveVideoTrim(Number(e.target.value), tEnd)}
                      />
                    </label>
                    <label className="darkroom-video-trim-item">
                      <span>終 {tEnd.toFixed(1)}s</span>
                      <input
                        type="range"
                        min={0.1}
                        max={totalDur}
                        step={0.1}
                        value={tEnd}
                        onChange={(e) => updateActiveVideoTrim(tStart, Number(e.target.value))}
                      />
                    </label>
                  </div>
                </div>
              );
            })() : null
          }
          miniBatchBar={
            isBatchMode ? (
              <div className="mobile-mini-batch-bar" aria-label="手機迷你批次縮圖列">
                <div className="mobile-mini-batch-strip">
                  {(() => {
                    const stripPhotos = filterSelectedOnly
                      ? photos.filter((p) => p.selected !== false)
                      : photos;
                    if (stripPhotos.length === 0) {
                      return (
                        <button
                          type="button"
                          className="mobile-mini-empty-btn"
                          onClick={() => setFilterSelectedOnly(false)}
                        >
                          顯示全部（{photos.length}）
                        </button>
                      );
                    }
                    return stripPhotos.map((photo) => {
                      const isChecked = photo.selected !== false;
                      const isCurrent = photo.id === activePhoto?.id;
                      return (
                        <div key={photo.id} className="mobile-mini-thumb-wrap">
                          <button
                            type="button"
                            className={`mobile-mini-check ${isChecked ? 'checked' : ''}`}
                            role="checkbox"
                            aria-checked={isChecked}
                            aria-label={`${isChecked ? '取消勾選' : '勾選'} ${photo.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleTogglePhotoSelect(photo.id);
                            }}
                          >
                            ✓
                          </button>
                          <button
                            type="button"
                            className={`mobile-mini-thumb ${isCurrent ? 'active' : ''} ${isChecked ? '' : 'unselected'}`}
                            onClick={() => setActivePhotoId(photo.id)}
                            title={photo.name}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={photo.thumbUrl} alt={photo.name} draggable={false} />
                            {photo.mediaType === 'video' && (
                              <span className="batch-video-badge">
                                ▶ {formatDuration(photo.duration ?? 0)}
                              </span>
                            )}
                          </button>
                          {isCurrent && (
                            <button
                              type="button"
                              className="mobile-mini-remove"
                              aria-label={`移除 ${photo.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemovePhoto(photo.id);
                              }}
                            >
                              ×
                            </button>
                          )}
                        </div>
                      );
                    });
                  })()}
                  <button
                    type="button"
                    className="mobile-mini-add-btn"
                    title="加入更多照片"
                    aria-label="加入更多照片"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    ＋
                  </button>
                </div>

                <div className="mobile-mini-batch-menu-wrap">
                  <button
                    type="button"
                    className={`mobile-mini-batch-btn ${mobileBatchOpen ? 'open' : ''}`}
                    aria-expanded={mobileBatchOpen}
                    aria-haspopup="menu"
                    onClick={() => setMobileBatchOpen((v) => !v)}
                  >
                    <span>批次</span>
                    <span className="mobile-mini-batch-count">
                      {selectedCount}/{photos.length}
                    </span>
                    <span className="mobile-mini-batch-caret">▾</span>
                  </button>

                  {mobileBatchOpen && (
                    <>
                      <div
                        className="mobile-mini-batch-menu-backdrop"
                        aria-hidden="true"
                        onClick={() => setMobileBatchOpen(false)}
                      />
                      <div className="mobile-mini-batch-popover" role="menu" aria-label="批次操作選單">
                        <button
                          type="button"
                          role="menuitem"
                          className="mobile-popover-item"
                          disabled={allSelected}
                          onClick={() => {
                            handleSelectAllPhotos();
                            setMobileBatchOpen(false);
                          }}
                        >
                          <span>全選</span>
                          <small>{photos.length} 張</small>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="mobile-popover-item"
                          disabled={selectedCount === 0}
                          onClick={() => {
                            handleDeselectAllPhotos();
                            setMobileBatchOpen(false);
                          }}
                        >
                          <span>全不選</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="mobile-popover-item"
                          disabled={!activePhoto}
                          onClick={() => {
                            handleSelectOnlyActive();
                            setMobileBatchOpen(false);
                          }}
                        >
                          <span>只選此張</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className={`mobile-popover-item ${filterSelectedOnly ? 'accent' : ''}`}
                          onClick={() => {
                            const next = !filterSelectedOnly;
                            setFilterSelectedOnly(next);
                            if (next && activePhoto && activePhoto.selected === false) {
                              const firstChecked = photos.find((p) => p.selected !== false);
                              if (firstChecked) setActivePhotoId(firstChecked.id);
                            }
                            setMobileBatchOpen(false);
                          }}
                        >
                          <span>{filterSelectedOnly ? '✓ 只顯示已勾選' : '只顯示已勾選'}</span>
                          <small>{selectedCount} 張</small>
                        </button>
                        <div className="mobile-popover-divider" />
                        <button
                          type="button"
                          role="menuitem"
                          className="mobile-popover-item accent"
                          disabled={!activePhoto || selectedCount === 0}
                          onClick={() => {
                            handleSyncAdjustmentsToSelected();
                            setMobileBatchOpen(false);
                          }}
                        >
                          <span>套用調色到已勾選</span>
                          <small>{selectedCount} 張</small>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="mobile-popover-item danger"
                          disabled={!activePhoto}
                          onClick={() => {
                            if (activePhoto) handleRemovePhoto(activePhoto.id);
                            setMobileBatchOpen(false);
                          }}
                        >
                          <span>刪除目前照片</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="mobile-popover-item danger"
                          disabled={!hasUserPhotos || !!busyText}
                          onClick={() => {
                            handleClearAllPhotos();
                            setMobileBatchOpen(false);
                          }}
                        >
                          <span>刪除全部照片</span>
                          <small>{photos.length} 張</small>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            ) : null
          }
        />
      )}

      {/* LUT Grid Overview Modal */}
      {lutGridOpen && (
        <div
          className="studio-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="濾鏡網格總覽"
          onClick={() => setLutGridOpen(false)}
        >
          <div className="studio-modal" onClick={(e) => e.stopPropagation()}>
            <div className="studio-modal-head">
              <h2>
                {CATEGORY_LIST.find((c) => c.id === category)?.label ?? '濾鏡'} 總覽（{visiblePresets.length} 款）
              </h2>
              <button
                type="button"
                className="studio-modal-close"
                aria-label="關閉總覽"
                onClick={() => setLutGridOpen(false)}
              >
                ×
              </button>
            </div>
            <div className="lut-grid-body">
              {visiblePresets.map((preset) => {
                const isFav = favoriteIds.includes(preset.id);
                return (
                  <div key={preset.id} className="lut-card-wrap">
                    <button
                      type="button"
                      className={`lut-fav-btn ${isFav ? 'favorited' : ''}`}
                      aria-label={isFav ? `取消收藏 ${preset.name}` : `收藏 ${preset.name}`}
                      title={isFav ? '取消收藏' : '加入常用收藏'}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFavoritePreset(preset.id);
                      }}
                    >
                      {isFav ? '★' : '☆'}
                    </button>
                    <button
                      type="button"
                      className={`lut-card ${selectedPreset.id === preset.id ? 'active' : ''}`}
                      onClick={() => {
                        handleSelectPreset(preset);
                        setLutGridOpen(false);
                      }}
                    >
                      <div className="lut-thumb-box">
                        <canvas
                          ref={(el) => {
                            if (el) gridThumbCanvasMapRef.current.set(preset.id, el);
                            else gridThumbCanvasMapRef.current.delete(preset.id);
                          }}
                        />
                        <span className="lut-tag">{preset.tag}</span>
                      </div>
                      <span className="lut-card-title">{preset.name}</span>
                      <span className="lut-card-sub">{preset.nameEn}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Keyboard Shortcuts Help Modal */}
      {shortcutsOpen && (
        <div
          className="studio-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="鍵盤快捷鍵說明"
          onClick={() => setShortcutsOpen(false)}
        >
          <div className="studio-modal compact" onClick={(e) => e.stopPropagation()}>
            <div className="studio-modal-head">
              <h2>鍵盤快捷鍵與操作提示</h2>
              <button
                type="button"
                className="studio-modal-close"
                aria-label="關閉快捷鍵說明"
                onClick={() => setShortcutsOpen(false)}
              >
                ×
              </button>
            </div>
            <div className="shortcut-body">
              {SHORTCUT_ITEMS.map((item) => (
                <div key={item.desc} className="shortcut-row">
                  <span>{item.desc}</span>
                  <div className="shortcut-keys">
                    {item.keys.map((k) => (
                      <kbd key={k} className="shortcut-kbd">
                        {k}
                      </kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Import progress pill: visible in every mode (darkroom or collage)
          for the whole batch, so a slow phone never looks stuck. */}
      {importProgress && importProgress.total > 1 && (
        <div className="import-progress" role="status" aria-live="polite">
          <span className="import-progress-spinner" aria-hidden="true" />
          <span className="import-progress-text">
            {importProgress.committed === 0 ? '正在載入照片' : '其餘照片載入中，可以先開始修圖'}
            <b>
              {importProgress.done} / {importProgress.total}
            </b>
          </span>
          <span className="import-progress-bar" aria-hidden="true">
            <span style={{ transform: `scaleX(${importProgress.total > 0 ? importProgress.done / importProgress.total : 0})` }} />
          </span>
        </div>
      )}

      {/* Hidden File Inputs */}
      <input
        ref={fileInputRef}
        className="sr-only"
        type="file"
        accept={PHOTO_FILE_ACCEPT}
        multiple
        tabIndex={-1}
        aria-hidden="true"
        onChange={onPhotoInputChange}
      />
      <input
        ref={cubeInputRef}
        className="sr-only"
        type="file"
        accept=".cube"
        multiple
        tabIndex={-1}
        aria-hidden="true"
        onChange={onCubeInputChange}
      />
      <input
        ref={watermarkInputRef}
        type="file"
        accept={WATERMARK_FILE_ACCEPT}
        style={{ display: 'none' }}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => void handleWatermarkImageChange(e)}
      />
    </div>
  );
}
