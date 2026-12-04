import type { Loop, Sound } from "../port/sound-packs";

// Web Audio, not <audio>: an audio element asks for its file in ranges, which the service worker's kept whole copy
// doesn't answer as Safari wants, so it would stay silent offline
let context: AudioContext | null = null;
const decoded = new Map<string, Promise<AudioBuffer | null>>();
const ready = new Map<string, AudioBuffer>();

let buses: { effects: GainNode; ambience: GainNode } | null = null;
const volumes = { effects: 1, ambience: 1 };

function audio(): AudioContext {
  context ??= new AudioContext();
  // until the player first clicks or presses a key, a browser keeps it suspended
  if (context.state === "suspended") void context.resume().catch(() => {});
  return context;
}

/** Where effects and loops go, through their own volume. */
function bus(out: AudioContext, which: keyof typeof volumes): GainNode {
  if (!buses) {
    const make = (volume: number) => {
      const gain = out.createGain();
      gain.gain.value = volume;
      gain.connect(out.destination);
      return gain;
    };
    buses = { effects: make(volumes.effects), ambience: make(volumes.ambience) };
  }
  return buses[which];
}

/** Each channel's volume, from 0 to 1; a loop already playing follows at once. */
export function setVolumes(effects: number, ambience: number): void {
  volumes.effects = clamp(effects, 0, 1);
  volumes.ambience = clamp(ambience, 0, 1);
  if (!buses || !context) return;
  buses.effects.gain.setTargetAtTime(volumes.effects, context.currentTime, 0.05);
  buses.ambience.gain.setTargetAtTime(volumes.ambience, context.currentTime, 0.05);
}

/** Safari starts audio only within a gesture, and sounds come from the worker, outside one: call in one. */
export function wakeSounds(): void {
  const wake = () => void audio();
  wake();
  window.addEventListener("pointerdown", wake, { capture: true, once: true });
  window.addEventListener("keydown", wake, { capture: true, once: true });
}

function decode(audio: AudioContext, file: string): Promise<AudioBuffer | null> {
  return fetch(`${import.meta.env.BASE_URL}${file}`)
    .then((response) => (response.ok ? response.arrayBuffer() : null))
    .then((bytes) => (bytes ? audio.decodeAudioData(bytes) : null))
    .catch(() => null);
}

function load(audio: AudioContext, file: string): Promise<AudioBuffer | null> {
  let buffer = decoded.get(file);
  if (!buffer) {
    buffer = decode(audio, file);
    // a failure, offline say, is tried again next time
    void buffer.then((b) => (b ? ready.set(file, b) : decoded.delete(file)));
    decoded.set(file, buffer);
  }
  return buffer;
}

const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));

/** Plays sounds one straight after another, such as an instrument's notes, or together as each asks, at the channel's volume. A browser that won't play yet stays silent. */
export async function playSounds(sounds: Sound[], channel: keyof typeof volumes = "effects"): Promise<void> {
  if (!sounds.length) return;
  const out = audio();
  // a suspended context would queue every sound to play at once when it wakes
  if (out.state !== "running") return;
  // started at once when they're decoded, not after the page has redrawn for the same event, which awaiting would wait for;
  // behind any still loading, so they keep their order
  const known = sounds.map((s) => ready.get(s.file));
  if (known.every(Boolean) && !loading) start(out, sounds, known, channel);
  else {
    const before = queue;
    loading++;
    queue = (async () => {
      const buffers = await Promise.all(sounds.map((s) => load(out, s.file)));
      await before;
      start(out, sounds, buffers, channel);
    })().finally(() => loading--);
    await queue;
  }
}

let queue: Promise<void> = Promise.resolve();
let loading = 0;

function start(out: AudioContext, sounds: Sound[], buffers: (AudioBuffer | null | undefined)[], channel: keyof typeof volumes): void {
  let at = out.currentTime;
  let started = at;
  sounds.forEach((sound, i) => {
    const buffer = buffers[i];
    if (!buffer) return;
    const source = out.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = sound.pitch ?? 1;
    const gain = out.createGain();
    gain.gain.value = clamp(sound.volume, 0, 1);
    const pan = out.createStereoPanner();
    pan.pan.value = clamp(sound.pan ?? 0, -1, 1);
    source.connect(gain).connect(pan).connect(bus(out, channel));
    if (sound.together) at = started;
    source.start(at);
    started = at;
    at += buffer.duration / source.playbackRate.value;
  });
}

let playing: { file: string; source: AudioBufferSourceNode; gain: GainNode } | null = null;
let wanted: Loop | null = null;

function fadeOut(out: AudioContext, seconds: number): void {
  if (!playing) return;
  const { source, gain } = playing;
  gain.gain.cancelScheduledValues(out.currentTime);
  gain.gain.setValueAtTime(gain.gain.value, out.currentTime);
  gain.gain.linearRampToValueAtTime(0, out.currentTime + seconds);
  source.stop(out.currentTime + seconds);
  playing = null;
}

/** Crossfades to a loop over `fadeMs`, or fades out to silence with null; one asked for before the player's first gesture starts with it. */
export async function playLoop(loop: Loop | null, fadeMs: number): Promise<void> {
  wanted = loop;
  if (!loop && !playing) return;
  const out = audio();
  const seconds = fadeMs / 1000;
  if (loop && playing?.file === loop.file) {
    playing.gain.gain.linearRampToValueAtTime(clamp(loop.volume, 0, 1), out.currentTime + seconds);
    return;
  }
  fadeOut(out, seconds);
  if (!loop) return;
  // a loop is a minute or more of audio, so it isn't kept once it's no longer playing
  const buffer = await decode(out, loop.file);
  // another place came first while this one loaded
  if (wanted !== loop || !buffer) return;
  fadeOut(out, seconds);
  const source = out.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const gain = out.createGain();
  gain.gain.setValueAtTime(0, out.currentTime);
  gain.gain.linearRampToValueAtTime(clamp(loop.volume, 0, 1), out.currentTime + seconds);
  source.connect(gain).connect(bus(out, "ambience"));
  source.start();
  playing = { file: loop.file, source, gain };
}

/** Fetches and decodes files ahead of their first use, a few at a time. */
export async function preloadSounds(files: string[]): Promise<void> {
  const out = audio();
  const queue = [...files];
  const worker = async () => {
    for (let file = queue.shift(); file; file = queue.shift()) await load(out, file);
  };
  await Promise.all(Array.from({ length: 4 }, worker));
}

/** The files a pack lists in its files.json; none if it can't be had yet. */
export async function packFiles(dir: string): Promise<string[]> {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}${dir}/files.json`);
    return response.ok ? ((await response.json()) as string[]) : [];
  } catch {
    return [];
  }
}
