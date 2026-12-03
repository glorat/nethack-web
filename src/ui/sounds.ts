import type { Sound } from "../port/sound-packs";

// Web Audio, not <audio>: an audio element asks for its file in ranges, which the service worker's kept whole copy
// doesn't answer as Safari wants, so it would stay silent offline
let context: AudioContext | null = null;
const decoded = new Map<string, Promise<AudioBuffer | null>>();

function load(audio: AudioContext, file: string): Promise<AudioBuffer | null> {
  let buffer = decoded.get(file);
  if (!buffer) {
    buffer = fetch(`${import.meta.env.BASE_URL}${file}`)
      .then((response) => (response.ok ? response.arrayBuffer() : null))
      .then((bytes) => (bytes ? audio.decodeAudioData(bytes) : null))
      .catch(() => null);
    // a failure, offline say, is tried again next time
    void buffer.then((b) => b ?? decoded.delete(file));
    decoded.set(file, buffer);
  }
  return buffer;
}

/** Plays sounds one straight after another, such as an instrument's notes. A browser that won't play yet stays silent. */
export async function playSounds(sounds: Sound[]): Promise<void> {
  if (!sounds.length) return;
  context ??= new AudioContext();
  const audio = context;
  // until the player first clicks or presses a key, a browser keeps it suspended
  if (audio.state === "suspended") void audio.resume().catch(() => {});
  const buffers = await Promise.all(sounds.map((s) => load(audio, s.file)));
  let at = audio.currentTime;
  sounds.forEach((sound, i) => {
    const buffer = buffers[i];
    if (!buffer) return;
    const source = audio.createBufferSource();
    source.buffer = buffer;
    const gain = audio.createGain();
    gain.gain.value = Math.max(0, Math.min(1, sound.volume));
    source.connect(gain).connect(audio.destination);
    source.start(at);
    at += buffer.duration;
  });
}
