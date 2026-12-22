'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import CameraDial from './CameraDial';
import { ASPECT_PRESETS, isCropDefault, type AspectPresetId, type CropState } from './crop-utils';
import { LIGHT_LEAK_STYLES, type LightLeakStyle, type ShaderAdjustments } from './lut-engine';
import { BEAUTY_PRESETS } from './beauty-retouch';
import { CATEGORY_LIST, type LutPreset, type PresetCategory } from './lut-presets';
import { getSliderResetValue } from './slider-defaults';
import type {
  FrameStyle,
  WatermarkColor,
  WatermarkFont,
  WatermarkPosition,
  WatermarkSettings,
} from './webgl-renderer';

export function MobileHScroll({
  className,
  wrapClassName = '',
  role,
  ariaLabel,
  children,
}: {
  className: string;
  wrapClassName?: string;
  role?: string;
  ariaLabel?: string;
  children: React.ReactNode;
}) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const updateEdges = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setEdges((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const raf = window.requestAnimationFrame(updateEdges);
    const ro = new ResizeObserver(updateEdges);
    ro.observe(el);
    return () => {
      window.cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [updateEdges, children]);

  const scrollStep = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    const delta = Math.max(110, Math.round(el.clientWidth * 0.65));
    el.scrollBy({ left: dir * delta, behavior: 'smooth' });
  };

  return (
    <div className={`mobile-hscroll-wrap ${wrapClassName}`}>
      <div
        ref={scrollerRef}
        className={className}
        role={role}
        aria-label={ariaLabel}
        onScroll={updateEdges}
      >
        {children}
      </div>
      {edges.left && (
        <button
          type="button"
          className="mobile-hscroll-hint left"
          onClick={() => scrollStep(-1)}
          aria-label="向左捲動查看更多"
        >
          ‹
        </button>
      )}
      {edges.right && (
        <button
          type="button"
          className="mobile-hscroll-hint right"
          onClick={() => scrollStep(1)}
          aria-label="向右捲動查看更多"
        >
          ›
        </button>
      )}
    </div>
  );
}

export type MobileTabId = 'lut' | 'light' | 'beauty' | 'film' | 'crop' | 'frame';

type NumericAdjustmentKey = {
  [K in keyof ShaderAdjustments]: ShaderAdjustments[K] extends number ? K : never;
}[keyof ShaderAdjustments];

type LightToolId =
  | 'brightness'
  | 'exposure'
  | 'contrast'
  | 'highlights'
  | 'shadows'
  | 'temperature'
  | 'tint'
  | 'saturation'
  | 'fade'
  | 'skinProtect'
  | 'clarity'
  | 'sharpen'
  | 'relight'
  | 'hsl';

type RelightSubKey =
  | 'relightSubject'
  | 'relightBg'
  | 'relightDepth'
  | 'relightWarmth'
  | 'relightSize'
  | 'relightFeather';
type HslBandId = 'blue' | 'green' | 'orange' | 'red';
type FilmToolId = 'grain' | 'grainSize' | 'halation' | 'vignette' | 'lightLeak';
type BeautyToolId =
  | 'beautyBlemish'
  | 'beautySmooth'
  | 'beautyTexture'
  | 'beautyWrinkle'
  | 'beautyDarkCircle'
  | 'beautyWhiten'
  | 'beautyRosy'
  | 'beautyTeeth'
  | 'beautyLipTint'
  | 'beautyBrightEyes'
  | 'beautySlim'
  | 'beautyEyes'
  | 'hdEnhance';

type DialToolSpec<T extends string> = {
  id: T;
  label: string;
  key?: NumericAdjustmentKey;
  min: number;
  max: number;
  defaultVal: number;
  signed?: boolean;
  unit?: string;
};

const LIGHT_TOOLS: DialToolSpec<LightToolId>[] = [
  { id: 'brightness', label: '亮度', key: 'brightness', min: -100, max: 100, defaultVal: 0, signed: true },
  { id: 'exposure', label: '曝光', key: 'exposure', min: -100, max: 100, defaultVal: 0, signed: true },
  { id: 'contrast', label: '對比', key: 'contrast', min: -100, max: 100, defaultVal: 0, signed: true },
  { id: 'highlights', label: '高光', key: 'highlights', min: -100, max: 100, defaultVal: 0, signed: true },
  { id: 'shadows', label: '陰影', key: 'shadows', min: -100, max: 100, defaultVal: 0, signed: true },
  { id: 'temperature', label: '色溫', key: 'temperature', min: -100, max: 100, defaultVal: 0, signed: true },
  { id: 'tint', label: '色調', key: 'tint', min: -100, max: 100, defaultVal: 0, signed: true },
  { id: 'saturation', label: '飽和', key: 'saturation', min: -100, max: 100, defaultVal: 0, signed: true },
  { id: 'fade', label: '淡化', key: 'fade', min: 0, max: 100, defaultVal: 0 },
  { id: 'skinProtect', label: '膚色', key: 'skinProtect', min: 0, max: 100, defaultVal: 0 },
  { id: 'clarity', label: '清晰', key: 'clarity', min: -50, max: 100, defaultVal: 0, signed: true },
  { id: 'sharpen', label: '銳化', key: 'sharpen', min: 0, max: 100, defaultVal: 0 },
  { id: 'relight', label: '補光', min: -50, max: 100, defaultVal: 35, signed: true },
  { id: 'hsl', label: '分色', min: -100, max: 100, defaultVal: 0, signed: true },
];

const HSL_BANDS: {
  id: HslBandId;
  label: string;
  color: string;
  hueKey: NumericAdjustmentKey;
  satKey: NumericAdjustmentKey;
}[] = [
  { id: 'blue', label: '藍', color: '#38bdf8', hueKey: 'hslBlueHue', satKey: 'hslBlueSat' },
  { id: 'green', label: '綠', color: '#4ade80', hueKey: 'hslGreenHue', satKey: 'hslGreenSat' },
  { id: 'orange', label: '橘', color: '#fb923c', hueKey: 'hslOrangeHue', satKey: 'hslOrangeSat' },
  { id: 'red', label: '紅', color: '#f87171', hueKey: 'hslRedHue', satKey: 'hslRedSat' },
];

const RELIGHT_SUBS: {
  key: RelightSubKey;
  label: string;
  min: number;
  max: number;
  defaultVal: number;
  signed?: boolean;
  unit?: string;
}[] = [
  { key: 'relightSubject', label: '主體', min: -50, max: 100, defaultVal: 35, signed: true },
  { key: 'relightBg', label: '背景', min: -60, max: 30, defaultVal: -15, signed: true },
  { key: 'relightDepth', label: '立體感', min: 0, max: 100, defaultVal: 45 },
  { key: 'relightWarmth', label: '加暖', min: 0, max: 100, defaultVal: 15, unit: '%' },
  { key: 'relightSize', label: '光圈', min: 15, max: 100, defaultVal: 48 },
  { key: 'relightFeather', label: '羽化', min: 20, max: 100, defaultVal: 75 },
];

const FILM_TOOLS: DialToolSpec<FilmToolId>[] = [
  { id: 'grain', label: '顆粒', key: 'grain', min: 0, max: 100, defaultVal: 0 },
  { id: 'grainSize', label: '顆粒大小', key: 'grainSize', min: 0, max: 100, defaultVal: 35 },
  { id: 'halation', label: '光暈', key: 'halation', min: 0, max: 100, defaultVal: 0 },
  { id: 'vignette', label: '暗角', key: 'vignette', min: 0, max: 100, defaultVal: 0 },
  { id: 'lightLeak', label: '漏光', key: 'lightLeakIntensity', min: 0, max: 100, defaultVal: 0, unit: '%' },
];

const BEAUTY_TOOLS: DialToolSpec<BeautyToolId>[] = [
  { id: 'beautyBlemish', label: '去痘斑', key: 'beautyBlemish', min: 0, max: 100, defaultVal: 0 },
  { id: 'beautySmooth', label: '磨皮', key: 'beautySmooth', min: 0, max: 100, defaultVal: 0 },
  { id: 'beautyTexture', label: '留肌理', key: 'beautyTexture', min: 15, max: 100, defaultVal: 65 },
  { id: 'beautyWrinkle', label: '法令紋', key: 'beautyWrinkle', min: 0, max: 100, defaultVal: 0 },
  { id: 'beautyDarkCircle', label: '黑眼圈', key: 'beautyDarkCircle', min: 0, max: 100, defaultVal: 0 },
  { id: 'beautyWhiten', label: '提亮', key: 'beautyWhiten', min: 0, max: 100, defaultVal: 0 },
  { id: 'beautyRosy', label: '好氣色', key: 'beautyRosy', min: 0, max: 100, defaultVal: 0 },
  { id: 'beautyTeeth', label: '美牙', key: 'beautyTeeth', min: 0, max: 100, defaultVal: 0 },
  { id: 'beautyLipTint', label: '唇色', key: 'beautyLipTint', min: 0, max: 100, defaultVal: 0 },
  { id: 'beautyBrightEyes', label: '亮眼', key: 'beautyBrightEyes', min: 0, max: 100, defaultVal: 0 },
  { id: 'beautySlim', label: '瘦臉', key: 'beautySlim', min: 0, max: 100, defaultVal: 0 },
  { id: 'beautyEyes', label: '大眼', key: 'beautyEyes', min: 0, max: 100, defaultVal: 0 },
  { id: 'hdEnhance', label: '畫質', key: 'hdEnhance', min: 0, max: 100, defaultVal: 0 },
];

const FRAME_SHORT_OPTIONS: { id: FrameStyle; label: string }[] = [
  { id: 'none', label: '無相框' },
  { id: 'gallery', label: '白邊' },
  { id: 'polaroid', label: '拍立得' },
  { id: 'cinema', label: '35mm' },
];

function ToolIcon({ id }: { id: LightToolId | FilmToolId | BeautyToolId }) {
  switch (id) {
    case 'brightness':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" />
        </svg>
      );
    case 'exposure':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <circle cx="12" cy="12" r="8.5" />
          <path d="M8.5 9.5h3M10 8v3M13 14.5h3" />
        </svg>
      );
    case 'contrast':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 3.5a8.5 8.5 0 0 1 0 17Z" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'highlights':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <circle cx="12" cy="12" r="8.5" />
          <path d="M6.5 9.5h11M8 6.5h8" />
        </svg>
      );
    case 'shadows':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <circle cx="12" cy="12" r="8.5" />
          <path d="M6.5 14.5h11M8 17.5h8" />
        </svg>
      );
    case 'temperature':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M14 14.8V5a2 2 0 1 0-4 0v9.8a4 4 0 1 0 4 0Z" />
          <circle cx="12" cy="17" r="1.5" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'tint':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M12 3.5 6.8 11.2a6.2 6.2 0 1 0 10.4 0L12 3.5Z" />
        </svg>
      );
    case 'saturation':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <circle cx="9.5" cy="13.5" r="4.8" />
          <circle cx="14.5" cy="13.5" r="4.8" />
          <circle cx="12" cy="9.2" r="4.8" />
        </svg>
      );
    case 'fade':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M4 17c4-8 10-10 16-10" />
          <path d="M4 19h16" strokeDasharray="2 3" />
        </svg>
      );
    case 'skinProtect':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <circle cx="12" cy="8.5" r="3.5" />
          <path d="M5.5 19.5c1.2-3.4 3.6-5 6.5-5s5.3 1.6 6.5 5" />
        </svg>
      );
    case 'clarity':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
          <path d="M12 3.5 20 12l-8 8.5L4 12l8-8.5Z" />
          <circle cx="12" cy="12" r="2.2" />
        </svg>
      );
    case 'sharpen':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
          <path d="M12 4.5 20 18.5H4L12 4.5Z" />
        </svg>
      );
    case 'relight':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <circle cx="12" cy="12" r="3" />
          <circle cx="12" cy="12" r="7.5" strokeDasharray="3 3" />
        </svg>
      );
    case 'hsl':
      return (
        <svg viewBox="0 0 24 24" fill="none">
          <circle cx="8.5" cy="8.5" r="3.2" fill="#38bdf8" />
          <circle cx="15.5" cy="8.5" r="3.2" fill="#4ade80" />
          <circle cx="8.5" cy="15.5" r="3.2" fill="#fb923c" />
          <circle cx="15.5" cy="15.5" r="3.2" fill="#f87171" />
        </svg>
      );
    case 'grain':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor">
          <circle cx="7" cy="7" r="1.4" />
          <circle cx="13" cy="6.5" r="1.1" />
          <circle cx="17.5" cy="9" r="1.5" />
          <circle cx="9.5" cy="12" r="1.5" />
          <circle cx="15" cy="13.5" r="1.2" />
          <circle cx="6.5" cy="16.5" r="1.3" />
          <circle cx="12.5" cy="17.5" r="1.5" />
          <circle cx="17.5" cy="16.5" r="1.1" />
        </svg>
      );
    case 'grainSize':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor">
          <circle cx="7" cy="14" r="1.4" />
          <circle cx="12" cy="12" r="2.2" />
          <circle cx="17.5" cy="10" r="3" />
        </svg>
      );
    case 'halation':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
          <circle cx="12" cy="12" r="3.5" fill="currentColor" stroke="none" />
          <circle cx="12" cy="12" r="6.8" opacity="0.7" />
          <circle cx="12" cy="12" r="9.5" opacity="0.35" />
        </svg>
      );
    case 'vignette':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="4" y="4" width="16" height="16" rx="3" />
          <circle cx="12" cy="12" r="4.5" strokeDasharray="2.5 2.5" />
        </svg>
      );
    case 'lightLeak':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M5 19 19 5" />
          <path d="M5 13 13 5" opacity="0.65" />
          <path d="M11 19 19 11" opacity="0.65" />
        </svg>
      );
    case 'beautyBlemish':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <circle cx="12" cy="12" r="7.5" strokeDasharray="3 2.5" />
          <path d="M12 7.5 13 10.5 16 11.5 13 12.5 12 15.5 11 12.5 8 11.5 11 10.5 12 7.5Z" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'beautyTexture':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <circle cx="8" cy="8" r="1.2" fill="currentColor" />
          <circle cx="16" cy="8" r="1.2" fill="currentColor" />
          <circle cx="12" cy="12" r="1.2" fill="currentColor" />
          <circle cx="8" cy="16" r="1.2" fill="currentColor" />
          <circle cx="16" cy="16" r="1.2" fill="currentColor" />
        </svg>
      );
    case 'beautyWrinkle':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M5 9c3.5-2 10.5-2 14 0" />
          <path d="M6 15c3-1.5 9-1.5 12 0" opacity="0.6" />
        </svg>
      );
    case 'beautyDarkCircle':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M4 11.5c2.2-3 5-4.5 8-4.5s5.8 1.5 8 4.5" />
          <path d="M6.5 14.5c1.8 2 3.8 2.8 5.5 2.8s3.7-.8 5.5-2.8" strokeDasharray="2.5 2" />
        </svg>
      );
    case 'beautyWhiten':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <circle cx="12" cy="12" r="4.2" />
          <path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.5 1.5M16.5 16.5 18 18M18 6l-1.5 1.5M7.5 16.5 6 18" />
        </svg>
      );
    case 'beautyRosy':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <circle cx="8.5" cy="13" r="3" opacity="0.85" />
          <circle cx="15.5" cy="13" r="3" opacity="0.85" />
        </svg>
      );
    case 'beautyTeeth':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 10.5c2.5 5 11.5 5 14 0" />
          <path d="M7.5 12.2h9" />
          <path d="M12 10.5v3.2" />
        </svg>
      );
    case 'beautyLipTint':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4.5 12.5c2.5-2.8 5-3 7.5-1.4 2.5-1.6 5-1.4 7.5 1.4-2.5 3.2-5 4.3-7.5 4.3s-5-1.1-7.5-4.3Z" />
        </svg>
      );
    case 'beautySlim':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6.5 9.5C6.5 6 9 4 12 4s5.5 2 5.5 5.5c0 4.5-2.3 9-5.5 10.5-3.2-1.5-5.5-6-5.5-10.5Z" />
          <path d="M3.5 12h2M18.5 12h2" />
        </svg>
      );
    case 'beautyEyes':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2.5 12s3.5-5.5 9.5-5.5S21.5 12 21.5 12s-3.5 5.5-9.5 5.5S2.5 12 2.5 12Z" />
          <circle cx="12" cy="12" r="2.8" />
        </svg>
      );
    case 'beautySmooth':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <circle cx="12" cy="12" r="7.5" opacity="0.55" />
          <path d="M8.5 13.5c1 1.4 2.2 2 3.5 2s2.5-.6 3.5-2" />
          <path d="M17.5 4.5 18 6l1.5.5L18 7l-.5 1.5L17 7l-1.5-.5L17 6l.5-1.5Z" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'beautyBrightEyes':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M3 12s3.5-5 9-5 9 5 9 5-3.5 5-9 5-9-5-9-5Z" />
          <path d="M12 9.5 12.8 11.2 14.5 12 12.8 12.8 12 14.5 11.2 12.8 9.5 12 11.2 11.2 12 9.5Z" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'hdEnhance':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3.5" y="5.5" width="17" height="13" rx="2.5" />
          <path d="M7.5 9.5v5M11 9.5v5M7.5 12h3.5M14 9.5h1.5a2 2 0 0 1 0 5H14v-5Z" />
        </svg>
      );
  }
}

function NavIcon({ id }: { id: MobileTabId }) {
  switch (id) {
    case 'lut':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
          <rect x="3.5" y="5" width="17" height="14" rx="2.5" />
          <path d="M7.5 5v14M16.5 5v14M3.5 9.5h4M3.5 14.5h4M16.5 9.5h4M16.5 14.5h4" />
        </svg>
      );
    case 'light':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6" />
        </svg>
      );
    case 'beauty':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M7 10.5C7 6.8 9.2 4.5 12 4.5s5 2.3 5 6c0 4-2 7.8-5 9-3-1.2-5-5-5-9Z" />
          <path d="M18.5 5 19 6.5l1.5.5-1.5.5-.5 1.5-.5-1.5-1.5-.5 1.5-.5.5-1.5Z" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'film':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M12 3.5 14 9l5.5 2-5.5 2-2 5.5-2-5.5-5.5-2L10 9l2-5.5Z" />
        </svg>
      );
    case 'crop':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M7 3.5V17h13.5" />
          <path d="M3.5 7H17v13.5" />
        </svg>
      );
    case 'frame':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
          <rect x="3.5" y="4" width="17" height="16" rx="2" />
          <rect x="6.5" y="7" width="11" height="8.5" rx="0.8" />
          <path d="M8.5 18h7" strokeLinecap="round" />
        </svg>
      );
  }
}

export type MobileDialDockProps = {
  mobileTab: MobileTabId;
  onSelectMobileTab: (tab: MobileTabId) => void;
  // LUT tab
  category: PresetCategory;
  onSelectCategory: (cat: PresetCategory) => void;
  visiblePresets: LutPreset[];
  selectedPreset: LutPreset;
  favoriteIds: string[];
  customPresetsCount: number;
  onSelectPreset: (preset: LutPreset) => void;
  onToggleFavorite: (presetId: string) => void;
  onOpenLutGrid: () => void;
  onOpenCubeImport: () => void;
  mobileThumbCanvasMapRef: React.RefObject<Map<string, HTMLCanvasElement>>;
  // Adjustments & Dial history
  adjustments: ShaderAdjustments;
  onSliderChange: (key: NumericAdjustmentKey, value: number) => void;
  onDialDragStart: () => void;
  onDialCommit: () => void;
  onUpdateAdjustments: (updater: (prev: ShaderAdjustments) => ShaderAdjustments) => void;
  showRelightGuide: boolean;
  onToggleRelightGuide: () => void;
  // Film / Light leaks
  onSelectLightLeak: (style: LightLeakStyle) => void;
  onRandomLightLeak: () => void;
  // Crop
  activeCrop: CropState;
  hasActivePhoto: boolean;
  isActiveVideo?: boolean;
  onSelectAspect: (aspectId: AspectPresetId) => void;
  onSwapAspect: () => void;
  onStraightenChange: (deg: number) => void;
  onStraightenStart: () => void;
  onStraightenEnd: () => void;
  onRotate90: (delta: 90 | -90) => void;
  onFlip: (axis: 'h' | 'v') => void;
  onResetCrop: () => void;
  // Frame & Stamps (per-photo)
  frameStyle: FrameStyle;
  onSelectFrameStyle: (style: FrameStyle) => void;
  showExif: boolean;
  onToggleShowExif: () => void;
  dateStamp: boolean;
  onToggleDateStamp: () => void;
  captionText: string;
  onChangeCaptionText: (val: string) => void;
  effectiveDateText: string;
  onChangeDateText: (val: string) => void;
  isBatchMode: boolean;
  selectedCount: number;
  onApplyFrameToSelected: () => void;
  // Per-photo Custom Watermark
  watermark: WatermarkSettings;
  onUpdateWatermark: (patch: Partial<WatermarkSettings>) => void;
  onUploadWatermarkImage: () => void;
  // Lazy-loaded Browser AI Face Detection for Beauty tab
  faceStatus: 'idle' | 'loading' | 'detected' | 'no-face' | 'error';
  onEnableFaceDetect: () => void;
  // Interactive canvas manual healing brush (Spot / Wrinkle)
  beautyBrushMode?: 'none' | 'spot' | 'wrinkle';
  onChangeBeautyBrushMode?: (mode: 'none' | 'spot' | 'wrinkle') => void;
  beautyBrushSize?: number;
  onChangeBeautyBrushSize?: (size: number) => void;
  // Permanent 54px mini batch filmstrip bar above the tool tray
  miniBatchBar?: React.ReactNode;
  videoControlsBar?: React.ReactNode;
};

export default function MobileDialDock({
  mobileTab,
  onSelectMobileTab,
  category,
  onSelectCategory,
  visiblePresets,
  selectedPreset,
  favoriteIds,
  customPresetsCount,
  onSelectPreset,
  onToggleFavorite,
  onOpenLutGrid,
  onOpenCubeImport,
  mobileThumbCanvasMapRef,
  adjustments,
  onSliderChange,
  onDialDragStart,
  onDialCommit,
  onUpdateAdjustments,
  showRelightGuide,
  onToggleRelightGuide,
  onSelectLightLeak,
  onRandomLightLeak,
  activeCrop,
  hasActivePhoto,
  isActiveVideo = false,
  onSelectAspect,
  onSwapAspect,
  onStraightenChange,
  onStraightenStart,
  onStraightenEnd,
  onRotate90,
  onFlip,
  onResetCrop,
  frameStyle,
  onSelectFrameStyle,
  showExif,
  onToggleShowExif,
  dateStamp,
  onToggleDateStamp,
  captionText,
  onChangeCaptionText,
  effectiveDateText,
  onChangeDateText,
  isBatchMode,
  selectedCount,
  onApplyFrameToSelected,
  watermark,
  onUpdateWatermark,
  onUploadWatermarkImage,
  faceStatus,
  onEnableFaceDetect,
  beautyBrushMode = 'none',
  onChangeBeautyBrushMode,
  beautyBrushSize = 20,
  onChangeBeautyBrushSize,
  miniBatchBar = null,
  videoControlsBar = null,
}: MobileDialDockProps) {
  const [activeLightTool, setActiveLightTool] = useState<LightToolId>('exposure');
  const [activeRelightSub, setActiveRelightSub] = useState<RelightSubKey>('relightSubject');
  const [activeHslBand, setActiveHslBand] = useState<HslBandId>('blue');
  const [activeHslChannel, setActiveHslChannel] = useState<'hue' | 'sat'>('hue');
  const [activeBeautyTool, setActiveBeautyTool] = useState<BeautyToolId>('beautyBlemish');
  const [activeFilmTool, setActiveFilmTool] = useState<FilmToolId>('grain');
  const [activeHalationSub, setActiveHalationSub] = useState<'intensity' | 'radius'>('intensity');
  const [frameSubTab, setFrameSubTab] = useState<'frame' | 'watermark'>('frame');
  const [wmDialParam, setWmDialParam] = useState<'opacity' | 'scale' | 'tileGap'>('opacity');

  const selectedLightSpec = LIGHT_TOOLS.find((t) => t.id === activeLightTool) ?? LIGHT_TOOLS[1];
  const selectedRelightSpec = RELIGHT_SUBS.find((s) => s.key === activeRelightSub) ?? RELIGHT_SUBS[0];
  const selectedHslBand = HSL_BANDS.find((b) => b.id === activeHslBand) ?? HSL_BANDS[0];
  const selectedHslKey = activeHslChannel === 'hue' ? selectedHslBand.hueKey : selectedHslBand.satKey;
  const selectedBeautySpec = BEAUTY_TOOLS.find((t) => t.id === activeBeautyTool) ?? BEAUTY_TOOLS[0];
  const selectedFilmSpec = FILM_TOOLS.find((t) => t.id === activeFilmTool) ?? FILM_TOOLS[0];

  const getFilmDefault = (id: FilmToolId): number => {
    if (id === 'grainSize') return 35;
    return getSliderResetValue(id, selectedPreset, 0);
  };

  const navItems: { id: MobileTabId; label: string }[] = [
    { id: 'lut', label: '濾鏡' },
    { id: 'light', label: '光影' },
    { id: 'beauty', label: '美顏' },
    { id: 'film', label: '質感' },
    { id: 'crop', label: '裁切' },
    { id: 'frame', label: '相框' },
  ];

  return (
    <div className="mobile-darkroom-dock">
      {videoControlsBar && (
        <div className="mobile-darkroom-floating-bar" onPointerDown={(e) => e.stopPropagation()}>
          {videoControlsBar}
        </div>
      )}

      {/* ==================== Permanent 48px Mini Batch Strip (Multi-photo mode) ==================== */}
      {miniBatchBar}

      {/* ==================== Active Tool Tray (Fixed 206px) ==================== */}
      <div className="mobile-tool-tray" role="tabpanel" aria-label="手機修圖工具面板">
        {mobileTab === 'lut' && (
          <div className="mobile-lut-panel">
            {/* Layer 1: Category Pills + Grid Overview */}
            <div className="mobile-lut-cat-row">
              <MobileHScroll
                wrapClassName="flex-1"
                className="mobile-lut-cat-scroll"
                role="tablist"
                ariaLabel="濾鏡分類"
              >
                {CATEGORY_LIST.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={category === cat.id}
                    className={`mobile-cat-pill ${category === cat.id ? 'active' : ''}`}
                    onClick={() => onSelectCategory(cat.id)}
                  >
                    {cat.label}
                    {cat.id === 'favorites' && favoriteIds.length > 0 ? ` (${favoriteIds.length})` : ''}
                    {cat.id === 'custom' && customPresetsCount > 0 ? ` (${customPresetsCount})` : ''}
                  </button>
                ))}
              </MobileHScroll>
              <button
                type="button"
                className="mobile-grid-btn"
                onClick={onOpenLutGrid}
                disabled={visiblePresets.length === 0}
                aria-label="展開濾鏡總覽"
              >
                ⊞ 總覽
              </button>
            </div>

            {/* Layer 2: Horizontal Live Preview LUT Cards */}
            <MobileHScroll className="mobile-lut-strip">
              {visiblePresets.length === 0 ? (
                <div className="mobile-lut-empty">
                  {category === 'favorites' ? (
                    <>
                      <span>點擊濾鏡右上角 ☆ 加入收藏</span>
                      <button type="button" className="mobile-chip-btn" onClick={() => onSelectCategory('featured')}>
                        前往精選
                      </button>
                    </>
                  ) : (
                    <>
                      <span>尚未匯入自訂 .cube</span>
                      <button type="button" className="mobile-chip-btn" onClick={onOpenCubeImport}>
                        ＋ 匯入 .cube
                      </button>
                    </>
                  )}
                </div>
              ) : (
                visiblePresets.map((preset) => {
                  const isFav = favoriteIds.includes(preset.id);
                  return (
                    <div key={preset.id} className="mobile-lut-card-wrap">
                      <button
                        type="button"
                        className={`mobile-lut-fav ${isFav ? 'favorited' : ''}`}
                        aria-label={isFav ? `取消收藏 ${preset.name}` : `收藏 ${preset.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(preset.id);
                        }}
                      >
                        {isFav ? '★' : '☆'}
                      </button>
                      <button
                        type="button"
                        className={`mobile-lut-card ${selectedPreset.id === preset.id ? 'active' : ''}`}
                        onClick={() => onSelectPreset(preset)}
                      >
                        <div className="mobile-lut-thumb">
                          <canvas
                            ref={(el) => {
                              if (el) mobileThumbCanvasMapRef.current.set(preset.id, el);
                              else mobileThumbCanvasMapRef.current.delete(preset.id);
                            }}
                          />
                        </div>
                        <span className="mobile-lut-name">{preset.name}</span>
                      </button>
                    </div>
                  );
                })
              )}
            </MobileHScroll>

            {/* Layer 3: LUT Intensity Camera Dial */}
            <CameraDial
              label="濾鏡強度"
              value={adjustments.lutIntensity}
              min={0}
              max={100}
              defaultValue={selectedPreset.defaultIntensity}
              unit="%"
              disabled={!hasActivePhoto}
              onChange={(v) => onSliderChange('lutIntensity', v)}
              onDragStart={onDialDragStart}
              onCommit={onDialCommit}
            />
          </div>
        )}

        {mobileTab === 'light' && (
          <div className="mobile-dial-panel">
            {/* Circular Parameter Picker */}
            <MobileHScroll
              className="mobile-circle-strip"
              role="tablist"
              ariaLabel="光影調整項目"
            >
              {LIGHT_TOOLS.map((tool) => {
                const isModified =
                  tool.id === 'relight'
                    ? adjustments.relightEnabled
                    : tool.id === 'hsl'
                      ? HSL_BANDS.some((b) => adjustments[b.hueKey] !== 0 || adjustments[b.satKey] !== 0)
                      : tool.key
                        ? adjustments[tool.key] !== tool.defaultVal
                        : false;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    role="tab"
                    aria-selected={activeLightTool === tool.id}
                    className={`mobile-circle-btn ${activeLightTool === tool.id ? 'active' : ''}`}
                    onClick={() => setActiveLightTool(tool.id)}
                  >
                    <span className="mobile-circle-icon">
                      <ToolIcon id={tool.id} />
                      {isModified && <i className="mobile-circle-dot" aria-label="已調整" />}
                    </span>
                    <span className="mobile-circle-label">{tool.label}</span>
                  </button>
                );
              })}
            </MobileHScroll>

            {/* Relight / HSL / Standard Light Dial */}
            {activeLightTool === 'relight' ? (
              <>
                <div className="mobile-subbar">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={adjustments.relightEnabled}
                    className={`mobile-chip-btn ${adjustments.relightEnabled ? 'active' : ''}`}
                    onClick={() => {
                      onUpdateAdjustments((prev) => ({ ...prev, relightEnabled: !prev.relightEnabled }));
                      onDialCommit();
                    }}
                  >
                    {adjustments.relightEnabled ? '● 補光開' : '○ 補光關'}
                  </button>
                  <MobileHScroll wrapClassName="flex-1" className="mobile-subbar-scroll">
                    <button
                      type="button"
                      className="mobile-chip-btn active"
                      disabled={!adjustments.relightEnabled}
                      onClick={() => {
                        const order: ('portrait' | 'circle' | 'landscape')[] = ['portrait', 'circle', 'landscape'];
                        const curIdx = order.indexOf(adjustments.relightShape ?? 'portrait');
                        const nextShape = order[(curIdx + 1) % order.length];
                        onUpdateAdjustments((prev) => ({ ...prev, relightShape: nextShape }));
                        onDialCommit();
                      }}
                      title="點擊循環切換補光光圈形狀"
                    >
                      形狀：
                      {adjustments.relightShape === 'circle'
                        ? '圓形'
                        : adjustments.relightShape === 'landscape'
                          ? '橫向'
                          : '人像'}
                    </button>
                    {RELIGHT_SUBS.map((sub) => (
                      <button
                        key={sub.key}
                        type="button"
                        className={`mobile-chip-btn ${activeRelightSub === sub.key ? 'active' : ''}`}
                        disabled={!adjustments.relightEnabled}
                        onClick={() => setActiveRelightSub(sub.key)}
                      >
                        {sub.label}
                      </button>
                    ))}
                  </MobileHScroll>
                  <button
                    type="button"
                    className={`mobile-chip-btn ${showRelightGuide ? 'active' : ''}`}
                    disabled={!adjustments.relightEnabled}
                    onClick={onToggleRelightGuide}
                    title="顯示／隱藏畫布光圈輔助線"
                    aria-label="顯示或隱藏畫布光圈輔助線"
                  >
                    ◎
                  </button>
                </div>

                <CameraDial
                  label={`局部補光 · ${selectedRelightSpec.label}`}
                  value={adjustments[selectedRelightSpec.key]}
                  min={selectedRelightSpec.min}
                  max={selectedRelightSpec.max}
                  defaultValue={selectedRelightSpec.defaultVal}
                  signed={selectedRelightSpec.signed}
                  unit={selectedRelightSpec.unit}
                  disabled={!hasActivePhoto || !adjustments.relightEnabled}
                  onChange={(v) => onSliderChange(selectedRelightSpec.key, v)}
                  onDragStart={onDialDragStart}
                  onCommit={onDialCommit}
                />
              </>
            ) : activeLightTool === 'hsl' ? (
              <>
                <div className="mobile-subbar">
                  <MobileHScroll
                    wrapClassName="flex-1"
                    className="mobile-subbar-scroll"
                    role="group"
                    ariaLabel="分色色域"
                  >
                    {HSL_BANDS.map((band) => {
                      const bandMod = adjustments[band.hueKey] !== 0 || adjustments[band.satKey] !== 0;
                      return (
                        <button
                          key={band.id}
                          type="button"
                          className={`mobile-leak-pill ${activeHslBand === band.id ? 'active' : ''}`}
                          onClick={() => setActiveHslBand(band.id)}
                        >
                          <span className="mobile-leak-dot" style={{ background: band.color }} aria-hidden="true" />
                          <span>
                            {band.label}
                            {bandMod ? ' •' : ''}
                          </span>
                        </button>
                      );
                    })}
                  </MobileHScroll>
                  <button
                    type="button"
                    className={`mobile-chip-btn ${activeHslChannel === 'hue' ? 'active' : ''}`}
                    onClick={() => setActiveHslChannel('hue')}
                  >
                    色相
                  </button>
                  <button
                    type="button"
                    className={`mobile-chip-btn ${activeHslChannel === 'sat' ? 'active' : ''}`}
                    onClick={() => setActiveHslChannel('sat')}
                  >
                    飽和
                  </button>
                </div>

                <CameraDial
                  label={`分色 ${selectedHslBand.label} · ${activeHslChannel === 'hue' ? '色相 Hue' : '飽和度 Sat'}`}
                  value={adjustments[selectedHslKey]}
                  min={-100}
                  max={100}
                  defaultValue={0}
                  signed
                  disabled={!hasActivePhoto}
                  onChange={(v) => onSliderChange(selectedHslKey, v)}
                  onDragStart={onDialDragStart}
                  onCommit={onDialCommit}
                />
              </>
            ) : (
              selectedLightSpec.key && (
                <CameraDial
                  label={selectedLightSpec.label}
                  value={adjustments[selectedLightSpec.key]}
                  min={selectedLightSpec.min}
                  max={selectedLightSpec.max}
                  defaultValue={selectedLightSpec.defaultVal}
                  signed={selectedLightSpec.signed}
                  unit={selectedLightSpec.unit}
                  disabled={!hasActivePhoto}
                  onChange={(v) => onSliderChange(selectedLightSpec.key!, v)}
                  onDragStart={onDialDragStart}
                  onCommit={onDialCommit}
                />
              )
            )}
          </div>
        )}

        {mobileTab === 'beauty' && (
          <div className="mobile-dial-panel">
            {isActiveVideo ? (
              <div className="mobile-video-beauty-guard">
                <span>✨ 人像美顏僅支援靜態照片</span>
                <small>影片模式可使用全部 3D LUT、光影、補光、銀鹽顆粒、漏光、裁切與相框功能</small>
              </div>
            ) : (
            <>
            {/* Lazy-Load AI Face Detection Status / Notice Bar */}
            <div className="mobile-beauty-banner">
              {faceStatus === 'idle' && (
                <>
                  <span>初次使用需下載約 4MB 本機 AI 模型（不上傳照片）</span>
                  <button
                    type="button"
                    className="mobile-chip-btn active"
                    disabled={!hasActivePhoto}
                    onClick={onEnableFaceDetect}
                  >
                    啟用 AI 偵測
                  </button>
                </>
              )}
              {faceStatus === 'loading' && (
                <span className="accent">⏳ 正在下載並載入本機 AI 模型（約 4MB，載入後自動快取）…</span>
              )}
              {faceStatus === 'detected' && (
                <span className="ok">✓ 已偵測到人臉（468 特徵點已對齊 · 本機處理）</span>
              )}
              {faceStatus === 'no-face' && (
                <span>未偵測到正面人臉，瘦臉與大眼暫不套用（磨皮與畫質可用）</span>
              )}
              {faceStatus === 'error' && (
                <>
                  <span>AI 模型載入失敗，請檢查網路後重試</span>
                  <button type="button" className="mobile-chip-btn active" onClick={onEnableFaceDetect}>
                    重試
                  </button>
                </>
              )}
            </div>

            {/* Horizontally Scrollable Presets + Manual Brush Toggles + Reset */}
            <MobileHScroll className="mobile-beauty-preset-strip" ariaLabel="一鍵美顏與手動點消筆">
              {BEAUTY_PRESETS.map((bp) => {
                const isActivePreset =
                  (adjustments.beautyBlemish ?? 0) === (bp.values.beautyBlemish ?? 0) &&
                  (adjustments.beautySmooth ?? 0) === (bp.values.beautySmooth ?? 0) &&
                  (adjustments.beautyWhiten ?? 0) === (bp.values.beautyWhiten ?? 0);
                return (
                  <button
                    key={bp.id}
                    type="button"
                    className={`mobile-chip-btn ${isActivePreset ? 'active' : ''}`}
                    disabled={!hasActivePhoto}
                    onClick={() => {
                      if (faceStatus === 'idle') onEnableFaceDetect();
                      onChangeBeautyBrushMode?.('none');
                      onUpdateAdjustments((prev) => ({ ...prev, ...bp.values }));
                    }}
                  >
                    ✦ {bp.label}
                  </button>
                );
              })}
              {onChangeBeautyBrushMode && (
                <>
                  <button
                    type="button"
                    className={`mobile-chip-btn ${beautyBrushMode === 'spot' ? 'active' : ''}`}
                    disabled={!hasActivePhoto}
                    onClick={() => onChangeBeautyBrushMode(beautyBrushMode === 'spot' ? 'none' : 'spot')}
                  >
                    ● 點消筆
                  </button>
                  <button
                    type="button"
                    className={`mobile-chip-btn ${beautyBrushMode === 'wrinkle' ? 'active' : ''}`}
                    disabled={!hasActivePhoto}
                    onClick={() => onChangeBeautyBrushMode(beautyBrushMode === 'wrinkle' ? 'none' : 'wrinkle')}
                  >
                    〰 去紋筆
                  </button>
                </>
              )}
              <button
                type="button"
                className="mobile-chip-btn"
                disabled={!hasActivePhoto}
                onClick={() => {
                  onChangeBeautyBrushMode?.('none');
                  onUpdateAdjustments((prev) => ({
                    ...prev,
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
                  }));
                }}
              >
                ↺ 歸零
              </button>
            </MobileHScroll>

            {beautyBrushMode !== 'none' ? (
              <div className="mobile-beauty-brush-box">
                <div className="mobile-beauty-brush-head">
                  <span>
                    {beautyBrushMode === 'spot'
                      ? '點擊照片痘痘／斑點即可無痕消除'
                      : '沿著法令紋或細紋拖曳即可淡化'}
                  </span>
                  <div className="mobile-beauty-brush-btns">
                    <button
                      type="button"
                      className="mobile-chip-btn"
                      disabled={(adjustments.beautyHealSpots?.length ?? 0) === 0}
                      onClick={() =>
                        onUpdateAdjustments((prev) => ({
                          ...prev,
                          beautyHealSpots: (prev.beautyHealSpots ?? []).slice(0, -1),
                        }))
                      }
                    >
                      ↶ 復原
                    </button>
                    <button
                      type="button"
                      className="mobile-chip-btn"
                      disabled={(adjustments.beautyHealSpots?.length ?? 0) === 0}
                      onClick={() =>
                        onUpdateAdjustments((prev) => ({
                          ...prev,
                          beautyHealSpots: [],
                        }))
                      }
                    >
                      清除({adjustments.beautyHealSpots?.length ?? 0})
                    </button>
                  </div>
                </div>
                <CameraDial
                  label="筆刷大小"
                  value={beautyBrushSize}
                  min={10}
                  max={48}
                  defaultValue={20}
                  disabled={!hasActivePhoto}
                  onChange={(v) => onChangeBeautyBrushSize?.(v)}
                  onDragStart={onDialDragStart}
                  onCommit={onDialCommit}
                />
              </div>
            ) : (
              <>
                {/* Horizontally Scrollable Beauty & HD Tool Buttons */}
                <MobileHScroll className="mobile-circle-strip" role="tablist" ariaLabel="美顏與畫質項目">
                  {BEAUTY_TOOLS.map((tool) => {
                    const curVal = tool.key ? (adjustments[tool.key] ?? tool.defaultVal) : tool.defaultVal;
                    const isModified = curVal !== tool.defaultVal;
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        role="tab"
                        aria-selected={activeBeautyTool === tool.id}
                        className={`mobile-circle-btn ${activeBeautyTool === tool.id ? 'active' : ''}`}
                        onClick={() => setActiveBeautyTool(tool.id)}
                      >
                        <span className="mobile-circle-icon">
                          <ToolIcon id={tool.id} />
                          {isModified && <i className="mobile-circle-dot" aria-label="已調整" />}
                        </span>
                        <span className="mobile-circle-label">{tool.label}</span>
                      </button>
                    );
                  })}
                </MobileHScroll>

                {selectedBeautySpec.key && (
                  <CameraDial
                    label={selectedBeautySpec.label}
                    value={adjustments[selectedBeautySpec.key] ?? selectedBeautySpec.defaultVal}
                    min={selectedBeautySpec.min}
                    max={selectedBeautySpec.max}
                    defaultValue={selectedBeautySpec.defaultVal}
                    disabled={!hasActivePhoto}
                    onChange={(v) => {
                      if (selectedBeautySpec.id !== 'hdEnhance' && faceStatus === 'idle' && v !== selectedBeautySpec.defaultVal) {
                        onEnableFaceDetect();
                      }
                      onSliderChange(selectedBeautySpec.key!, v);
                    }}
                    onDragStart={() => {
                      if (selectedBeautySpec.id !== 'hdEnhance' && faceStatus === 'idle') {
                        onEnableFaceDetect();
                      }
                      onDialDragStart();
                    }}
                    onCommit={onDialCommit}
                  />
                )}
              </>
            )}
            </>
            )}
          </div>
        )}

        {mobileTab === 'film' && (
          <div className="mobile-dial-panel">
            <div className="mobile-circle-strip centered" role="tablist" aria-label="底片質感項目">
              {FILM_TOOLS.map((tool) => {
                const isModified =
                  tool.id === 'lightLeak'
                    ? adjustments.lightLeakStyle !== 'none' && adjustments.lightLeakIntensity > 0
                    : tool.id === 'grainSize'
                      ? adjustments.grainSize !== 35
                      : tool.key
                        ? adjustments[tool.key] !== getFilmDefault(tool.id)
                        : false;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    role="tab"
                    aria-selected={activeFilmTool === tool.id}
                    className={`mobile-circle-btn ${activeFilmTool === tool.id ? 'active' : ''}`}
                    onClick={() => setActiveFilmTool(tool.id)}
                  >
                    <span className="mobile-circle-icon">
                      <ToolIcon id={tool.id} />
                      {isModified && <i className="mobile-circle-dot" aria-label="已調整" />}
                    </span>
                    <span className="mobile-circle-label">{tool.label}</span>
                  </button>
                );
              })}
            </div>

            {activeFilmTool === 'lightLeak' && (
              <div className="mobile-subbar">
                <MobileHScroll wrapClassName="flex-1" className="mobile-subbar-scroll">
                  {LIGHT_LEAK_STYLES.map((style) => (
                    <button
                      key={style.id}
                      type="button"
                      className={`mobile-leak-pill ${adjustments.lightLeakStyle === style.id ? 'active' : ''}`}
                      onClick={() => {
                        onSelectLightLeak(style.id);
                        onDialCommit();
                      }}
                    >
                      <span
                        className="mobile-leak-dot"
                        style={{ background: style.previewGradient }}
                        aria-hidden="true"
                      />
                      <span>{style.label}</span>
                    </button>
                  ))}
                </MobileHScroll>
                <button
                  type="button"
                  className={`mobile-chip-btn ${adjustments.lightLeakFlipH ? 'active' : ''}`}
                  disabled={adjustments.lightLeakStyle === 'none'}
                  onClick={() => {
                    onUpdateAdjustments((prev) => ({ ...prev, lightLeakFlipH: !prev.lightLeakFlipH }));
                    onDialCommit();
                  }}
                  aria-label="左右翻轉漏光"
                  title="左右翻轉"
                >
                  ⇆
                </button>
                <button
                  type="button"
                  className={`mobile-chip-btn ${adjustments.lightLeakFlipV ? 'active' : ''}`}
                  disabled={adjustments.lightLeakStyle === 'none'}
                  onClick={() => {
                    onUpdateAdjustments((prev) => ({ ...prev, lightLeakFlipV: !prev.lightLeakFlipV }));
                    onDialCommit();
                  }}
                  aria-label="上下翻轉漏光"
                  title="上下翻轉"
                >
                  ⇅
                </button>
                <button
                  type="button"
                  className="mobile-chip-btn"
                  onClick={() => {
                    onRandomLightLeak();
                    onDialCommit();
                  }}
                  aria-label="隨機漏光"
                  title="隨機漏光"
                >
                  🎲
                </button>
              </div>
            )}

            {activeFilmTool === 'halation' && (
              <div className="mobile-subbar">
                <MobileHScroll wrapClassName="flex-1" className="mobile-subbar-scroll" ariaLabel="光暈模式與參數">
                  <button
                    type="button"
                    className={`mobile-chip-btn ${(adjustments.halationMode ?? 'halation') === 'halation' ? 'active' : ''}`}
                    onClick={() => {
                      onUpdateAdjustments((prev) => ({
                        ...prev,
                        halationMode: 'halation',
                        halation: prev.halation === 0 ? 35 : prev.halation,
                      }));
                      onDialCommit();
                    }}
                  >
                    底片紅光暈
                  </button>
                  <button
                    type="button"
                    className={`mobile-chip-btn ${adjustments.halationMode === 'promist' ? 'active' : ''}`}
                    onClick={() => {
                      onUpdateAdjustments((prev) => ({
                        ...prev,
                        halationMode: 'promist',
                        halation: prev.halation === 0 ? 35 : prev.halation,
                      }));
                      onDialCommit();
                    }}
                  >
                    黑柔濾鏡
                  </button>
                </MobileHScroll>
                <button
                  type="button"
                  className={`mobile-chip-btn ${activeHalationSub === 'intensity' ? 'active' : ''}`}
                  onClick={() => setActiveHalationSub('intensity')}
                >
                  強度
                </button>
                <button
                  type="button"
                  className={`mobile-chip-btn ${activeHalationSub === 'radius' ? 'active' : ''}`}
                  onClick={() => setActiveHalationSub('radius')}
                >
                  半徑
                </button>
              </div>
            )}

            {activeFilmTool === 'halation' && activeHalationSub === 'radius' ? (
              <CameraDial
                label="光暈擴散半徑"
                value={adjustments.halationRadius ?? 50}
                min={20}
                max={100}
                defaultValue={50}
                disabled={!hasActivePhoto}
                onChange={(v) => onSliderChange('halationRadius', v)}
                onDragStart={onDialDragStart}
                onCommit={onDialCommit}
              />
            ) : (
              selectedFilmSpec.key && (
                <CameraDial
                  label={
                    activeFilmTool === 'lightLeak'
                      ? '漏光強度'
                      : activeFilmTool === 'halation'
                        ? adjustments.halationMode === 'promist'
                          ? '黑柔濾鏡強度'
                          : '底片紅光暈強度'
                        : selectedFilmSpec.label
                  }
                  value={adjustments[selectedFilmSpec.key] ?? getFilmDefault(activeFilmTool)}
                  min={selectedFilmSpec.min}
                  max={selectedFilmSpec.max}
                  defaultValue={getFilmDefault(activeFilmTool)}
                  unit={selectedFilmSpec.unit}
                  disabled={
                    !hasActivePhoto || (activeFilmTool === 'lightLeak' && adjustments.lightLeakStyle === 'none')
                  }
                  onChange={(v) => onSliderChange(selectedFilmSpec.key!, v)}
                  onDragStart={onDialDragStart}
                  onCommit={onDialCommit}
                />
              )
            )}
          </div>
        )}

        {mobileTab === 'crop' && (
          <div className="mobile-crop-panel">
            {/* Aspect Ratio Pills */}
            <div className="mobile-subbar">
              <MobileHScroll
                wrapClassName="flex-1"
                className="mobile-subbar-scroll"
                role="group"
                ariaLabel="裁切比例"
              >
                {ASPECT_PRESETS.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    className={`mobile-chip-btn ${activeCrop.aspectId === a.id ? 'active' : ''}`}
                    onClick={() => onSelectAspect(a.id)}
                    disabled={!hasActivePhoto}
                  >
                    {a.label}
                  </button>
                ))}
              </MobileHScroll>
              <button
                type="button"
                className="mobile-chip-btn"
                onClick={onSwapAspect}
                disabled={!hasActivePhoto}
                title="橫直互換"
              >
                ⇄ 互換
              </button>
            </div>

            {/* Rotate / Flip / Reset Row */}
            <div className="mobile-crop-actions">
              <button
                type="button"
                className="mobile-chip-btn"
                onClick={() => onRotate90(-90)}
                disabled={!hasActivePhoto}
              >
                ↺ 左轉
              </button>
              <button
                type="button"
                className="mobile-chip-btn"
                onClick={() => onRotate90(90)}
                disabled={!hasActivePhoto}
              >
                ↻ 右轉
              </button>
              <button
                type="button"
                className={`mobile-chip-btn ${activeCrop.flipH ? 'active' : ''}`}
                onClick={() => onFlip('h')}
                disabled={!hasActivePhoto}
              >
                ⇆ 水平
              </button>
              <button
                type="button"
                className={`mobile-chip-btn ${activeCrop.flipV ? 'active' : ''}`}
                onClick={() => onFlip('v')}
                disabled={!hasActivePhoto}
              >
                ⇅ 垂直
              </button>
              <button
                type="button"
                className="mobile-chip-btn"
                onClick={onResetCrop}
                disabled={!hasActivePhoto || isCropDefault(activeCrop)}
              >
                重設
              </button>
            </div>

            {/* Straighten Precision Dial */}
            <CameraDial
              label="水平拉直"
              value={activeCrop.straighten}
              min={-45}
              max={45}
              step={0.1}
              defaultValue={0}
              unit="°"
              signed
              disabled={!hasActivePhoto}
              onChange={onStraightenChange}
              onDragStart={onStraightenStart}
              onCommit={onStraightenEnd}
            />
          </div>
        )}

        {mobileTab === 'frame' && (
          <div className="mobile-export-panel">
            {/* Sub-tab Switcher: 相框與印記 | 自訂浮水印 + Batch Sync */}
            <div className="mobile-export-row">
              <div className="mobile-export-toggles">
                <button
                  type="button"
                  className={`mobile-chip-btn ${frameSubTab === 'frame' ? 'active' : ''}`}
                  onClick={() => setFrameSubTab('frame')}
                >
                  相框與印記
                </button>
                <button
                  type="button"
                  className={`mobile-chip-btn ${frameSubTab === 'watermark' ? 'active' : ''}`}
                  onClick={() => setFrameSubTab('watermark')}
                >
                  {watermark.enabled ? '● 浮水印' : '浮水印'}
                </button>
              </div>
              {isBatchMode && selectedCount > 1 && (
                <button
                  type="button"
                  className="mobile-chip-btn active"
                  onClick={onApplyFrameToSelected}
                  disabled={!hasActivePhoto}
                >
                  套用到已勾選 ({selectedCount})
                </button>
              )}
            </div>

            {frameSubTab === 'frame' ? (
              <>
                {/* Row 1: Frame Styles */}
                <div className="mobile-export-row">
                  <span className="mobile-export-label">相框</span>
                  <div className="mobile-export-pills">
                    {FRAME_SHORT_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`mobile-chip-btn ${frameStyle === opt.id ? 'active' : ''}`}
                        onClick={() => onSelectFrameStyle(opt.id)}
                        disabled={!hasActivePhoto}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Row 2: Toggles (Date Stamp, EXIF) */}
                <div className="mobile-export-row">
                  <div className="mobile-export-toggles">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={dateStamp}
                      className={`mobile-chip-btn ${dateStamp ? 'active' : ''}`}
                      onClick={onToggleDateStamp}
                      disabled={!hasActivePhoto}
                    >
                      {dateStamp ? '● 日期印記' : '○ 日期印記'}
                    </button>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={showExif}
                      className={`mobile-chip-btn ${showExif ? 'active' : ''}`}
                      onClick={onToggleShowExif}
                      disabled={!hasActivePhoto || (frameStyle !== 'gallery' && frameStyle !== 'polaroid')}
                    >
                      {showExif ? '● EXIF' : '○ EXIF'}
                    </button>
                  </div>
                </div>

                {/* Row 3: Compact Caption & Custom Date Inputs */}
                <div className="mobile-frame-inputs">
                  <input
                    type="text"
                    className="mobile-frame-input"
                    placeholder={`相框標題（預設：${selectedPreset.nameEn}）`}
                    value={captionText}
                    onChange={(e) => onChangeCaptionText(e.target.value)}
                    disabled={!hasActivePhoto || frameStyle === 'none'}
                  />
                  <input
                    type="text"
                    className="mobile-frame-input date"
                    placeholder="'26 12 01"
                    value={effectiveDateText}
                    onChange={(e) => onChangeDateText(e.target.value)}
                    disabled={!hasActivePhoto || (!dateStamp && frameStyle !== 'polaroid')}
                  />
                </div>
              </>
            ) : (
              <>
                {/* Watermark Row 1: Toggle + Source (Text / Image) + Layout (Corner / Tiled) */}
                <div className="mobile-subbar">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={watermark.enabled}
                    className={`mobile-chip-btn ${watermark.enabled ? 'active' : ''}`}
                    disabled={!hasActivePhoto}
                    onClick={() => onUpdateWatermark({ enabled: !watermark.enabled })}
                  >
                    {watermark.enabled ? '● 開' : '○ 關'}
                  </button>
                  <MobileHScroll wrapClassName="flex-1" className="mobile-subbar-scroll" ariaLabel="浮水印來源與排版">
                    <button
                      type="button"
                      className={`mobile-chip-btn ${watermark.type === 'text' ? 'active' : ''}`}
                      disabled={!hasActivePhoto}
                      onClick={() => onUpdateWatermark({ enabled: true, type: 'text' })}
                    >
                      文字
                    </button>
                    <button
                      type="button"
                      className={`mobile-chip-btn ${watermark.type === 'image' ? 'active' : ''}`}
                      disabled={!hasActivePhoto}
                      onClick={() => {
                        if (!watermark.imageCanvas) {
                          onUploadWatermarkImage();
                        } else {
                          onUpdateWatermark({ enabled: true, type: 'image' });
                        }
                      }}
                    >
                      圖片 Logo
                    </button>
                    <button
                      type="button"
                      className={`mobile-chip-btn ${watermark.layout === 'corner' ? 'active' : ''}`}
                      disabled={!hasActivePhoto || !watermark.enabled}
                      onClick={() => {
                        onUpdateWatermark({ layout: 'corner' });
                        if (wmDialParam === 'tileGap') setWmDialParam('opacity');
                      }}
                    >
                      角落定位
                    </button>
                    <button
                      type="button"
                      className={`mobile-chip-btn ${watermark.layout === 'tiled' ? 'active' : ''}`}
                      disabled={!hasActivePhoto || !watermark.enabled}
                      onClick={() => onUpdateWatermark({ layout: 'tiled' })}
                    >
                      滿版斜紋
                    </button>
                  </MobileHScroll>
                </div>

                {/* Watermark Row 2: Text input + font/color OR Logo upload */}
                {watermark.type === 'text' ? (
                  <div className="mobile-frame-inputs">
                    <input
                      type="text"
                      className="mobile-frame-input"
                      placeholder="@yourname"
                      value={watermark.text}
                      disabled={!hasActivePhoto || !watermark.enabled}
                      onChange={(e) => onUpdateWatermark({ text: e.target.value })}
                    />
                    <button
                      type="button"
                      className="mobile-chip-btn"
                      disabled={!hasActivePhoto || !watermark.enabled}
                      onClick={() => {
                        const order: WatermarkFont[] = ['sans', 'serif', 'mono'];
                        const next = order[(order.indexOf(watermark.font) + 1) % order.length];
                        onUpdateWatermark({ font: next });
                      }}
                    >
                      {watermark.font === 'serif' ? '襯線' : watermark.font === 'mono' ? '等寬' : '無襯線'}
                    </button>
                    <button
                      type="button"
                      className="mobile-chip-btn"
                      disabled={!hasActivePhoto || !watermark.enabled}
                      onClick={() => {
                        const order: WatermarkColor[] = ['white', 'black', 'gold'];
                        const next = order[(order.indexOf(watermark.color) + 1) % order.length];
                        onUpdateWatermark({ color: next });
                      }}
                    >
                      {watermark.color === 'black' ? '黑' : watermark.color === 'gold' ? '暖金' : '白'}
                    </button>
                  </div>
                ) : (
                  <div className="mobile-subbar">
                    <button
                      type="button"
                      className="mobile-chip-btn active"
                      disabled={!hasActivePhoto}
                      onClick={onUploadWatermarkImage}
                    >
                      ↑ {watermark.imageName ? `更換：${watermark.imageName}` : '上傳透明 PNG / WebP Logo'}
                    </button>
                    {watermark.imageCanvas && (
                      <button
                        type="button"
                        className="mobile-chip-btn"
                        onClick={() => onUpdateWatermark({ imageCanvas: null, imageName: '', type: 'text' })}
                      >
                        清除
                      </button>
                    )}
                  </div>
                )}

                {/* Watermark Row 3: Positions (corner) + Dial Param Switch */}
                <div className="mobile-subbar">
                  <MobileHScroll wrapClassName="flex-1" className="mobile-subbar-scroll" ariaLabel="浮水印位置與數值">
                    {watermark.layout === 'corner' &&
                      (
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
                          className={`mobile-chip-btn ${watermark.position === pos ? 'active' : ''}`}
                          disabled={!hasActivePhoto || !watermark.enabled}
                          onClick={() => onUpdateWatermark({ position: pos })}
                        >
                          {label}
                        </button>
                      ))}
                  </MobileHScroll>
                  <button
                    type="button"
                    className={`mobile-chip-btn ${wmDialParam === 'opacity' ? 'active' : ''}`}
                    disabled={!hasActivePhoto || !watermark.enabled}
                    onClick={() => setWmDialParam('opacity')}
                  >
                    透明
                  </button>
                  <button
                    type="button"
                    className={`mobile-chip-btn ${wmDialParam === 'scale' ? 'active' : ''}`}
                    disabled={!hasActivePhoto || !watermark.enabled}
                    onClick={() => setWmDialParam('scale')}
                  >
                    大小
                  </button>
                  {watermark.layout === 'tiled' && (
                    <button
                      type="button"
                      className={`mobile-chip-btn ${wmDialParam === 'tileGap' ? 'active' : ''}`}
                      disabled={!hasActivePhoto || !watermark.enabled}
                      onClick={() => setWmDialParam('tileGap')}
                    >
                      間距
                    </button>
                  )}
                </div>

                {/* Watermark Row 4: CameraDial */}
                <CameraDial
                  label={
                    wmDialParam === 'opacity'
                      ? '浮水印透明度'
                      : wmDialParam === 'scale'
                        ? '浮水印大小'
                        : '斜紋排列間距'
                  }
                  value={
                    wmDialParam === 'opacity'
                      ? watermark.opacity
                      : wmDialParam === 'scale'
                        ? watermark.scale
                        : watermark.tileGap
                  }
                  min={wmDialParam === 'tileGap' ? 20 : 10}
                  max={100}
                  defaultValue={wmDialParam === 'opacity' ? 65 : wmDialParam === 'scale' ? 38 : 50}
                  unit={wmDialParam === 'opacity' ? '%' : ''}
                  disabled={!hasActivePhoto || !watermark.enabled}
                  onChange={(v) => onUpdateWatermark({ [wmDialParam]: v })}
                  onDragStart={onDialDragStart}
                  onCommit={onDialCommit}
                />
              </>
            )}
          </div>
        )}
      </div>

      {/* ==================== Fixed Bottom 6-Tab Navigation Bar ==================== */}
      <nav className="mobile-bottom-nav nav-6-tabs" role="tablist" aria-label="手機版主功能切換列">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={mobileTab === item.id}
            className={`mobile-nav-btn ${mobileTab === item.id ? 'active' : ''}`}
            onClick={() => onSelectMobileTab(item.id)}
          >
            <span className="mobile-nav-icon" aria-hidden="true">
              <NavIcon id={item.id} />
            </span>
            <span className="mobile-nav-label">{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
