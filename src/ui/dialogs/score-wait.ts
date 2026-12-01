/** How far along to show a wait expected to take `expectedMs`: steady until then, then ever slower, never quite done. */
export function waitShown(elapsedMs: number, expectedMs: number): number {
  if (elapsedMs < expectedMs) return (0.9 * elapsedMs) / expectedMs;
  return 0.9 + 0.09 * (1 - Math.exp(-(elapsedMs - expectedMs) / expectedMs));
}
