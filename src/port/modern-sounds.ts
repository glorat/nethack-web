import type { FxEvent } from "./fx";
import type { Loop, Sound, SoundContext, SoundPack } from "./sound-packs";

// The choices here follow NetHack Modern's own sound library (sound/miniaudio/masound.c), at the commit
// scripts/build-modern-sounds.sh fetches.

const DIR = "sounds/modern";
/** Modern plays everything at 0.8 of full volume, and its ambience at 0.6 of that. */
const MASTER = 0.8;
const AMBIENCE = 0.6;
/** The key under which the last core sound effect is remembered: a message at the same moment leaves it alone. */
const CORE_EFFECT = "core effect";

const between = (context: SoundContext, low: number, high: number) => low + (high - low) * context.random();

/** One of a sound's variants, `<name>_1` to `<name>_<n>`: null if it has none, nothing if it started under 35ms ago. */
function play(context: SoundContext, name: string, volume: number, pitch = 1, pan = 0): Sound[] | null {
  let variants = 0;
  while (context.files.has(`${name}_${variants + 1}`)) variants++;
  if (!variants) return null;
  if (context.now - (context.last.get(name) ?? -Infinity) < 35) return [];
  context.last.set(name, context.now);
  const variant = 1 + Math.floor(context.random() * variants);
  return [{ file: `${DIR}/${name}_${variant}.m4a`, volume: Math.min(1, volume) * MASTER, pitch, pan }];
}

/** A message pattern as the core's pmatchi reads it: the whole message, `*` any run of characters, `?` any one, any case. */
function glob(pattern: string): RegExp {
  const source = [...pattern].map((c) => (c === "*" ? "[\\s\\S]*" : c === "?" ? "[\\s\\S]" : c.replace(/[.+^${}()|[\]\\]/g, "\\$&"))).join("");
  return new RegExp(`^${source}$`, "i");
}

/** The first pattern a message matches plays its sound: pattern, sound, volume, pitch. */
const MESSAGES: [string, string, number, number][] = [
  // death
  ["You die*", "msg_death", 0.9, 1.0],
  ["You turn to stone*", "msg_death", 0.9, 1.0],
  ["You have turned to stone*", "msg_death", 0.9, 1.0],
  ["You are a statue*", "msg_death", 0.9, 1.0],
  ["You suffocate*", "msg_death", 0.9, 1.0],
  ["Your last thought fades away*", "msg_death", 0.9, 1.0],
  ["You have become a green slime*", "msg_death", 0.9, 1.0],
  // near death
  ["*wailing of the Banshee*", "msg_neardeath", 0.9, 1.0],
  ["*howling of the CwnAnnwn*", "msg_neardeath", 0.9, 1.0],
  ["*all your powers will be lost*", "msg_neardeath", 0.9, 1.0],
  ["*your life force is running out*", "msg_neardeath", 0.9, 1.0],
  ["* is about to die*", "msg_neardeath", 0.9, 1.0],
  ["You are at Death's door*", "msg_neardeath", 0.9, 1.0],
  // stoning: harsher each stage
  ["You are slowing down*", "msg_stoning", 0.75, 1.1],
  ["Your limbs are stiffening*", "msg_stoning", 0.85, 0.95],
  ["Your limbs have turned to stone*", "msg_stoning", 0.95, 0.8],
  // sliming: thicker each stage
  ["You don't feel very well*", "msg_sliming", 0.7, 1.15],
  ["You suck in some slime*", "msg_sliming", 0.75, 1.1],
  ["You are turning a little green*", "msg_sliming", 0.75, 1.05],
  ["Your limbs are getting oozy*", "msg_sliming", 0.8, 0.95],
  ["Your skin begins to peel away*", "msg_sliming", 0.85, 0.88],
  ["You are turning into *", "msg_sliming", 0.9, 0.8],
  // strangulation and suffocation
  ["It constricts your throat*", "msg_choke", 0.85, 1.0],
  ["You find it hard to breathe*", "msg_choke", 0.8, 1.05],
  ["Your * is becoming constricted*", "msg_choke", 0.85, 1.0],
  ["You're gasping for air*", "msg_choke", 0.85, 0.95],
  ["Your blood is having trouble*", "msg_choke", 0.9, 0.9],
  ["You can no longer breathe*", "msg_choke", 0.9, 0.88],
  ["The pressure on your * increases*", "msg_choke", 0.9, 0.85],
  ["You're turning blue*", "msg_choke", 0.95, 0.82],
  ["Your consciousness is fading*", "msg_choke", 0.95, 0.78],
  // illness and recovery
  ["You feel deathly sick*", "msg_sick", 0.85, 1.0],
  ["You feel even worse*", "msg_sick", 0.85, 0.92],
  ["You feel much worse*", "msg_sick", 0.9, 0.85],
  ["What a relief*", "use_unihorn", 0.7, 1.0],
  ["You feel somewhat better*", "use_unihorn", 0.6, 1.0],
  ["You regain consciousness*", "use_unihorn", 0.6, 0.9],
  // vomiting
  ["You are feeling mildly nauseated*", "msg_queasy", 0.6, 1.1],
  ["You feel slightly confused*", "msg_queasy", 0.65, 1.0],
  ["You can't seem to think straight*", "msg_queasy", 0.7, 0.92],
  ["You feel incredibly sick*", "msg_queasy", 0.75, 0.85],
  ["You suddenly vomit*", "msg_vomit", 0.85, 1.0],
  // mind flayers
  ["You sense a faint wave of psychic energy*", "msg_psychic", 0.5, 1.1],
  ["A wave of psychic energy pours over you*", "msg_psychic", 0.85, 0.9],
  ["It locks on to your *", "msg_psychic", 0.8, 0.8],
  ["* tentacles suck you*", "msg_brain", 0.85, 1.0],
  ["Your brain is eaten*", "msg_brain", 0.95, 0.85],
  ["Your helmet blocks the attack*", "msg_ping", 0.6, 1.0],
  ["You don't seem harmed*", "msg_ping", 0.6, 1.0],
  // theft, whips, grabs
  ["* stole *", "msg_steal", 0.8, 1.0],
  ["* snatches *", "msg_steal", 0.8, 1.05],
  ["* yanks * from your *", "wpn_whip_hit", 0.8, 1.0],
  ["* yanks * to the *", "wpn_whip_hit", 0.8, 1.0],
  ["* wraps around * you're wielding*", "wpn_whip_hit", 0.75, 0.9],
  ["* flicks a bullwhip towards your *", "wpn_whip_swing", 0.75, 1.0],
  ["*swings itself around you*", "msg_grab", 0.85, 1.0],
  ["*grabs you*", "msg_grab", 0.8, 1.05],
  // pets, omens, the Wizard
  ["You have a sad feeling for a moment*", "msg_sad", 0.8, 1.0],
  ["* drowns.*", "se_water_splash_in", 0.6, 0.9],
  ["You feel a malignant aura surround*", "se_unholy_glow", 0.8, 1.0],
  ["You feel vaguely nervous*", "se_unholy_glow", 0.7, 0.85],
  ["You notice a black glow surrounding you*", "se_unholy_glow", 0.8, 0.8],
  // skills and spells
  ["You feel more confident in your *skills*", "msg_skill", 0.75, 1.0],
  ["You are now more skilled in *", "msg_skill", 0.75, 1.1],
  ["You are now most skilled in *", "msg_skill", 0.8, 1.2],
  ["You fail to cast the spell correctly*", "msg_fizzle", 0.7, 1.0],
  ["You don't have enough energy to cast*", "msg_fizzle", 0.6, 0.85],
  // knights
  ["You caitiff*", "se_god_angry", 0.5, 1.2],
  ["You joust *", "wpn_pierce_hit", 0.9, 0.8],
  // shops and vaults, overheard
  ["You hear someone counting money*", "pickup_coin", 0.45, 0.9],
  ["You hear Ebenezer Scrooge*", "pickup_coin", 0.45, 0.9],
  ["You hear the quarterback calling the play*", "pickup_coin", 0.45, 0.9],
  ["You hear the chime of a cash register*", "se_shop_pay", 0.35, 1.0],
  ["You hear Neiman and Marcus arguing*", "se_shop_pay", 0.35, 1.0],
  ["You hear someone cursing shoplifters*", "se_grunt", 0.4, 0.9],
  ["You hear the footsteps of a guard on patrol*", "msg_guard", 0.5, 1.0],
  // other events
  ["You feel a strange vibration *", "msg_vibrate", 0.8, 1.0],
  ["You wrest one last charge*", "wpn_layer_shock", 0.8, 0.9],
  ["You try to move the boulder*", "msg_boulder", 0.55, 1.0],
  ["* tries to move the boulder*", "msg_boulder", 0.45, 1.0],
  // the game's own onomatopoeia
  ["Boing!*", "msg_boing", 0.8, 1.0],
  // a vampire's bat, wolf or fog form destroyed: it rises as itself
  ["* and rises as *", "vampire_rise", 0.8, 1.0],
  ["Splat!*", "msg_splat", 0.8, 1.0],
  ["Splash!*", "se_water_splash_in", 0.6, 1.1],
  ["Plop!*", "se_dip_potion", 0.7, 0.9],
  ["Crash!  The ceiling*", "scroll_earth", 0.9, 1.0],
  ["Crash!  *secret*", "se_kick_door_it_crashes_open", 0.9, 1.0],
  ["Crash!*", "msg_glass", 0.8, 1.0],
  ["Whang!*", "trap_bear", 0.7, 1.1],
  ["Clang!*", "trap_bear", 0.7, 1.2],
  ["Whap!*", "se_force_bash", 0.7, 1.1],
  ["Flapp!*", "se_force_bash", 0.6, 1.2],
  ["Clink!*", "pickup_coin", 0.7, 1.1],
  ["Clonk!*", "wpn_blunt_wood_hit", 0.7, 1.0],
  ["THUD!*", "se_force_bash", 0.9, 0.85],
  ["Thump!*", "se_force_bash", 0.8, 1.0],
  ["Thwwpingg!*", "msg_coins_fly", 0.8, 1.0],
  ["Ouch!*", "hurt", 0.7, 1.0],
  ["*.  Ouch!*", "hurt", 0.7, 1.0],
  ["Snap!*", "wpn_whip_hit", 0.7, 1.0],
  ["You feel perceptive!", "msg_intrinsic_gain", 0.75, 1.0],
  ["You feel warm!", "msg_intrinsic_gain", 0.75, 1.0],
  ["You feel full of hot air*", "msg_intrinsic_gain", 0.75, 1.0],
  ["You feel very firm*", "msg_intrinsic_gain", 0.75, 1.0],
  ["You feel totally together*", "msg_intrinsic_gain", 0.75, 1.0],
  ["You feel cool!", "msg_intrinsic_gain", 0.75, 1.0],
  ["You feel a momentary chill*", "msg_intrinsic_gain", 0.75, 1.0],
  ["You be chillin'*", "msg_intrinsic_gain", 0.75, 1.0],
  ["You feel healthy*", "msg_intrinsic_gain", 0.75, 1.0],
  ["You feel hardy!", "msg_intrinsic_gain", 0.75, 1.0],
  ["You feel especially healthy*", "msg_intrinsic_gain", 0.75, 1.0],
  ["Your vision becomes clear*", "msg_intrinsic_gain", 0.75, 1.0],
  ["You feel insulated!", "msg_intrinsic_gain", 0.75, 1.0],
  ["Your health currently feels amplified*", "msg_intrinsic_gain", 0.75, 1.0],
  ["You feel grounded in reality*", "msg_intrinsic_gain", 0.75, 1.0],
  ["You feel awake!", "msg_intrinsic_gain", 0.75, 1.0],
  ["You feel wide awake*", "msg_intrinsic_gain", 0.75, 1.0],
  ["You feel quick!", "msg_intrinsic_gain", 0.75, 1.0],
  ["You seem faster*", "msg_intrinsic_gain", 0.75, 1.0],
  ["You feel stealthy!", "msg_intrinsic_gain", 0.75, 1.0],
  ["You feel a strange mental acuity*", "msg_intrinsic_gain", 0.75, 1.0],
  ["You feel in touch with the cosmos*", "msg_intrinsic_gain", 0.75, 1.0],
  ["You feel controlled!", "msg_intrinsic_gain", 0.75, 1.0],
  ["You feel in control of yourself*", "msg_intrinsic_gain", 0.75, 1.0],
  ["You feel centered in your personal space*", "msg_intrinsic_gain", 0.75, 1.0],
  ["You feel very jumpy*", "msg_intrinsic_gain", 0.75, 1.0],
  ["You feel diffuse*", "msg_intrinsic_gain", 0.75, 1.0],
  ["You feel sensitive!", "msg_intrinsic_gain", 0.75, 1.0],
  ["You feel less attractive*", "msg_intrinsic_lose", 0.75, 1.0],
  ["You feel less perceptive!", "msg_intrinsic_lose", 0.75, 1.0],
  ["You feel unaware!", "msg_intrinsic_lose", 0.75, 1.0],
  ["You feel cooler*", "msg_intrinsic_lose", 0.75, 1.0],
  ["You feel warmer*", "msg_intrinsic_lose", 0.75, 1.0],
  ["You feel paranoid*", "msg_intrinsic_lose", 0.75, 1.0],
  ["You feel less healthy!", "msg_intrinsic_lose", 0.75, 1.0],
  ["You feel less hardy!", "msg_intrinsic_lose", 0.75, 1.0],
  ["You feel a little sick!", "msg_intrinsic_lose", 0.75, 1.0],
  ["You feel vulnerable*", "msg_intrinsic_lose", 0.75, 1.0],
  ["You thought you saw something*", "msg_intrinsic_lose", 0.75, 1.0],
  ["You tawt you taw*", "msg_intrinsic_lose", 0.75, 1.0],
  ["You feel conductive!", "msg_intrinsic_lose", 0.75, 1.0],
  ["You feel tired!", "msg_intrinsic_lose", 0.75, 1.0],
  ["You feel slow!", "msg_intrinsic_lose", 0.75, 1.0],
  ["You seem slower*", "msg_intrinsic_lose", 0.75, 1.0],
  ["You feel slower*", "msg_intrinsic_lose", 0.75, 1.0],
  ["You feel less stealthy!", "msg_intrinsic_lose", 0.75, 1.0],
  ["You feel clumsy.", "msg_intrinsic_lose", 0.75, 1.0],
  ["Your senses fail*", "msg_intrinsic_lose", 0.75, 1.0],
  ["You feel uncontrolled!", "msg_intrinsic_lose", 0.75, 1.0],
  ["You feel less jumpy*", "msg_intrinsic_lose", 0.75, 1.0],
  ["You feel less sensitive!", "msg_intrinsic_lose", 0.75, 1.0],
  ["You feel feverish*", "msg_sick", 0.8, 1.05],
  ["You feel purified*", "use_unihorn", 0.7, 1.0],
  // exercise and abuse feedback
  ["You must have been abusing*", "se_stat_loss", 0.7, 1.0],
  ["You must have been *", "se_stat_gain", 0.7, 1.0],
  ["You must be leading a healthy*", "se_stat_gain", 0.7, 1.0],
  ["You haven't been *", "se_stat_loss", 0.7, 1.0],
  // the generic notice ping
  ["*cockatrice corpse*", "msg_ping", 0.6, 1.0],
  ["*chickatrice corpse*", "msg_ping", 0.6, 1.0],
  ["*cockatrice egg*", "msg_ping", 0.6, 1.0],
  ["*Tsurugi of Muramasa*", "msg_ping", 0.6, 1.0],
  ["*Vorpal Blade*", "msg_ping", 0.6, 1.0],
  ["Perhaps that's why *", "msg_ping", 0.5, 1.0],
  ["*turns to flee*", "msg_ping", 0.4, 1.1],
  ["Sorry...*", "msg_ping", 0.5, 0.9],
  ["Oops...*", "msg_ping", 0.5, 0.9],
  ["Whoops...*", "msg_ping", 0.5, 0.9],
  ["*Cheapskate.*", "msg_ping", 0.5, 0.85],
  ["Interesting...*", "msg_ping", 0.45, 1.0],
];
const MESSAGE_PATTERNS = MESSAGES.map(([pattern]) => glob(pattern));

/** Each kind of place's loop and how loud it sits; anywhere else, the plain dungeon's. */
const LOOPS: Record<string, [string, number]> = {
  astral: ["amb_astral", 0.3],
  earth: ["amb_earth", 0.3],
  air: ["amb_air", 0.3],
  fire: ["amb_fire", 0.3],
  water: ["amb_water", 0.3],
  wizard_tower: ["amb_mystic", 0.3],
  vlad_tower: ["amb_haunted", 0.3],
  valley: ["amb_valley", 0.3],
  sanctum: ["amb_hell", 0.42],
  gehennom: ["amb_hell", 0.42],
  gehennom_bars: ["amb_hell", 0.42],
  gehennom_ice: ["amb_frozen", 0.42],
  gehennom_water: ["amb_flood", 0.42],
  castle: ["amb_castle", 0.3],
  medusa: ["amb_sea", 0.3],
  ludios: ["amb_vault", 0.3],
  quest_home: ["amb_quest", 0.3],
  quest: ["amb_deep", 0.3],
  sokoban: ["amb_tower", 0.3],
  mines_end: ["amb_deep", 0.3],
  minetown: ["amb_town", 0.3],
  mines: ["amb_cave", 0.3],
  oracle: ["amb_tower", 0.22],
  dungeon: ["amb_cave", 0.3],
};

/** A distant sound: its name, volume, and the range its pitch is chosen from. */
type Accent = [string, number, number, number];
const HELL: Accent[] = [
  ["acc_fire", 0.4, 0.85, 1.05],
  ["acc_fire", 0.4, 0.7, 0.9],
  ["acc_lava", 0.45, 0.85, 1.05],
  ["acc_lava", 0.45, 0.75, 0.95],
  ["acc_rumble", 0.5, 0.85, 1.05],
  ["acc_groan", 0.3, 0.8, 1.0],
  ["acc_wail", 0.18, 0.8, 0.95],
];
/** Each kind of place's distant sounds, and the chance a turn of one: 1 in this many. */
const ACCENTS: Record<string, [number, Accent[]]> = {
  wizard_tower: [14, [["acc_chime", 0.18, 0.9, 1.2]]],
  vlad_tower: [
    16,
    [
      ["acc_howl", 0.16, 0.9, 1.05],
      ["acc_owl", 0.14, 0.9, 1.0],
      ["acc_bat", 0.14, 0.9, 1.15],
      ["acc_creak", 0.2, 0.85, 1.05],
    ],
  ],
  valley: [
    28,
    [
      ["acc_bell", 0.3, 0.97, 1.03],
      ["acc_crow", 0.18, 0.9, 1.05],
    ],
  ],
  sanctum: [7, HELL],
  gehennom: [7, HELL],
  gehennom_bars: [
    7,
    [
      ["acc_fire", 0.4, 0.85, 1.05],
      ["acc_lava", 0.45, 0.85, 1.05],
      ["acc_rumble", 0.5, 0.85, 1.05],
      ["acc_chain", 0.5, 0.85, 1.05],
      ["acc_chain", 0.45, 0.7, 0.85],
      ["acc_groan", 0.3, 0.8, 1.0],
    ],
  ],
  gehennom_ice: [
    9,
    [
      ["acc_ice", 0.5, 0.85, 1.1],
      ["acc_ice", 0.45, 0.7, 0.9],
      ["acc_rumble", 0.35, 0.85, 1.0],
      ["acc_wail", 0.14, 0.85, 1.0],
    ],
  ],
  gehennom_water: [
    9,
    [
      ["acc_steam", 0.45, 0.9, 1.1],
      ["acc_lava", 0.45, 1.15, 1.35],
      ["acc_rumble", 0.4, 0.85, 1.0],
      ["acc_groan", 0.25, 0.8, 1.0],
    ],
  ],
  sokoban: [60, [["acc_creak", 0.12, 0.8, 0.95]]],
  ludios: [
    18,
    [
      ["acc_clank", 0.3, 0.9, 1.05],
      ["acc_march", 0.32, 0.95, 1.05],
      ["acc_coins", 0.22, 0.9, 1.1],
      ["acc_dragon", 0.25, 0.9, 1.05],
    ],
  ],
  mines: [45, [["se_dig_rock", 0.12, 0.8, 0.92]]],
};

/** Weapon skills, as the core's skills.h numbers them; ammunition and missiles have their launcher's, negated. */
export const SKILL = {
  dagger: 1,
  knife: 2,
  axe: 3,
  pickAxe: 4,
  shortSword: 5,
  broadSword: 6,
  longSword: 7,
  twoHandedSword: 8,
  saber: 9,
  club: 10,
  mace: 11,
  morningStar: 12,
  flail: 13,
  hammer: 14,
  quarterstaff: 15,
  polearms: 16,
  spear: 17,
  trident: 18,
  lance: 19,
  bow: 20,
  sling: 21,
  crossbow: 22,
  dart: 23,
  shuriken: 24,
  boomerang: 25,
  whip: 26,
  unicornHorn: 27,
} as const;

/** Damage types, as the core's monattk.h numbers them. */
export const AD = { magm: 1, fire: 2, cold: 3, elec: 6, drst: 7, acid: 8, drli: 15, drdx: 30, drco: 31 } as const;

/** Monster sizes, as the core's monflag.h numbers them. */
const MZ_SMALL = 1;
const MZ_LARGE = 3;

type WeaponSet = "blade" | "axe" | "pick" | "blunt_wood" | "blunt_metal" | "pierce" | "whip" | "arrow" | "stone";

/** A weapon skill's sounds, and the pitch that sets light and heavy weapons of a family apart. */
function weaponSet(skill: number, wclass: string): [WeaponSet, number] {
  const missile = skill < 0;
  switch (Math.abs(skill)) {
    case SKILL.dagger:
    case SKILL.knife:
      return ["blade", 1.22];
    case SKILL.shortSword:
      return ["blade", 1.1];
    case SKILL.broadSword:
    case SKILL.longSword:
    case SKILL.saber:
      return ["blade", 1.0];
    case SKILL.twoHandedSword:
      return ["blade", 0.82];
    case SKILL.axe:
      return ["axe", 0.95];
    case SKILL.pickAxe:
      return ["pick", 1.0];
    case SKILL.club:
    case SKILL.quarterstaff:
      return ["blunt_wood", 1.0];
    case SKILL.mace:
    case SKILL.morningStar:
    case SKILL.flail:
      return ["blunt_metal", 1.0];
    case SKILL.hammer:
      return ["blunt_metal", 0.85];
    case SKILL.polearms:
    case SKILL.lance:
      return ["pierce", 0.85];
    case SKILL.spear:
    case SKILL.trident:
    case SKILL.unicornHorn:
      return ["pierce", 1.0];
    // arrows and bolts; a bow swung in melee is just a bonk
    case SKILL.bow:
      return missile ? ["arrow", 1.0] : ["blunt_wood", 1.0];
    case SKILL.crossbow:
      return missile ? ["arrow", 0.88] : ["blunt_wood", 1.0];
    case SKILL.sling:
      return missile ? ["stone", 1.0] : ["blunt_wood", 1.0];
    case SKILL.dart:
    case SKILL.shuriken:
      return ["arrow", 1.2];
    case SKILL.boomerang:
      return ["blunt_wood", 1.2];
    case SKILL.whip:
      return ["whip", 1.0];
    default:
      // rocks and gems thrown by hand, odd things wielded
      return wclass === "*" || wclass === "`" ? ["stone", 1.0] : ["blunt_wood", 1.0];
  }
}

/** Each set's sound for a hit and for a miss. */
const WEAPON_SOUNDS: Record<WeaponSet, { hit: string; swing: string }> = {
  blade: { hit: "wpn_blade_hit", swing: "wpn_blade_swing" },
  axe: { hit: "wpn_axe_hit", swing: "wpn_heavy_swing" },
  pick: { hit: "wpn_pick_hit", swing: "wpn_heavy_swing" },
  blunt_wood: { hit: "wpn_blunt_wood_hit", swing: "wpn_heavy_swing" },
  blunt_metal: { hit: "wpn_blunt_metal_hit", swing: "wpn_heavy_swing" },
  pierce: { hit: "wpn_pierce_hit", swing: "wpn_blade_swing" },
  whip: { hit: "wpn_whip_hit", swing: "wpn_whip_swing" },
  arrow: { hit: "wpn_arrow_hit", swing: "wpn_arrow_miss" },
  stone: { hit: "wpn_stone_hit", swing: "wpn_arrow_miss" },
};

/** How far from the hero, in squares, a fight is heard, whether or not it's seen. */
export const EARSHOT = 12;

const inEarshot = (context: SoundContext, x: number, y: number) =>
  !context.hero || Math.max(Math.abs(x - context.hero.x), Math.abs(y - context.hero.y)) <= EARSHOT;

/** Quieter with distance from the hero, and to the side it's on. */
function placed(context: SoundContext, x: number, y: number): { volume: number; pan: number } {
  if (!context.hero) return { volume: 1, pan: 0 };
  const dx = x - context.hero.x;
  const distance = Math.max(Math.abs(dx), Math.abs(y - context.hero.y));
  return { volume: 1 / (1 + 0.12 * distance), pan: Math.max(-0.8, Math.min(0.8, dx / 12)) };
}

/** An attack with a weapon or missile, or the hero's fists; null if no weapon sound fits, for the plain hit or miss. */
function weaponAttack(context: SoundContext, event: Extract<FxEvent, { kind: "attack" }>, volume: number, pan: number): Sound[] | null {
  if (!event.weapon) {
    if (!event.bare) return null;
    return (event.hit ? play(context, "wpn_fist_hit", 0.75 * volume, between(context, 0.92, 1.1), pan) : play(context, "wpn_fist_swing", 0.5 * volume, between(context, 1.0, 1.2), pan)) ?? [];
  }
  const [set, pitch] = weaponSet(event.skill, String.fromCharCode(event.wclass));
  // a thrown dagger and the like missing: its launch already whooshed
  if (event.ranged && !event.hit && set !== "arrow" && set !== "stone") return [];
  const name = WEAPON_SOUNDS[set][event.hit ? "hit" : "swing"];
  return play(context, name, (event.hit ? 0.8 : 0.55) * volume, pitch * between(context, 0.94, 1.06), pan) ?? [];
}

/** The extra sound for a kind of damage, from a ray, a spell, an explosion or a weapon's special effect. */
function damageKind(context: SoundContext, adtyp: number, volume: number, pan: number, weapon: boolean): Sound[] | null {
  switch (adtyp) {
    case AD.fire:
      return play(context, "hit_fire", 0.7 * volume, weapon ? between(context, 1.0, 1.15) : between(context, 0.92, 1.08), pan);
    case AD.cold:
      return play(context, "hit_cold", (weapon ? 0.75 : 0.8) * volume, weapon ? between(context, 0.95, 1.1) : between(context, 0.9, 1.1), pan);
    case AD.magm:
      return play(context, "hit_magic", 0.6 * volume, between(context, 0.95, 1.1), pan);
    case AD.elec:
      return play(context, "wpn_layer_shock", (weapon ? 0.8 : 0.75) * volume, between(context, 0.95, 1.1), pan);
    case AD.drli:
      return weapon ? play(context, "wpn_layer_drain", 0.75 * volume, between(context, 0.9, 1.0), pan) : null;
    case AD.drst:
    case AD.drdx:
    case AD.drco:
      return weapon ? null : play(context, "hit_poison", 0.7 * volume, between(context, 0.92, 1.08), pan);
    case AD.acid:
      return weapon ? null : play(context, "hit_acid", 0.75 * volume, between(context, 0.92, 1.08), pan);
    default:
      return null;
  }
}

/** A last cry that fits what died, by its class's symbol; none for the classes that have none. */
function deathCry(context: SoundContext, mclass: string, size: number, volume: number, pan: number): Sound[] {
  let pitch = between(context, 0.9, 1.1);
  let name: string;
  if ("d".includes(mclass)) name = "death_canine";
  else if ("f".includes(mclass)) name = "death_feline";
  else if ("asx".includes(mclass)) name = "death_bug";
  else if ("S:N".includes(mclass)) name = "death_snake";
  // squeaks and wings, not a bird's cry
  else if (mclass === "B") name = "death_bat";
  else if (mclass === "c") name = "death_bird";
  else if ("bjPF".includes(mclass)) name = "death_slime";
  else if ("ZMLVW ".includes(mclass)) name = "death_undead";
  else if (mclass === "D") {
    name = "death_dragon";
    pitch = between(context, 0.75, 0.9);
  } else if ("@hoHOTGk".includes(mclass)) {
    // a deep, heavy grunt for the bigger peoples, where there's one
    const giant = "@hoHOT".includes(mclass) ? play(context, "death_giant", 0.9 * volume, between(context, 0.92, 1.04), pan) : null;
    if (giant) return giant;
    name = "death_humanoid";
    if (size >= MZ_LARGE) pitch = between(context, 0.75, 0.88);
  } else if ("quYrC".includes(mclass)) {
    name = "death_beast";
    // squeakier rats
    if (size < MZ_SMALL) pitch = between(context, 1.2, 1.4);
  } else if ("&iUe".includes(mclass)) name = "death_monster";
  else return [];
  return play(context, name, 0.7 * volume, pitch, pan) ?? [];
}

const together = (sounds: Sound[]) => sounds.map((sound) => ({ ...sound, together: true }));

/** Where the hero was, when an event says: the cursor can be a level or a teleport behind it. */
function heroIn(event: FxEvent): { x: number; y: number } | null {
  switch (event.kind) {
    case "attack":
      if (event.defender === 0) return { x: event.x, y: event.y };
      return event.attacker === 0 && event.ax ? { x: event.ax, y: event.ay } : null;
    case "damage":
    case "weapon_effect":
      return event.target === 0 ? { x: event.x, y: event.y } : null;
    case "launch":
      return event.thrower === 0 ? { x: event.x, y: event.y } : null;
    default:
      return null;
  }
}

/** Fighting, within earshot: weapons, misses, the hero being hit, kinds of damage, deaths and launches. */
function combat(event: FxEvent, gameContext: SoundContext): Sound[] | null {
  const context = { ...gameContext, hero: heroIn(event) ?? gameContext.hero };
  switch (event.kind) {
    case "attack": {
      if (!inEarshot(context, event.x, event.y)) return [];
      const { volume, pan } = placed(context, event.x, event.y);
      if (!event.hit) return weaponAttack(context, event, volume, pan) ?? play(context, "miss", 0.55 * volume, between(context, 0.92, 1.12), pan) ?? [];
      // the hero being hit: the weapon, if any, and a heavy punch
      if (event.defender === 0) {
        const punch = play(context, "hurt", 0.75, between(context, 0.9, 1.08)) ?? play(context, "hit", 0.9, between(context, 0.78, 0.9)) ?? [];
        return [...(weaponAttack(context, event, 0.8, 0) ?? []), ...together(punch)];
      }
      // claws, bites and other natural attacks
      return weaponAttack(context, event, volume, pan) ?? play(context, "hit", 0.75 * volume, between(context, 0.95, 1.15), pan) ?? [];
    }
    case "damage": {
      if (!inEarshot(context, event.x, event.y)) return [];
      const { volume, pan } = placed(context, event.x, event.y);
      return damageKind(context, event.adtyp, volume, pan, false) ?? [];
    }
    case "weapon_effect": {
      if (!inEarshot(context, event.x, event.y)) return [];
      const { volume, pan } = placed(context, event.x, event.y);
      return damageKind(context, event.adtyp, event.target === 0 ? 1 : volume, pan, true) ?? [];
    }
    case "death": {
      if (!inEarshot(context, event.x, event.y)) return [];
      // the body falling, and a last cry
      const { volume, pan } = placed(context, event.x, event.y);
      const fall = play(context, "death", 0.9 * volume, between(context, 0.88, 1.05), pan) ?? [];
      return [...fall, ...together(deathCry(context, String.fromCharCode(event.mclass), event.size, volume, pan))];
    }
    case "launch": {
      if (!inEarshot(context, event.x, event.y)) return [];
      const { volume, pan } = placed(context, event.x, event.y);
      if (event.launcher === SKILL.bow) return play(context, "wpn_launch_bow", 0.8 * volume, between(context, 0.95, 1.08), pan) ?? [];
      if (event.launcher === SKILL.crossbow) return play(context, "wpn_launch_crossbow", 0.8 * volume, between(context, 0.95, 1.05), pan) ?? [];
      if (event.launcher === SKILL.sling) return play(context, "wpn_launch_sling", 0.7 * volume, between(context, 1.0, 1.15), pan) ?? [];
      // thrown by hand; heavier things whoosh lower
      const pitch = event.weight >= 30 ? between(context, 0.75, 0.85) : between(context, 1.0, 1.2);
      return play(context, "wpn_launch_throw", 0.6 * volume, pitch, pan) ?? [];
    }
    default:
      return null;
  }
}

/** NetHack Modern's sounds: the core's sound effects, fighting, many messages, level changes, and a loop for each kind of place. */
export const MODERN: SoundPack = {
  id: "modern",
  title: "NetHack Modern Sounds",
  dir: DIR,
  fallback: "nethack",
  // fighting comes thick and fast, with several variants of each sound
  preload: (files) => [...files].filter((name) => /^(wpn|hit|hurt|miss|death|lvl)_/.test(name)).map((name) => `${DIR}/${name}.m4a`),
  sounds(event, context) {
    switch (event.kind) {
      case "sound_effect": {
        const volume = event.volume > 0 ? event.volume / 100 : 0.5;
        const pitch = between(context, 0.95, 1.05);
        const door = event.name === "door_open" || event.name === "door_unlock_and_open" ? "door_open" : event.name === "door_close" ? "door_close" : null;
        const sounds = (door && play(context, door, Math.max(volume, 0.6), pitch)) ?? play(context, `se_${event.name}`, Math.max(volume, 0.3), pitch);
        if (sounds?.length) context.last.set(CORE_EFFECT, context.now);
        return sounds;
      }
      case "sound_achievement":
        if (event.name === "xplevelup") return play(context, "lvl_up", 0.8);
        if (event.name === "xpleveldown") return play(context, "lvl_down", 0.85);
        return null;
      default:
        return combat(event, context);
    }
  },
  message(text, context) {
    if (context.now - (context.last.get(CORE_EFFECT) ?? -Infinity) < 200) return [];
    const i = MESSAGE_PATTERNS.findIndex((pattern) => pattern.test(text));
    if (i >= 0) {
      // the same message again soon after: once is enough
      const key = `message ${i}`;
      if (context.now - (context.last.get(key) ?? -Infinity) < 1500) return [];
      context.last.set(key, context.now);
      const [, name, volume, pitch] = MESSAGES[i];
      return play(context, name, volume, pitch * between(context, 0.97, 1.03));
    }
    if (/^You (barely |dream that you )?hear /i.test(text)) return play(context, "hear", 0.4, between(context, 0.55, 0.72), between(context, -0.5, 0.5));
    return null;
  },
  loop(place, context): Loop | null {
    if (!place) return null;
    const [name, volume] = LOOPS[place] ?? LOOPS.dungeon;
    return context.files.has(name) ? { file: `${DIR}/${name}.m4a`, volume: volume * AMBIENCE * MASTER } : null;
  },
  accent(place, context) {
    const accents = ACCENTS[place];
    if (!accents || Math.floor(context.random() * accents[0]) !== 0) return [];
    const [name, volume, low, high] = accents[1][Math.floor(context.random() * accents[1].length)];
    return play(context, name, volume, between(context, low, high), between(context, -0.75, 0.75)) ?? [];
  },
};

/** The sounds Modern plays for messages, so a test can check each has its files. */
export const MODERN_MESSAGE_SOUNDS = [...new Set(MESSAGES.map(([, name]) => name))];
/** The same for its loops and distant sounds. */
export const MODERN_PLACE_SOUNDS = [...new Set([...Object.values(LOOPS).map(([name]) => name), ...Object.values(ACCENTS).flatMap(([, set]) => set.map(([name]) => name))])];
