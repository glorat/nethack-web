import type { FxEvent } from "./fx";

/** One file to play, at a volume from 0 to 1; its path is the site's. */
export interface Sound {
  file: string;
  volume: number;
}

export type SoundPackId = "none" | "nethack";

export interface SoundPack {
  id: SoundPackId;
  /** As the View menu lists it. */
  title: string;
  /** What to play for an event, one after another; none for an event it has no sound for. */
  sounds(event: FxEvent): Sound[];
  /** The pack that sounds whatever this one has nothing for. */
  fallback?: SoundPackId;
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
        return note && SQUEAKS.has(note) ? [nethack(`se_${event.name}`, event.volume / 100)] : [];
      }
      case "sound_achievement":
        return event.name === "xplevelup" || event.name === "xpleveldown" ? [nethack(`sa2_${event.name}`, 1)] : [];
      case "sound_notes": {
        const instrument = INSTRUMENTS[event.instrument];
        if (!instrument) return [];
        if (!instrument.notes) return [nethack(instrument.file, event.volume / 100)];
        return [...unpackNotes(event.notes)].map((note) => nethack(`${instrument.file}_${note}`, event.volume / 100));
      }
      default:
        return [];
    }
  },
};

export const SOUND_PACKS: readonly SoundPack[] = [{ id: "none", title: "No Sounds", sounds: () => [] }, NETHACK];

export function isSoundPackId(id: unknown): id is SoundPackId {
  return SOUND_PACKS.some((p) => p.id === id);
}

/** What the chosen pack plays for an event, or its fallback if it has nothing. */
export function soundsFor(id: SoundPackId, event: FxEvent): Sound[] {
  for (let pack = SOUND_PACKS.find((p) => p.id === id); pack; pack = SOUND_PACKS.find((p) => p.id === pack!.fallback)) {
    const sounds = pack.sounds(event);
    if (sounds.length) return sounds;
  }
  return [];
}
