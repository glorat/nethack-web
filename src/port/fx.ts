/**
 * The core's events, as nethack/include/nhwebfx.h lists them: each event's fields and their kinds. A test checks this
 * matches the core's list, so change both together.
 */
export const FX_EVENTS = {
  /**
   * A to-hit roll against the creature at `x`, `y`: it hits when `roll` < `tohit`, or regardless when engulfed, so `hit`
   * is the outcome; `seen` if the hero attacked or could spot the defender. `ax`, `ay` is the attacker's square, 0 if not
   * known, and `ranged` a missile's.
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
  },
  /** The creature at `x`, `y` lost `amount` hit points; `seen` if the hero could spot it. */
  damage: { target: "mon", x: "coord", y: "coord", amount: "int", seen: "bool" },
  /** A monster died, after any life-saving; `seen` if the hero could spot it. */
  death: { mon: "mon", species: "species", x: "coord", y: "coord", seen: "bool" },
} as const;

/** `mon` is a monster's m_id, 0 for the hero, or -1 for none or not known; `species` a mons[] index. */
export type FxKind = "int" | "bool" | "mon" | "species" | "coord";

type Fields = typeof FX_EVENTS;
type Value<K> = K extends "bool" ? boolean : number;

/** One event, with the turn it happened on. */
export type FxEvent = {
  [N in keyof Fields]: { kind: N; turn: number } & { -readonly [F in keyof Fields[N]]: Value<Fields[N][F]> };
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

/** Decodes the core's batches by its own schema, skipping any event this front end doesn't know. */
export function fxDecoder(schemaText: string): (words: Int32Array) => FxEvent[] {
  const types = parseFxSchema(schemaText).map((e) => (e.name in FX_EVENTS ? e : null));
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
        events.push(event as FxEvent);
      }
      at += length;
    }
    return events;
  };
}
