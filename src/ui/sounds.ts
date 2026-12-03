import type { Sound } from "../port/sound-packs";

/** Plays sounds one after another, such as an instrument's notes. A browser that won't play yet stays silent. */
export function playSounds(sounds: Sound[]): void {
  const [first, ...rest] = sounds;
  if (!first) return;
  const audio = new Audio(`${import.meta.env.BASE_URL}${first.file}`);
  audio.volume = Math.max(0, Math.min(1, first.volume));
  if (rest.length) audio.addEventListener("ended", () => playSounds(rest), { once: true });
  // before the player first clicks or presses a key, a browser refuses to play anything
  audio.play().catch(() => {});
}
