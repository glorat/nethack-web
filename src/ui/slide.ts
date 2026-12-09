import { walkEasing, walkFrames, type Walk } from "../port/walk";
import type { Shown } from "./shown";

/**
 * Slides `el`, placed at the map's top left a square in size, along a walk. Timed from when the walk began, on the page's
 * clock as the document's timeline is, so it doesn't wait a frame to start, and one shown late picks up where it has got to.
 */
export function slideAlong(el: HTMLElement, walk: Pick<Shown<Walk>, "path" | "ms" | "at" | "ease">): Animation {
  const slide = el.animate(walkFrames(walk.path), { duration: walk.ms, easing: walkEasing(walk), fill: "both" });
  slide.startTime = walk.at;
  return slide;
}
