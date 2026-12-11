import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { clampSliderValue, formatSliderBubble, sliderStepValue, trackClickValue } from './slider-utils';
import { easeOutCubic, prefersReducedMotion } from './motion-utils';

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

/** How long the double-click "slide back to default" animation runs. */
const RESET_ANIM_MS = 220;

/**
 * One numeric slider row used by the darkroom inspector and the collage
 * inspector.
 *
 * The value is shown in a floating bubble above the thumb while the slider
 * is being dragged, hovered (mouse) or focused with the keyboard, instead of
 * a permanent number box beside the label. Arrow keys move by one step,
 * Shift+Arrow / PageUp / PageDown move by 10 steps, and double-clicking the
 * label slides the value back to the preset default.
 *
 * Clicking the track does not jump the value straight to the click
 * position: a far click only moves 10 units toward it (see trackClickValue),
 * so a single click can never darken/brighten the photo by a large amount.
 *
 * While dragging, crossing the default value gives a tiny haptic tick on
 * devices that support navigator.vibrate (Android Chrome; iOS Safari has no
 * vibrate API, so it is simply skipped there).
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
  const [dragging, setDragging] = useState(false);
  const isChanged = value !== defaultVal;
  const resetRafRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (resetRafRef.current !== null) window.cancelAnimationFrame(resetRafRef.current);
    },
    [],
  );

  // Safety net: if the pointer is released outside the input (some browsers
  // do not route pointerup back to a range input), still hide the bubble.
  useEffect(() => {
    if (!dragging) return;
    const stop = () => setDragging(false);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    return () => {
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
  }, [dragging]);

  const cancelResetAnim = () => {
    if (resetRafRef.current !== null) {
      window.cancelAnimationFrame(resetRafRef.current);
      resetRafRef.current = null;
    }
  };

  const emit = (next: number) => {
    const prev = value;
    // Haptic tick when a drag crosses (or lands on) the default value.
    if (dragging && prev !== defaultVal && (prev - defaultVal) * (next - defaultVal) <= 0) {
      navigator.vibrate?.(8);
    }
    onChange(next);
  };

  const animateToDefault = () => {
    if (disabled || defaultVal === value) return;
    cancelResetAnim();
    if (prefersReducedMotion()) {
      onChange(defaultVal);
      return;
    }
    const from = value;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / RESET_ANIM_MS);
      const eased = easeOutCubic(t);
      const next = t >= 1 ? defaultVal : clampSliderValue(from + (defaultVal - from) * eased, min, max, step);
      onChange(next);
      if (t < 1) {
        resetRafRef.current = window.requestAnimationFrame(tick);
      } else {
        resetRafRef.current = null;
      }
    };
    resetRafRef.current = window.requestAnimationFrame(tick);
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
      cancelResetAnim();
      if (next !== value) emit(next);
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
        emit(next);
        e.currentTarget.focus();
      }
    }
  };

  const endDrag = () => {
    setDragging(false);
    onRangePointerUp?.();
  };

  const fraction = max > min ? (Math.max(min, Math.min(max, value)) - min) / (max - min) : 0;
  const bubbleText = formatSliderBubble(value, min, step);

  return (
    <div className={`slider-row ${disabled ? 'is-disabled' : ''}`}>
      <div className="slider-row-head">
        <span
          className={isChanged ? 'changed' : undefined}
          onDoubleClick={animateToDefault}
          title={`目前 ${bubbleText} · 雙擊名稱恢復預設值 · 方向鍵 ±1，Shift+方向鍵 ±10`}
        >
          {label}
          {isChanged && <i className="slider-changed-dot" aria-hidden="true" />}
        </span>
      </div>
      <div
        className={`slider-track-wrap ${dragging ? 'dragging' : ''}`}
        style={{ '--p': fraction } as CSSProperties}
      >
        <input
          type="range"
          className="slider-input"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          aria-label={label}
          aria-valuetext={bubbleText}
          title="拖曳調整 · 方向鍵 ±1，Shift+方向鍵 ±10 · 點軌道只會小幅移動，雙擊名稱恢復預設"
          onChange={(e) => {
            cancelResetAnim();
            emit(Number(e.target.value));
          }}
          onKeyDown={handleRangeKeyDown}
          onPointerDown={(e) => {
            cancelResetAnim();
            setDragging(true);
            onRangePointerDown?.();
            handleTrackPointerDown(e);
          }}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onBlur={() => setDragging(false)}
        />
        <output className={`slider-bubble ${isChanged ? 'changed' : ''}`} aria-hidden="true">
          {bubbleText}
        </output>
      </div>
    </div>
  );
}
