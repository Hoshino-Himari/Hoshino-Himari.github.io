import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { parseSliderNumberInput, sliderStepValue, trackClickValue } from './slider-utils';

type SliderRowProps = {
  label: string;
  value: number;
  min: number;
  max: number;
  defaultVal: number;
  step?: number;
  disabled?: boolean;
  onChange: (value: number) => void;
  /** Called on the range input's pointer down/up (e.g. crop straighten grid). */
  onRangePointerDown?: () => void;
  onRangePointerUp?: () => void;
};

/**
 * One numeric slider row used by the darkroom inspector and the collage
 * inspector. The value is an editable number (click it and type), Arrow
 * keys move by one step, Shift+Arrow / PageUp / PageDown move by 10 steps,
 * and double-clicking the label restores the preset default — all of which
 * is stated in the label's tooltip and in the numeric input's tooltip, not
 * only in a footnote elsewhere on the page.
 *
 * Clicking the track no longer jumps the value straight to the click
 * position: a far click only moves 10 units toward it (see trackClickValue),
 * so a single click can never darken/brighten the photo by a large amount.
 */
export default function SliderRow({
  label,
  value,
  min,
  max,
  defaultVal,
  step = 1,
  disabled = false,
  onChange,
  onRangePointerDown,
  onRangePointerUp,
}: SliderRowProps) {
  const [draft, setDraft] = useState(String(value));
  const [editing, setEditing] = useState(false);
  // Keep the typed draft in sync with the external value without an
  // effect: adjust state during render (React docs pattern) when the
  // value changes from outside while the user is not typing.
  const [lastSyncedValue, setLastSyncedValue] = useState(value);
  if (value !== lastSyncedValue && !editing) {
    setLastSyncedValue(value);
    setDraft(String(value));
  }
  const inputRef = useRef<HTMLInputElement>(null);
  const isChanged = value !== defaultVal;

  const commitDraft = () => {
    const next = parseSliderNumberInput(draft, min, max, value, step);
    setDraft(String(next));
    setEditing(false);
    if (next !== value) onChange(next);
  };

  const handleRangeKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    let next: number | null = null;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      next = sliderStepValue(value, 1, min, max, step, e.shiftKey);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      next = sliderStepValue(value, -1, min, max, step, e.shiftKey);
    } else if (e.key === 'PageUp') {
      next = sliderStepValue(value, 1, min, max, step, true);
    } else if (e.key === 'PageDown') {
      next = sliderStepValue(value, -1, min, max, step, true);
    } else if (e.key === 'Home') {
      next = min;
    } else if (e.key === 'End') {
      next = max;
    }
    if (next !== null) {
      e.preventDefault();
      if (next !== value) onChange(next);
    }
  };

  const handleTrackPointerDown = (e: PointerEvent<HTMLInputElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const fraction = (e.clientX - rect.left) / rect.width;
    const next = trackClickValue(value, min, max, fraction, step);
    if (next !== value) {
      // A far click only moves 10 units toward the click position; stop the
      // browser's native jump-to-click-position so the value stays predictable.
      const nativeTarget = min + Math.max(0, Math.min(1, fraction)) * (max - min);
      if (Math.abs(nativeTarget - value) > 10) {
        e.preventDefault();
        onChange(next);
        e.currentTarget.focus();
      }
    }
  };

  return (
    <div className="slider-row">
      <div className="slider-row-head">
        <span
          onDoubleClick={() => {
            if (!disabled && defaultVal !== value) onChange(defaultVal);
          }}
          title="雙擊名稱恢復預設值 · 點右側數字可直接輸入 · 方向鍵 ±1，Shift+方向鍵 ±10"
        >
          {label}
        </span>
        <input
          ref={inputRef}
          type="number"
          className={`slider-num-input ${isChanged ? 'changed' : ''}`}
          aria-label={`${label}數值，直接輸入`}
          title="點一下直接輸入數值，按 Enter 確認"
          min={min}
          max={max}
          step={step}
          value={draft}
          disabled={disabled}
          onFocus={() => setEditing(true)}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitDraft}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitDraft();
              inputRef.current?.blur();
            } else if (e.key === 'Escape') {
              setDraft(String(value));
              setEditing(false);
              inputRef.current?.blur();
            }
          }}
        />
      </div>
      <input
        type="range"
        className="slider-input"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={label}
        title="拖曳調整 · 方向鍵 ±1，Shift+方向鍵 ±10 · 點軌道只會小幅移動，雙擊名稱恢復預設"
        onChange={(e) => onChange(Number(e.target.value))}
        onKeyDown={handleRangeKeyDown}
        onPointerDown={(e) => {
          onRangePointerDown?.();
          handleTrackPointerDown(e);
        }}
        onPointerUp={() => onRangePointerUp?.()}
        onPointerCancel={() => onRangePointerUp?.()}
      />
    </div>
  );
}
