'use client';

import React, { useCallback, useMemo, useRef, useState } from 'react';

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

  const range = Math.max(step, max - min);
  const decimals = decimalsForStep(step);

  // Determine tick density and pixels-per-unit for natural one-thumb swipe ergonomics
  const { tickStep, tickSpacing, pxPerUnit, ticks } = useMemo(() => {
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
      tickStep: tStep,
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
    let next: number | null = null;
    const bigStep = e.shiftKey ? tickStep * 2 : step;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      next = quantize(value + bigStep, min, max, step);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      next = quantize(value - bigStep, min, max, step);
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
        <button
          type="button"
          className="camera-dial-reset"
          onClick={handleReset}
          disabled={disabled || isDefault}
          aria-label={`恢復${label}預設值`}
        >
          預設
        </button>

        <div className="camera-dial-main">
          <output className={`camera-dial-value ${!isDefault ? 'changed' : ''}`}>{formattedValue}</output>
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
            title="左右滑動微調，雙擊恢復預設值"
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
      </div>
    </div>
  );
}
