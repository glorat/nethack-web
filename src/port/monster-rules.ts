// The core's rules about each kind of monster that its monster table doesn't say, ported from the C function named
// beside each. The core's rules never change, as recorded games must replay the same, so these are ported once.

import { z } from "zod";
import { MONSTER_IDS, type MonsterId } from "./monster-ids";

/** A monster as the core's monster table has it, with the names the core's headers give its codes, less their prefixes. */
const MonsterSchema = z.object({
  /** Its `PM_` name, as names aren't unique: the human and the rat are both "wererat". */
  id: z.enum(MONSTER_IDS),
  name: z.string(),
  male: z.string().optional(),
  female: z.string().optional(),
  symbol: z.string(),
  class: z.string(),
  level: z.number(),
  speed: z.number(),
  ac: z.number(),
  mr: z.number(),
  alignment: z.number(),
  difficulty: z.number(),
  frequency: z.number(),
  /** `G_` flags, such as `NOCORPSE` or `UNIQ`. */
  generation: z.array(z.string()),
  /** Each as `[AT_ type, AD_ damage, dice, sides]`. */
  attacks: z.array(z.tuple([z.string(), z.string(), z.number(), z.number()])),
  weight: z.number(),
  nutrition: z.number(),
  sound: z.string(),
  size: z.string(),
  /** `MR_` resistances. */
  resists: z.array(z.string()),
  /** `MR_` resistances its corpse can give. */
  conveys: z.array(z.string()),
  /** `M1_`, `M2_` and `M3_` flags. */
  flags: z.array(z.string()),
});
export type Monster = z.infer<typeof MonsterSchema>;

/** `src/port/monsters.json`: the monster table of the core at commit `core`, each monster at its number in the core. */
const MonsterTableSchema = z
  .object({ core: z.string(), monsters: z.array(MonsterSchema) })
  .refine((t) => t.monsters.length === MONSTER_IDS.length && t.monsters.every((m, i) => m.id === MONSTER_IDS[i]), {
    message: "each monster must be at its number in the core, as monster-ids.ts has them",
  });
export type MonsterTable = z.infer<typeof MonsterTableSchema>;

/** `src/port/monsters.json`, checked against its schema. */
export const parseMonsterTable = (json: unknown): MonsterTable => MonsterTableSchema.parse(json);

/**
 * What eating a corpse can give: the `MR_` resistances, of which `ACID` and `STONE` last only a while; the core's
 * `TELEPORT`, `TELEPORT_CONTROL` and `TELEPAT`; or a point of Strength.
 */
export type Gift =
  | "FIRE"
  | "SLEEP"
  | "COLD"
  | "DISINT"
  | "ELEC"
  | "POISON"
  | "ACID"
  | "STONE"
  | "TELEPORT"
  | "TELEPORT_CONTROL"
  | "TELEPAT"
  | "STRENGTH";

const has = (m: Monster, flag: string) => m.flags.includes(flag);
const isId = (m: Monster, ...ids: MonsterId[]) => ids.includes(m.id);

// mondata.h and mondata.c
export const acidic = (m: Monster) => has(m, "ACID");
export const poisonous = (m: Monster) => has(m, "POIS");
export const isGiant = (m: Monster) => has(m, "GIANT");
export const isMinion = (m: Monster) => has(m, "MINION");
export const canTeleport = (m: Monster) => has(m, "TPORT");
export const controlTeleport = (m: Monster) => has(m, "TPORT_CNTRL");
export const telepathic = (m: Monster) => isId(m, "FLOATING_EYE", "MIND_FLAYER", "MASTER_MIND_FLAYER");
export const isRider = (m: Monster) => isId(m, "DEATH", "FAMINE", "PESTILENCE");
export const touchPetrifies = (m: Monster) => isId(m, "COCKATRICE", "CHICKATRICE");
export const fleshPetrifies = (m: Monster) => touchPetrifies(m) || isId(m, "MEDUSA");
export const uniqueCorpstat = (m: Monster) => m.generation.includes("UNIQ");
export const dmgtype = (m: Monster, damage: string) => m.attacks.some(([, ad]) => ad === damage);
export const attacktype = (m: Monster, type: string) => m.attacks.some(([at]) => at === type);

// eat.c
const nonrottingCorpse = (m: Monster) => isId(m, "LIZARD", "LICHEN", "ACID_BLOB") || isRider(m);

/** Whether killing it can leave something to eat: a corpse, or for the puddings and slime a glob (mon.c, make_corpse()). */
export const leavesCorpse = (m: Monster) =>
  !m.generation.includes("NOCORPSE") || isId(m, "GRAY_OOZE", "BROWN_PUDDING", "GREEN_SLIME", "BLACK_PUDDING");

/** intrinsic_possible() */
function intrinsicPossible(gift: Gift, m: Monster): boolean {
  switch (gift) {
    case "TELEPORT":
      return canTeleport(m);
    case "TELEPORT_CONTROL":
      return controlTeleport(m);
    case "TELEPAT":
      return telepathic(m);
    case "STRENGTH":
      return false;
    default:
      return m.conveys.includes(gift);
  }
}

const GIFTS: Gift[] = ["FIRE", "SLEEP", "COLD", "DISINT", "ELEC", "POISON", "ACID", "STONE", "TELEPORT", "TELEPORT_CONTROL", "TELEPAT"];

/** The chance that `level > rn2(n)`. */
const beats = (level: number, n: number) => Math.min(1, Math.max(0, level / n));

/** The chance should_givit() or temp_givit() gives a gift once corpse_intrinsic() has chosen it. */
function givitChance(gift: Gift, m: Monster): number {
  const given =
    gift === "POISON" && isId(m, "KILLER_BEE", "SCORPION")
      ? 0.25 * beats(m.level, 1) + 0.75 * beats(m.level, 15)
      : gift === "TELEPORT"
        ? beats(m.level, 10)
        : gift === "TELEPORT_CONTROL"
          ? beats(m.level, 12)
          : gift === "TELEPAT"
            ? beats(m.level, 1)
            : beats(m.level, 15);
  const temporary = gift === "STONE" ? beats(m.level, 6) : gift === "ACID" ? beats(m.level, 3) : 0;
  return 1 - (1 - given) * (1 - temporary);
}

/**
 * corpse_intrinsic() and givit(): the chance of each gift from one corpse, to a hero without it. One of the gifts the
 * monster can give is chosen evenly, then given by a roll on its level; a giant's Strength among them always comes,
 * and on its own comes half the time.
 */
export function corpseIntrinsics(m: Monster): Partial<Record<Gift, number>> {
  const possible = GIFTS.filter((g) => intrinsicPossible(g, m));
  const count = possible.length + (isGiant(m) ? 1 : 0);
  const chances: Partial<Record<Gift, number>> = {};
  if (isGiant(m)) chances.STRENGTH = count === 1 ? 0.5 : 1 / count;
  for (const g of possible) chances[g] = givitChance(g, m) / count;
  return chances;
}

/** What eating a monster does, as far as the monster decides it, and not the hero or the corpse's age. */
export interface Eating {
  /** What happens, each a sentence, in the order the core does them. */
  effects: string[];
  /** The chance of each gift, if the corpse gets its usual roll; less than corpseIntrinsics() if only sometimes. */
  gifts: Partial<Record<Gift, number>>;
}

const DOMESTIC: MonsterId[] = ["LITTLE_DOG", "DOG", "LARGE_DOG", "KITTEN", "HOUSECAT", "LARGE_CAT"];

/** cprefx(): as the hero starts eating. Cannibalism depends on the hero's race, so it isn't here. */
function cprefx(m: Monster): string[] {
  const effects: string[] = [];
  if (fleshPetrifies(m)) effects.push("Turns you to stone, unless you resist stoning.");
  if (DOMESTIC.includes(m.id)) effects.push("Makes you aggravate monsters for good, unless you're a Cave Dweller or an orc.");
  else if (m.id === "LIZARD") effects.push("Cures stoning.");
  else if (isRider(m)) effects.push("Kills you.");
  else {
    if (m.id === "GREEN_SLIME") effects.push("Starts turning you into green slime, unless you can't change form.");
    if (acidic(m)) effects.push("Cures stoning.");
  }
  return effects;
}

/** eatcorpse(): on the first bite, before the corpse's age. */
function eatcorpse(m: Monster): string[] {
  const effects: string[] = [];
  if (acidic(m)) effects.push("Burns you, unless you resist acid.");
  // the poison is only reached past the acid
  if (poisonous(m))
    effects.push(`${acidic(m) ? "If you resist acid, usually" : "Usually"} poisons you, costing Strength and hit points, unless you resist poison.`);
  if (nonrottingCorpse(m)) effects.push("Never rots.");
  return effects;
}

const MIMIC_TURNS: Partial<Record<MonsterId, number>> = { SMALL_MIMIC: 20, LARGE_MIMIC: 40, GIANT_MIMIC: 50 };

/** cpostfx(): once the corpse is eaten. `roll` is the share of the time the usual gifts are rolled for. */
function cpostfx(m: Monster): { effects: string[]; roll: number } {
  const effects: string[] = [];
  let roll = 0;
  switch (m.id) {
    case "WRAITH":
      effects.push("Raises your experience level by one.");
      break;
    case "HUMAN_WERERAT":
    case "HUMAN_WEREJACKAL":
    case "HUMAN_WEREWOLF":
      effects.push("Gives you lycanthropy.");
      break;
    case "NURSE":
      effects.push("Heals you fully and cures blindness.");
      roll = 1;
      break;
    case "STALKER":
      effects.push("Makes you invisible for a while, or for good and able to see invisible if you already are.");
      effects.push("Stuns you for 60 turns.");
      break;
    case "YELLOW_LIGHT":
    case "GIANT_BAT":
      effects.push("Stuns you for 60 turns.");
      break;
    case "BAT":
      effects.push("Stuns you for 30 turns.");
      break;
    case "SMALL_MIMIC":
    case "LARGE_MIMIC":
    case "GIANT_MIMIC":
      effects.push(`Makes you mimic a pile of gold, unable to move, for ${MIMIC_TURNS[m.id]} turns, unless you can't change form.`);
      break;
    case "QUANTUM_MECHANIC":
      effects.push("Makes you fast if you weren't fast by nature, or takes that speed away if you were.");
      break;
    case "LIZARD":
      effects.push("Cuts stun and confusion short.");
      roll = 1;
      break;
    case "CHAMELEON":
    case "DOPPELGANGER":
    case "SANDESTIN":
    case "GENETIC_ENGINEER":
      effects.push("Polymorphs you, unless you can't change form.");
      break;
    case "DISPLACER_BEAST":
      effects.push("Makes you displaced for a while.");
      break;
    case "DISENCHANTER":
      effects.push("Takes away one of your intrinsics at random.");
      break;
    case "DEATH":
    case "PESTILENCE":
    case "FAMINE":
      break;
    case "MIND_FLAYER":
    case "MASTER_MIND_FLAYER":
      effects.push("Raises Intelligence half the time instead of the usual gifts, until Intelligence is at its maximum.");
      roll = 0.5;
      break;
    default:
      roll = 1;
  }
  if (roll) {
    if (dmgtype(m, "STUN") || dmgtype(m, "HALU") || m.id === "VIOLET_FUNGUS") effects.push("Makes you hallucinate for 200 turns.");
    if (attacktype(m, "MAGC") || m.id === "NEWT") effects.push("May restore a little magical energy.");
  }
  return { effects, roll };
}

/** What eating the monster's corpse, or glob, does; null if it never leaves one. */
export function eating(m: Monster): Eating | null {
  if (!leavesCorpse(m)) return null;
  const after = cpostfx(m);
  const gifts: Partial<Record<Gift, number>> = {};
  if (after.roll) for (const [g, chance] of Object.entries(corpseIntrinsics(m))) gifts[g as Gift] = chance * after.roll;
  return { effects: [...eatcorpse(m), ...cprefx(m), ...after.effects], gifts };
}

/**
 * onscary(): whether its kind can be scared by Elbereth at all. Even one that can isn't when it's peaceful, blind, a
 * shopkeeper or a guard, or anywhere in Gehennom or the endgame. A minion's own alignment decides whether it's lawful;
 * this goes by its kind's.
 */
export const respectsElbereth = (m: Monster) =>
  !(m.symbol === "@" || uniqueCorpstat(m) || isRider(m) || m.id === "ANGEL" || m.id === "MINOTAUR" || (isMinion(m) && m.alignment > 0));
