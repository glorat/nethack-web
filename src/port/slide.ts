/** An ordinary step's slide, near enough done, as NetHack Animated's. */
export const STEP_MS = 130;

// the share of the way still to go that's left after a second, as NetHack Animated's camera: 63% closed every 0.13s
const COAST_LEFT = 0.0005;

/** The share of the way still to go that the view covers in `seconds`. */
export const coast = (seconds: number) => 1 - COAST_LEFT ** Math.max(0, seconds);
