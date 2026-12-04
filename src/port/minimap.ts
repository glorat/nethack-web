import type { MapCell } from "../protocol";

/** The part of the map in view, in squares. */
export interface Viewport {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Whether any of the map is out of view. */
  overflows: boolean;
}

// what a square shows, broadly, as nhweb_glyph_kind() in the core sorts it: 0 is nothing to show
const WALL = 1,
  FLOOR = 2,
  CORRIDOR = 3,
  DOOR = 4,
  STAIRS = 5,
  WATER = 6,
  LAVA = 7;
const FEATURE = 8,
  TRAP = 9,
  OBJECT = 10,
  MONSTER = 11,
  PET = 12;
export const HERO = 13;

const COLORS: Record<number, string> = {
  [WALL]: "#7a7a7a",
  [FLOOR]: "#3a3a3a",
  [CORRIDOR]: "#4a4a4a",
  [DOOR]: "#b5852a",
  [STAIRS]: "#ff70ff",
  [WATER]: "#4a6fd8",
  [LAVA]: "#ff8040",
  [FEATURE]: "#f0e040",
  [TRAP]: "#b84ac0",
  [OBJECT]: "#2fb3b3",
  [MONSTER]: "#e5534b",
  [PET]: "#5cf05c",
  [HERO]: "#ffffff",
};

export interface Fill {
  x: number;
  y: number;
  color: string;
  /** Drawn last and larger, so it stands out. */
  hero?: true;
}

/** The minimap's squares, by what each shows, the hero last; a beam or explosion passing over one doesn't count. */
export function minimapFills(map: (MapCell | null)[]): Fill[] {
  const fills: Fill[] = [];
  let hero: Fill | null = null;
  for (const shown of map) {
    const cell = shown && (shown.under ?? shown);
    const color = cell?.kind && COLORS[cell.kind];
    if (!cell || !color) continue;
    if (cell.kind === HERO) hero = { x: cell.x, y: cell.y, color, hero: true };
    else fills.push({ x: cell.x, y: cell.y, color });
  }
  if (hero) fills.push(hero);
  return fills;
}
