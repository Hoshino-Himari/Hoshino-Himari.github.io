/**
 * Small shared helpers for UI motion.
 *
 * Every JS-driven animation (filter crossfade, slider reset, split-compare
 * hint, view transitions) checks prefersReducedMotion() first, so people who
 * turned on "Reduce motion" in their OS get instant changes — the same rule
 * the global CSS already applies to CSS transitions and keyframes.
 */

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** easeOutCubic: fast start, soft landing. t in 0..1. */
export function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

/** easeInOutCubic: symmetric acceleration / deceleration. t in 0..1. */
export function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

/**
 * Progress (0..1) of a time-based transition that started at `startedAt`
 * and lasts `durationMs`. Returns 1 when there is no running transition.
 */
export function transitionProgress(now: number, startedAt: number | null, durationMs: number): number {
  if (startedAt === null || durationMs <= 0) return 1;
  return Math.max(0, Math.min(1, (now - startedAt) / durationMs));
}

type ViewTransitionDocument = Document & {
  startViewTransition?: (cb: () => void) => unknown;
};

/**
 * Run a DOM-changing callback inside the View Transitions API when the
 * browser supports it (Chrome 111+, Safari 18+), so the old and new screens
 * crossfade. Elsewhere — or with reduced motion — the callback simply runs.
 * The callback must update the DOM synchronously (wrap React updates in
 * flushSync).
 */
export function withViewTransition(update: () => void): void {
  const doc = typeof document !== 'undefined' ? (document as ViewTransitionDocument) : null;
  if (!doc || typeof doc.startViewTransition !== 'function' || prefersReducedMotion()) {
    update();
    return;
  }
  doc.startViewTransition(update);
}
