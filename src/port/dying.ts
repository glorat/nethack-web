import type { GameEvent, MapCell } from "../protocol";
import { COLNO } from "./state";

/** A monster seen to die, as its square looked just before: drawn over the map while it fades. */
export interface Dying {
  id: number;
  x: number;
  y: number;
  cell: MapCell;
}

/**
 * The monsters a batch of events shows dying, numbered on from `firstId`; `map` is the map before the batch. The core
 * sends its events at the start of a screen update, before that update's map changes, so a monster's square still
 * shows it when its death comes, unless a beam or explosion is passing over it.
 */
export function dyingFor(events: GameEvent[], map: (MapCell | null)[], firstId: number): Dying[] {
  const dying: Dying[] = [];
  let current = map;
  for (const event of events) {
    if (event.type === "map") {
      current = current.slice();
      for (const cell of event.cells) current[cell.y * COLNO + cell.x] = cell;
    } else if (event.type === "map_clear") {
      current = current.map(() => null);
    } else if (event.type === "fx") {
      for (const e of event.events) {
        if (e.kind !== "death" || !e.seen) continue;
        const shown = current[e.y * COLNO + e.x];
        const cell = shown?.under ?? shown;
        if (cell) dying.push({ id: firstId + dying.length, x: e.x, y: e.y, cell });
      }
    }
  }
  return dying;
}
