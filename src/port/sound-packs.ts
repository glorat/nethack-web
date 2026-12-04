import type { FxEvent } from "./fx";
import { MODERN } from "./modern-sounds";

/**
 * One file to play, at a volume from 0 to 1; its path is the site's. Pitch scales the speed, 1 as recorded; pan is -1
 * left to 1 right. Sounds play one after another unless `together`, which starts with the one before.
 */
export interface Sound {
  file: string;
  volume: number;
  pitch?: number;
  pan?: number;
  together?: boolean;
}

/** A sound that loops for as long as the hero stays in a place. */
export interface Loop {
  file: string;
  volume: number;
}

export type SoundPackId = "none" | "nethack" | "modern";

/** What a pack can look up and remember while choosing. */
export interface SoundContext {
  /** The pack's files, as `<stem>` or `<stem>_<n>` without the extension; empty until they're known. */
  files: ReadonlySet<string>;
  /** In milliseconds. */
  now: number;
  random(): number;
  /** When each key last sounded, for packs that space sounds out. */
  last: Map<string, number>;
  /** Where the hero is, if known, for packs that place sounds around them. */
  hero: { x: number; y: number } | null;
}

export interface SoundPack {
  id: SoundPackId;
  /** As Settings lists it. */
  title: string;
  /** Where its files are, under the site; one with a files.json there lists them. */
  dir?: string;
  /** What to play for an event, one after another; null if it has no sound for it, so its fallback's plays. */
  sounds(event: FxEvent, context: SoundContext): Sound[] | null;
  /** What to play as a message is shown; null as for an event. */
  message?(text: string, context: SoundContext): Sound[] | null;
  /** The loop for a kind of place, as the place event names it. */
  loop?(place: string, context: SoundContext): Loop | null;
  /** Now and then, a distant sound that belongs to the place; asked once a turn. */
  accent?(place: string, context: SoundContext): Sound[];
  /** The pack that sounds whatever this one has nothing for. */
  fallback?: SoundPackId;
  /** Of its files, those to load ahead, as their site paths, so they sound on time the first time. */
  preload?(files: ReadonlySet<string>): string[];
}

const NETHACK_DIR = "sounds/nethack";

/** The squeaky boards' notes that NetHack has a sound for, as its sound effects name them after `squeak_`. */
const SQUEAKS = new Set(["A", "B_flat", "B", "C", "D_flat", "D", "E_flat", "E", "F", "F_sharp", "G", "G_sharp"]);

/** NetHack's own instrument sounds, by the General MIDI program the core gives each instrument; `notes` if one per note. */
const INSTRUMENTS: Record<number, { file: string; notes: boolean }> = {
  74: { file: "sound_Wooden_Flute", notes: true },
  76: { file: "sound_Magic_Flute", notes: true },
  70: { file: "sound_Tooled_Horn", notes: true },
  61: { file: "sound_Frost_Horn", notes: false },
  68: { file: "sound_Fire_Horn", notes: false },
  57: { file: "sound_Bugle", notes: true },
  47: { file: "sound_Wooden_Harp", notes: true },
  43: { file: "sound_Magic_Harp", notes: true },
  113: { file: "sound_Bell", notes: false },
  117: { file: "sound_Drum_Of_Earthquake", notes: false },
  118: { file: "sound_Leather_Drum", notes: false },
};

/** The notes the core packed into an int: up to ten, three bits each from the lowest, A as 1. */
export function unpackNotes(packed: number): string {
  let notes = "";
  for (let n = packed; n & 7; n >>>= 3) notes += "ABCDEFG"[(n & 7) - 1] ?? "";
  return notes;
}

const nethack = (stem: string, volume: number): Sound => ({ file: `${NETHACK_DIR}/${stem}.wav`, volume });

/** The sounds NetHack itself comes with: squeaky boards, gaining and losing a level, and its instruments. */
const NETHACK: SoundPack = {
  id: "nethack",
  title: "NetHack Sounds",
  sounds(event) {
    switch (event.kind) {
      case "sound_effect": {
        const note = event.name.startsWith("squeak_") ? event.name.slice("squeak_".length) : null;
        return note && SQUEAKS.has(note) ? [nethack(`se_${event.name}`, event.volume / 100)] : null;
      }
      case "sound_achievement":
        return event.name === "xplevelup" || event.name === "xpleveldown" ? [nethack(`sa2_${event.name}`, 1)] : null;
      case "sound_notes": {
        const instrument = INSTRUMENTS[event.instrument];
        if (!instrument) return null;
        if (!instrument.notes) return [nethack(instrument.file, event.volume / 100)];
        return [...unpackNotes(event.notes)].map((note) => nethack(`${instrument.file}_${note}`, event.volume / 100));
      }
      default:
        return null;
    }
  },
};

export const SOUND_PACKS: readonly SoundPack[] = [{ id: "none", title: "No Sounds", sounds: () => [] }, NETHACK, MODERN];

export function isSoundPackId(id: unknown): id is SoundPackId {
  return SOUND_PACKS.some((p) => p.id === id);
}

export function soundPack(id: SoundPackId): SoundPack {
  return SOUND_PACKS.find((p) => p.id === id) ?? SOUND_PACKS[0];
}

/** Chooses what to play from the chosen pack, or else its fallbacks in turn, keeping what each pack needs between sounds. */
export class SoundChooser {
  private readonly files = new Map<SoundPackId, ReadonlySet<string>>();
  private readonly last = new Map<SoundPackId, Map<string, number>>();

  constructor(
    private readonly clock: () => number = () => performance.now(),
    private readonly random: () => number = Math.random,
    private readonly hero: () => { x: number; y: number } | null = () => null,
  ) {}

  /** The files a pack has, from its files.json. */
  knowFiles(id: SoundPackId, names: string[]): void {
    this.files.set(id, new Set(names));
  }

  event(id: SoundPackId, event: FxEvent): Sound[] {
    return this.first(id, (pack, context) => pack.sounds(event, context));
  }

  message(id: SoundPackId, text: string): Sound[] {
    return this.first(id, (pack, context) => pack.message?.(text, context) ?? null);
  }

  loop(id: SoundPackId, place: string): Loop | null {
    const pack = soundPack(id);
    return pack.loop?.(place, this.context(pack)) ?? null;
  }

  /** A sound to try the volume with: gaining a level, which every pack with sounds has. */
  sample(id: SoundPackId): Sound[] {
    return this.event(id, { kind: "sound_achievement", turn: 0, achievement: 0, sa2: 0, value: 0, name: "xplevelup" });
  }

  accent(id: SoundPackId, place: string): Sound[] {
    const pack = soundPack(id);
    return pack.accent?.(place, this.context(pack)) ?? [];
  }

  private context(pack: SoundPack): SoundContext {
    let last = this.last.get(pack.id);
    if (!last) this.last.set(pack.id, (last = new Map()));
    return { files: this.files.get(pack.id) ?? new Set(), now: this.clock(), random: this.random, last, hero: this.hero() };
  }

  private first(id: SoundPackId, sounds: (pack: SoundPack, context: SoundContext) => Sound[] | null): Sound[] {
    for (let pack: SoundPack | undefined = soundPack(id); pack; pack = pack.fallback && soundPack(pack.fallback)) {
      const found = sounds(pack, this.context(pack));
      if (found) return found;
    }
    return [];
  }
}
