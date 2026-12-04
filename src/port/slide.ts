import type { MapCell } from "../protocol";
import { HERO } from "./minimap";

/** An ordinary step's slide, as NetHack Modern's. */
export const STEP_MS = 110;
// a step quicker than this after the last isn't slid at all
const MIN_STEP_MS = 30;
// the view glides only this many squares or fewer; further, as after a teleport, it jumps
const MAX_GLIDE_SQUARES = 2;

/** The square showing the hero, if one does; not while a beam or explosion is drawn over it. */
export function heroSquare(map: (MapCell | null)[]): { x: number; y: number } | null {
  const cell = map.find((c) => c?.kind === HERO);
  return cell ? { x: cell.x, y: cell.y } : null;
}

/** Where the hero stepped to, and from which way, if it moved to a square next to the one it was on. */
export function heroStep(before: (MapCell | null)[], after: (MapCell | null)[]): { x: number; y: number; dx: number; dy: number } | null {
  const from = heroSquare(before);
  const to = heroSquare(after);
  if (!from || !to) return null;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if ((!dx && !dy) || Math.abs(dx) > 1 || Math.abs(dy) > 1) return null;
  return { x: to.x, y: to.y, dx, dy };
}

/** How long a step slides: no longer than the time since the last, so quick steps keep up; 0 for none at all. */
export function stepMs(sinceLast: number): number {
  const ms = Math.min(STEP_MS, sinceLast);
  return ms < MIN_STEP_MS ? 0 : ms;
}

/** Whether the view moving by this many pixels, in squares of this size, glides rather than jumps. */
export function glides(dx: number, dy: number, width: number, height: number): boolean {
  return (dx || dy) !== 0 && Math.abs(dx) <= MAX_GLIDE_SQUARES * width && Math.abs(dy) <= MAX_GLIDE_SQUARES * height;
}

// the share of the way still to go that's left after a second, as NetHack Animated's camera: 63% closed every 0.13s
const COAST_LEFT = 0.0005;

/** The share of the way still to go that the view covers in `seconds`. */
export const coast = (seconds: number) => 1 - COAST_LEFT ** Math.max(0, seconds);
