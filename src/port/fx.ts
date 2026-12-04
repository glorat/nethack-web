/**
 * The core's events, as nethack/include/nhwebfx.h lists them: each event's fields and their kinds. A test checks this
 * matches the core's list, so change both together.
 */
export const FX_EVENTS = {
  /**
   * A to-hit roll against the creature at `x`, `y`: it hits when `roll` < `tohit`, or regardless when engulfed, so `hit`
   * is the outcome; `seen` if the hero attacked or could spot the defender. `ax`, `ay` is the attacker's square, 0 if not
   * known, and `ranged` a missile's. `weapon` is the weapon or missile's object type, 0 for none; `skill` its weapon
   * skill (negative for ammunition and missiles) and `wclass` its class's symbol, as a character code; `bare` if the
   * hero, unpolymorphed, struck with no weapon.
   */
  attack: {
    attacker: "mon",
    defender: "mon",
    x: "coord",
    y: "coord",
    roll: "int",
    sides: "int",
    tohit: "int",
    hit: "bool",
    seen: "bool",
    ax: "coord",
    ay: "coord",
    ranged: "bool",
    weapon: "int",
    skill: "int",
    wclass: "int",
    bare: "bool",
  },
  /** The creature at `x`, `y` lost `amount` hit points, of damage type `adtyp` (0 if plain); `seen` if the hero could spot it. */
  damage: { target: "mon", x: "coord", y: "coord", amount: "int", seen: "bool", adtyp: "int" },
  /** A monster died, after any life-saving; `mclass` is its class's symbol as a character code, and `size` its size. */
  death: { mon: "mon", species: "species", x: "coord", y: "coord", seen: "bool", mclass: "int", size: "int" },
  /** A weapon's special effect of damage type `adtyp` landed on the creature at `x`, `y`, unresisted. */
  weapon_effect: { target: "mon", x: "coord", y: "coord", adtyp: "int", seen: "bool" },
  /** The creature at `x`, `y` threw or fired `weapon` (as for attack), from a launcher of skill `launcher`, 0 by hand. */
  launch: { thrower: "mon", x: "coord", y: "coord", weapon: "int", skill: "int", wclass: "int", launcher: "int", weight: "int", seen: "bool" },
  /**
   * The hero (`mon` 0) or a monster went from `fx`, `fy` to `x`, `y` on the level, by a step or any other way, such as a
   * teleport; `seen` if the hero could spot it. Each step of a run or travel is its own event.
   */
  move: { mon: "mon", fx: "coord", fy: "coord", x: "coord", y: "coord", seen: "bool" },
  /** One of the core's sound effects, `effect` by number, at `volume` out of 100. */
  sound_effect: { effect: "int", volume: "int" },
  /** An achievement's sound: an achievement of the hero's, or `sa2` by number with `value`, a level gained or lost. */
  sound_achievement: { achievement: "int", sa2: "int", value: "int" },
  /** The hero played `notes`, up to ten, 3 bits each from the lowest with A as 1, on a General MIDI `instrument`. */
  sound_notes: { instrument: "int", notes: "int", volume: "int" },
} as const;

/** `mon` is a monster's m_id, 0 for the hero, or -1 for none or not known; `species` a mons[] index. */
export type FxKind = "int" | "bool" | "mon" | "species" | "coord";

type Fields = typeof FX_EVENTS;
type Value<K> = K extends "bool" ? boolean : number;

/** What the decoder adds: the name of a sound effect or `sa2`, "" for a number the core doesn't name. */
interface Named {
  sound_effect: { name: string };
  sound_achievement: { name: string };
}

/** One event, with the turn it happened on. */
export type FxEvent = {
  [N in keyof Fields]: { kind: N; turn: number } & { -readonly [F in keyof Fields[N]]: Value<Fields[N][F]> } & (N extends keyof Named ? Named[N] : unknown);
}[keyof Fields];

export interface FxSchemaEvent {
  name: string;
  fields: { name: string; kind: string }[];
}

/** `nhweb_fx_schema()`'s text: one line per event type, from type 1, of its name then each field's `name:kind`. */
export function parseFxSchema(text: string): FxSchemaEvent[] {
  return text
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [name, ...fields] = line.split(" ");
      return {
        name,
        fields: fields.map((f) => {
          const [field, kind] = f.split(":");
          return { name: field, kind };
        }),
      };
    });
}

// each record: type, its length in ints, the turn, then its fields
const HEADER = 3;

/**
 * Decodes the core's batches by its own schema, skipping any event this front end doesn't know. `soundNames` is
 * `nhweb_sound_names()`'s text: the sound effects' names from number 1, then a line of the `sa2` numbers'.
 */
export function fxDecoder(schemaText: string, soundNames: string): (words: Int32Array) => FxEvent[] {
  const types = parseFxSchema(schemaText).map((e) => (e.name in FX_EVENTS ? e : null));
  const [effects, sa2s] = soundNames.split("\n").map((line) => line.split(" "));
  const named = (list: string[] | undefined, n: number) => (n >= 1 && list?.[n - 1]) || "";
  return (words) => {
    const events: FxEvent[] = [];
    for (let at = 0; at < words.length; ) {
      const [type, length, turn] = [words[at], words[at + 1], words[at + 2]];
      const schema = types[type - 1];
      if (schema === undefined || length < HEADER) throw new Error(`bad event record at ${at}: type ${type}, length ${length}`);
      if (schema) {
        if (length !== HEADER + schema.fields.length) throw new Error(`${schema.name} event of length ${length}`);
        const event: Record<string, unknown> = { kind: schema.name, turn };
        schema.fields.forEach((f, i) => {
          const value = words[at + HEADER + i];
          event[f.name] = f.kind === "bool" ? value !== 0 : value;
        });
        if (schema.name === "sound_effect") event.name = named(effects, event.effect as number);
        if (schema.name === "sound_achievement") event.name = named(sa2s, event.sa2 as number);
        events.push(event as FxEvent);
      }
      at += length;
    }
    return events;
  };
}
