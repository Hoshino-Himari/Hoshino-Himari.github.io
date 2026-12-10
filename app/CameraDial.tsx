'use client';

import React, { useCallback, useMemo, useRef, useState } from 'react';
import { parseSliderNumberInput, sliderStepValue } from './slider-utils';

export type CameraDialProps = {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue: number;
  unit?: string;
  signed?: boolean;
  disabled?: boolean;
  onChange: (nextValue: number) => void;
  onDragStart?: () => void;
  onCommit?: () => void;
};

function decimalsForStep(step: number): number {
  const s = String(step);
  const dot = s.indexOf('.');
  return dot === -1 ? 0 : s.length - dot - 1;
}

function quantize(raw: number, min: number, max: number, step: number): number {
  const clamped = Math.max(min, Math.min(max, raw));
  const snapped = Math.round((clamped - min) / step) * step + min;
  const dec = decimalsForStep(step);
  const factor = Math.pow(10, dec);
  const rounded = Math.round(snapped * factor) / factor;
  return Math.max(min, Math.min(max, Object.is(rounded, -0) ? 0 : rounded));
}

export default function CameraDial({
  label,
  value,
  min,
  max,
  step = 1,
  defaultValue,
  unit = '',
  signed = false,
  disabled = false,
  onChange,
  onDragStart,
  onCommit,
}: CameraDialProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startValue: number;
    moved: boolean;
    changed: boolean;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  // Tap the value to type a number directly (mobile has no keyboard
  // arrows): Enter commits, Escape cancels, out-of-range input is clamped.
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(value));
  const [lastSyncedValue, setLastSyncedValue] = useState(value);
  if (value !== lastSyncedValue && !editing) {
    setLastSyncedValue(value);
    setDraft(String(value));
  }
  const inputRef = useRef<HTMLInputElement | null>(null);

  const commitDraft = useCallback(() => {
    const next = parseSliderNumberInput(draft, min, max, value, step);
    setDraft(String(next));
    setEditing(false);
    if (next !== value) {
      onChange(next);
      onCommit?.();
    }
  }, [draft, min, max, value, step, onChange, onCommit]);

  const range = Math.max(step, max - min);
  const decimals = decimalsForStep(step);

  // Determine tick density and pixels-per-unit for natural one-thumb swipe ergonomics
  const { tickSpacing, pxPerUnit, ticks } = useMemo(() => {
    let tStep = 1;
    let spacing = 7;

    if (range <= 12) {
      tStep = 1;
      spacing = 14;
    } else if (step < 1) {
      // Fine angle dial (e.g. -45..45 step 0.1): 1 tick per 1 degree, smooth 0.1 drag
      tStep = 1;
      spacing = 8;
    } else if (range <= 105) {
      // 0..100 or -50..50: 1 tick per 2 units (51 ticks)
      tStep = 2;
      spacing = 7;
    } else {
      // -100..100 (range 200): 1 tick per 4 units (51 ticks, ~175px per 100 units)
      tStep = 4;
      spacing = 7;
    }

    const list: { val: number; isMajor: boolean; isDefault: boolean }[] = [];
    const count = Math.round(range / tStep);
    for (let i = 0; i <= count; i += 1) {
      const v = Math.min(max, min + i * tStep);
      const isMajor = i === 0 || i === count || i % 5 === 0 || Math.abs(v - defaultValue) < 1e-6;
      const isDefault = Math.abs(v - defaultValue) < tStep * 0.5;
      list.push({ val: v, isMajor, isDefault });
    }

    return {
      tickSpacing: spacing,
      pxPerUnit: spacing / tStep,
      ticks: list,
    };
  }, [min, max, range, step, defaultValue]);

  const isDefault = Math.abs(value - defaultValue) < step * 0.5;

  const formattedValue = useMemo(() => {
    const fixed = decimals > 0 ? value.toFixed(decimals) : String(Math.round(value));
    const prefix = signed && value > 0 ? '+' : '';
    return `${prefix}${fixed}${unit}`;
  }, [value, decimals, signed, unit]);

  const handleReset = useCallback(() => {
    if (disabled || isDefault) return;
    onChange(defaultValue);
    onCommit?.();
  }, [disabled, isDefault, defaultValue, onChange, onCommit]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startValue: value,
      moved: false,
      changed: false,
    };
    setIsDragging(true);
    onDragStart?.();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId || disabled) return;
    const dx = e.clientX - d.startX;
    if (Math.abs(dx) > 2) d.moved = true;

    // Dragging ruler left (dx < 0) brings higher right-side ticks under the center needle -> increases value
    const rawNext = d.startValue - dx / pxPerUnit;
    const next = quantize(rawNext, min, max, step);
    if (Math.abs(next - value) >= step * 0.25) {
      d.changed = true;
      onChange(next);
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const didChange = d.changed;
    dragRef.current = null;
    setIsDragging(false);
    if (didChange) {
      onCommit?.();
    } else {
      // Still release any external dragging state (e.g. straightening grid overlay)
      onCommit?.();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    // Arrow keys: ±1 step; Shift+Arrow: ±10 steps (same as the desktop
    // SliderRow), Home/End: min/max, 0/Backspace: preset default.
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      next = sliderStepValue(value, 1, min, max, step, e.shiftKey);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      next = sliderStepValue(value, -1, min, max, step, e.shiftKey);
    } else if (e.key === 'Home') {
      next = min;
    } else if (e.key === 'End') {
      next = max;
    } else if (e.key === '0' || e.key === 'Backspace') {
      next = defaultValue;
    }
    if (next !== null && Math.abs(next - value) >= step * 0.25) {
      e.preventDefault();
      onChange(next);
      onCommit?.();
    }
  };

  // Offset so that the tick at `value` sits directly under the 50% center needle
  const offsetPx = -((value - min) * pxPerUnit);

  return (
    <div className={`camera-dial ${disabled ? 'is-disabled' : ''} ${isDragging ? 'is-dragging' : ''}`}>
      <div className="camera-dial-row">
        {editing ? (
          <input
            ref={inputRef}
            type="number"
            className="camera-dial-num-input"
            aria-label={`${label}數值，直接輸入`}
            title="直接輸入數值，按 Enter 確認、Esc 取消"
            min={min}
            max={max}
            step={step}
            value={draft}
            autoFocus
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitDraft}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitDraft();
              } else if (e.key === 'Escape') {
                setDraft(String(value));
                setEditing(false);
              }
            }}
          />
        ) : (
          <button
            type="button"
            className={`camera-dial-value ${!isDefault ? 'changed' : ''}`}
            title="點數字直接輸入數值"
            aria-label={`${label}目前 ${formattedValue}，點一下直接輸入`}
            disabled={disabled}
            onClick={() => {
              setDraft(String(value));
              setEditing(true);
            }}
          >
            {formattedValue}
          </button>
        )}

        <div className="camera-dial-main">
          <div
            ref={trackRef}
            className="camera-dial-track"
            role="slider"
            tabIndex={disabled ? -1 : 0}
            aria-label={label}
            aria-valuemin={min}
            aria-valuemax={max}
            aria-valuenow={value}
            aria-valuetext={formattedValue}
            aria-disabled={disabled}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishDrag}
            onPointerCancel={finishDrag}
            onDoubleClick={handleReset}
            onKeyDown={handleKeyDown}
            title="左右滑動微調，點數字直接輸入，方向鍵 ±1、Shift+方向鍵 ±10，雙擊恢復預設值"
          >
            <div
              className="camera-dial-ruler"
              style={{
                transform: `translate3d(${offsetPx}px, 0, 0)`,
              }}
            >
              {ticks.map((t, idx) => (
                <span
                  key={t.val}
                  className={`camera-dial-tick ${t.isMajor ? 'major' : 'minor'} ${t.isDefault ? 'is-default' : ''}`}
                  style={{ left: `${idx * tickSpacing}px` }}
                  aria-hidden="true"
                />
              ))}
            </div>
            <div className="camera-dial-needle" aria-hidden="true" />
          </div>
        </div>

        <button
          type="button"
          className="camera-dial-reset"
          onClick={handleReset}
          disabled={disabled || isDefault}
          aria-label={`恢復${label}預設值`}
        >
          預設
        </button>
      </div>
    </div>
  );
}
