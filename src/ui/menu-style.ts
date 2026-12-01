import type { MenuItem } from "../protocol";
import { textStyle } from "./colors";

const ATR_INVERSE = 7;

/** A heading's inverse (menu_headings' default) is drawn as a strong heading instead. */
export function headingStyle(item: MenuItem): Record<string, string> {
  return textStyle(item.color, item.attr === ATR_INVERSE ? 0 : item.attr);
}
