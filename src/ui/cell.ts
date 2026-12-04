import type { MapCell } from "../protocol";
import { drawTile, type DrawableSheet } from "../tiles";
import { type AsciiCell, drawSymbol } from "./ascii";
import { drawMarks } from "./marks";

/** How the map draws its squares at the moment: as text, else from tiles, `width` by `height` each. */
export interface CellLook {
  symbols: AsciiCell | null;
  tiles: DrawableSheet | null;
  width: number;
  height: number;
  /** Whether tiles are shrunk to fit, which needs smoothing. */
  smooth: boolean;
  petMark: HTMLImageElement | null;
}

/** A square as the map shows it at (left, top); with tiles, `floor` false leaves out what's under the creature or object. */
export function drawCell(ctx: CanvasRenderingContext2D, look: CellLook, c: MapCell, left: number, top: number, floor = true): void {
  const { symbols, tiles, width: w, height: h } = look;
  if (symbols) {
    drawSymbol(ctx, symbols, c.symbol, c.color, left, top, c.customColor);
  } else if (tiles) {
    if (floor) drawTile(ctx, tiles, c.bgTile, left, top, w, h);
    drawTile(ctx, tiles, c.tile, left, top, w, h);
  }
  if (c.marks) drawMarks(ctx, c.marks, left, top, w, h, look.petMark);
}
