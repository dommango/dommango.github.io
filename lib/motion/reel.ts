// Scroll maths for the pinned Travel reel: a tall container whose only child is
// position: sticky, so the page scrolls `height - viewportHeight` pixels while
// the stage stays on screen. That distance is the reel's timeline.

/**
 * Fraction (0..1) of the way the viewport has travelled through a reel
 * container, from `top` (its viewport-relative offset) and its `height`.
 * null when the container can't pin — nothing to scrub, so callers should keep
 * their manual controls.
 */
export function reelProgress(
  top: number,
  height: number,
  viewportHeight: number
): number | null {
  const travel = height - viewportHeight
  if (travel <= 0) return null
  return Math.min(1, Math.max(0, -top / travel))
}

/**
 * Share of the pin distance the last step holds on top of its own bin, so it
 * stays on screen for more than a wheel notch before the stage unpins.
 */
export const REEL_END_HOLD = 0.15

/**
 * Index 0..steps-1 for a 0..1 progress, so callers re-render once per step.
 * Steps are equal-width bins across the first `1 - REEL_END_HOLD` of progress;
 * the last step also takes the held remainder.
 */
export function progressStep(progress: number, steps: number): number {
  if (steps <= 1) return 0
  const index = Math.floor((progress / (1 - REEL_END_HOLD)) * steps)
  return Math.min(steps - 1, Math.max(0, index))
}
