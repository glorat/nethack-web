import { existsSync, readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import type { FxEvent } from "../../src/port/fx";
import { AD, EARSHOT, MODERN, MODERN_MESSAGE_SOUNDS, MODERN_PLACE_SOUNDS, SKILL } from "../../src/port/modern-sounds";
import { NEWEST_RULESET } from "../../src/port/rulesets";
import { SoundChooser, unpackNotes } from "../../src/port/sound-packs";

const WAV = new URL(`../../cores/${NEWEST_RULESET}/sound/wav/`, import.meta.url);
const MODERN_FILES = new URL("../../public/sounds/modern/files.json", import.meta.url);
const EFFECTS = [...readFileSync(new URL(`../../cores/${NEWEST_RULESET}/include/seffects.h`, import.meta.url), "utf8").matchAll(/seffect\((\w+)\)/g)].map((m) => m[1]);

const effect = (name: string, volume = 100): FxEvent => ({ kind: "sound_effect", turn: 1, effect: 1, volume, name });
const achievement = (name: string): FxEvent => ({ kind: "sound_achievement", turn: 1, achievement: 0, sa2: 4, value: 2, name });
const notes = (instrument: number, played: string, volume = 50): FxEvent => ({
  kind: "sound_notes",
  turn: 1,
  instrument,
  notes: [...played].reduce((packed, n, i) => packed | (("ABCDEFG".indexOf(n) + 1) << (3 * i)), 0),
  volume,
});

/** A chooser on a clock the test moves, whose random choices are always `random`, with the hero at 10, 5. */
function chooser(random = 0, files = ["se_door_open_1", "door_open_1", "door_open_2", "se_boulder_drop_1", "lvl_up_1", "msg_death_1", "hear_1", "amb_town", "amb_cave", "acc_creak_1"]) {
  const clock = { now: 10_000 };
  const sounds = new SoundChooser(() => clock.now, () => random, () => ({ x: 10, y: 5 }));
  sounds.knowFiles("modern", files);
  return { sounds, clock };
}

const FIGHT_FILES = ["wpn_blade_hit_1", "wpn_blade_swing_1", "wpn_arrow_miss_1", "wpn_fist_hit_1", "hit_1", "hurt_1", "miss_1", "death_1", "death_canine_1", "death_humanoid_1", "hit_fire_1", "wpn_layer_drain_1", "wpn_launch_bow_1", "wpn_launch_throw_1"];
const swing = (fields: Partial<Extract<FxEvent, { kind: "attack" }>>): FxEvent => ({
  kind: "attack", turn: 1, attacker: 0, defender: 7, x: 11, y: 5, roll: 5, sides: 20, tohit: 10, hit: true, seen: true, ax: 10, ay: 5, ranged: false,
  weapon: 0, skill: 0, wclass: 0, bare: false, ...fields,
});
const SWORD = { weapon: 50, skill: SKILL.longSword, wclass: ")".charCodeAt(0) };
const died = (mclass: string, size = 2, x = 11): FxEvent => ({ kind: "death", turn: 1, mon: 7, species: 1, x, y: 5, seen: true, mclass: mclass.charCodeAt(0), size });

test("notes come out as the core packed them, A as 1 in the lowest bits", () => {
  expect(unpackNotes(0)).toBe("");
  expect(unpackNotes(1 | (7 << 3) | (3 << 6))).toBe("AGC");
});

test("with no sounds chosen, nothing plays", () => {
  const { sounds } = chooser();
  expect(sounds.event("none", effect("squeak_C"))).toEqual([]);
  expect(sounds.event("none", achievement("xplevelup"))).toEqual([]);
  expect(sounds.message("none", "You die...")).toEqual([]);
  expect(sounds.loop("none", "minetown")).toBeNull();
});

test("NetHack's sounds play for its squeaky boards and level changes, at the core's volume", () => {
  const { sounds } = chooser();
  expect(sounds.event("nethack", effect("squeak_F_sharp", 50))).toEqual([{ file: "sounds/nethack/se_squeak_F_sharp.wav", volume: 0.5 }]);
  expect(sounds.event("nethack", achievement("xplevelup"))).toEqual([{ file: "sounds/nethack/sa2_xplevelup.wav", volume: 1 }]);
  expect(sounds.event("nethack", achievement("xpleveldown"))).toEqual([{ file: "sounds/nethack/sa2_xpleveldown.wav", volume: 1 }]);
  expect(sounds.event("nethack", effect("door_open"))).toEqual([]);
  expect(sounds.event("nethack", achievement("splashscreen"))).toEqual([]);
});

test("an instrument plays each note in turn, or its one sound", () => {
  const { sounds } = chooser();
  expect(sounds.event("nethack", notes(74, "CEG")).map((s) => s.file)).toEqual([
    "sounds/nethack/sound_Wooden_Flute_C.wav",
    "sounds/nethack/sound_Wooden_Flute_E.wav",
    "sounds/nethack/sound_Wooden_Flute_G.wav",
  ]);
  expect(sounds.event("nethack", notes(117, "CCC"))).toEqual([{ file: "sounds/nethack/sound_Drum_Of_Earthquake.wav", volume: 0.5 }]);
  expect(sounds.event("nethack", notes(1, "C"))).toEqual([]);
});

test("every NetHack sound has an event that plays it, and every file played is one NetHack has", () => {
  const { sounds } = chooser();
  const events = [
    ...EFFECTS.map((name) => effect(name)),
    achievement("xplevelup"),
    achievement("xpleveldown"),
    ...Array.from({ length: 128 }, (_, i) => notes(i, "ABCDEFG")),
  ];
  const played = new Set(events.flatMap((e) => sounds.event("nethack", e)).map((s) => s.file.replace("sounds/nethack/", "").replace(/\.wav$/, "")));
  const shipped = readdirSync(WAV).filter((f) => f.endsWith(".uu")).map((f) => f.replace(/\.uu$/, ""));
  expect([...played].sort()).toEqual(shipped.sort());
});

test("Modern plays one of a core effect's variants, no quieter than it likes, and its own door sounds", () => {
  const { sounds } = chooser(0.99);
  expect(sounds.event("modern", effect("boulder_drop", 10))).toEqual([{ file: "sounds/modern/se_boulder_drop_1.m4a", volume: 0.3 * 0.8, pitch: 0.95 + 0.1 * 0.99, pan: 0 }]);
  expect(sounds.event("modern", effect("door_open")).map((s) => s.file)).toEqual(["sounds/modern/door_open_2.m4a"]);
  expect(sounds.event("modern", achievement("xplevelup")).map((s) => s.file)).toEqual(["sounds/modern/lvl_up_1.m4a"]);
});

test("what Modern has no sound for, NetHack's own sounds play", () => {
  const { sounds } = chooser();
  expect(sounds.event("modern", effect("squeak_C")).map((s) => s.file)).toEqual(["sounds/nethack/se_squeak_C.wav"]);
  expect(sounds.event("modern", notes(117, "C")).map((s) => s.file)).toEqual(["sounds/nethack/sound_Drum_Of_Earthquake.wav"]);
});

test("Modern doesn't play the same sound twice within 35ms", () => {
  const { sounds, clock } = chooser();
  expect(sounds.event("modern", effect("boulder_drop"))).toHaveLength(1);
  clock.now += 20;
  expect(sounds.event("modern", effect("boulder_drop"))).toEqual([]);
  clock.now += 20;
  expect(sounds.event("modern", effect("boulder_drop"))).toHaveLength(1);
  // nor NetHack's in its place
  expect(sounds.event("modern", achievement("xplevelup"))).toHaveLength(1);
  expect(sounds.event("modern", achievement("xplevelup"))).toEqual([]);
});

test("a message plays the sound of the first pattern it matches, in any case, once in a while", () => {
  const { sounds, clock } = chooser();
  expect(sounds.message("modern", "You die...").map((s) => s.file)).toEqual(["sounds/modern/msg_death_1.m4a"]);
  expect(sounds.message("modern", "you DIE...")).toEqual([]);
  clock.now += 1500;
  expect(sounds.message("modern", "you DIE...")).toHaveLength(1);
  expect(sounds.message("modern", "You hear some noises in the distance.").map((s) => s.file)).toEqual(["sounds/modern/hear_1.m4a"]);
  expect(sounds.message("modern", "Hello stranger, who are you?")).toEqual([]);
});

test("a message straight after a core effect leaves the effect to sound alone", () => {
  const { sounds, clock } = chooser();
  sounds.event("modern", effect("boulder_drop"));
  clock.now += 100;
  expect(sounds.message("modern", "You die...")).toEqual([]);
  clock.now += 100;
  expect(sounds.message("modern", "You die...")).toHaveLength(1);
});

test("each kind of place has Modern's loop for it, the plain dungeon's where it has none", () => {
  const { sounds } = chooser();
  expect(sounds.loop("modern", "minetown")).toEqual({ file: "sounds/modern/amb_town.m4a", volume: 0.3 * 0.6 * 0.8 });
  expect(sounds.loop("modern", "dungeon")?.file).toBe("sounds/modern/amb_cave.m4a");
  expect(sounds.loop("modern", "")).toBeNull();
  expect(sounds.loop("modern", "astral")).toBeNull();
  expect(new SoundChooser().loop("modern", "minetown")).toBeNull();
});

test("Sokoban creaks now and then", () => {
  expect(chooser(0).sounds.accent("modern", "sokoban").map((s) => s.file)).toEqual(["sounds/modern/acc_creak_1.m4a"]);
  expect(chooser(0.5).sounds.accent("modern", "sokoban")).toEqual([]);
  expect(chooser(0).sounds.accent("modern", "dungeon")).toEqual([]);
});

test("every sound Modern's pack names is one its files have", () => {
  if (!existsSync(MODERN_FILES)) throw new Error("run pnpm run build:sounds first");
  const files = new Set(JSON.parse(readFileSync(MODERN_FILES, "utf8")) as string[]);
  const missing = [...MODERN_MESSAGE_SOUNDS, ...MODERN_PLACE_SOUNDS, "lvl_up", "lvl_down", "hear", "door_open", "door_close"].filter((name) => !files.has(name) && !files.has(`${name}_1`));
  expect(missing).toEqual([]);
});

test("the skill and damage numbers are the core's", () => {
  const skills = readFileSync(new URL(`../../cores/${NEWEST_RULESET}/include/skills.h`, import.meta.url), "utf8");
  for (const [name, n] of Object.entries(SKILL)) {
    const core = `P_${name.replace(/[A-Z]/g, (c) => `_${c}`).toUpperCase()}`;
    expect(skills, core).toMatch(new RegExp(`${core}\\s*=\\s*${n},`));
  }
  const attacks = readFileSync(new URL(`../../cores/${NEWEST_RULESET}/include/monattk.h`, import.meta.url), "utf8");
  for (const [name, n] of Object.entries(AD)) expect(attacks).toMatch(new RegExp(`#define AD_${name.toUpperCase()} ${n}\\b`));
});

test("a weapon sounds by its skill, nearer the hero louder, and a miss swings", () => {
  const { sounds } = chooser(0, FIGHT_FILES);
  expect(sounds.event("modern", swing(SWORD))).toEqual([{ file: "sounds/modern/wpn_blade_hit_1.m4a", volume: (0.8 / 1.12) * 0.8, pitch: 0.94, pan: 1 / 12 }]);
  expect(sounds.event("modern", swing({ ...SWORD, hit: false, ax: 0 })).map((s) => s.file)).toEqual(["sounds/modern/wpn_blade_swing_1.m4a"]);
});

test("a thrown dagger that misses is quiet after its whoosh, but an arrow that misses whistles", () => {
  const { sounds } = chooser(0, FIGHT_FILES);
  expect(sounds.event("modern", swing({ weapon: 10, skill: SKILL.dagger, hit: false, ranged: true }))).toEqual([]);
  expect(sounds.event("modern", swing({ weapon: 10, skill: -SKILL.bow, hit: false, ranged: true })).map((s) => s.file)).toEqual(["sounds/modern/wpn_arrow_miss_1.m4a"]);
});

test("the hero's fists, a monster's claws, and the hero being hit", () => {
  const { sounds } = chooser(0, FIGHT_FILES);
  expect(sounds.event("modern", swing({ bare: true })).map((s) => s.file)).toEqual(["sounds/modern/wpn_fist_hit_1.m4a"]);
  expect(sounds.event("modern", swing({ attacker: 7, defender: 8 })).map((s) => s.file)).toEqual(["sounds/modern/hit_1.m4a"]);
  expect(sounds.event("modern", swing({ attacker: 7, defender: 8, hit: false })).map((s) => s.file)).toEqual(["sounds/modern/miss_1.m4a"]);
  expect(sounds.event("modern", swing({ ...SWORD, attacker: 7, defender: 0, x: 10 })).map((s) => [s.file, !!s.together])).toEqual([
    ["sounds/modern/wpn_blade_hit_1.m4a", false],
    ["sounds/modern/hurt_1.m4a", true],
  ]);
});

test("a fight is heard within earshot, seen or not, and not beyond", () => {
  // the hero is at 10, 5
  const { sounds, clock } = chooser(0, FIGHT_FILES);
  expect(sounds.event("modern", swing({ ...SWORD, seen: false, x: 10 + EARSHOT }))).toHaveLength(1);
  clock.now += 100;
  expect(sounds.event("modern", swing({ ...SWORD, x: 11 + EARSHOT }))).toEqual([]);
  expect(sounds.event("modern", { ...died("d", 2, 11 + EARSHOT), seen: true } as FxEvent)).toEqual([]);
});

test("fire burns, a draining blade drains, and plain damage adds nothing", () => {
  const { sounds } = chooser(0, FIGHT_FILES);
  const damage = (adtyp: number): FxEvent => ({ kind: "damage", turn: 1, target: 7, x: 11, y: 5, amount: 3, seen: true, adtyp });
  expect(sounds.event("modern", damage(AD.fire)).map((s) => s.file)).toEqual(["sounds/modern/hit_fire_1.m4a"]);
  expect(sounds.event("modern", damage(0))).toEqual([]);
  expect(sounds.event("modern", { kind: "weapon_effect", turn: 1, target: 7, x: 11, y: 5, adtyp: AD.drli, seen: true }).map((s) => s.file)).toEqual(["sounds/modern/wpn_layer_drain_1.m4a"]);
});

test("a death thuds, with a cry that fits what died", () => {
  const { sounds, clock } = chooser(0, FIGHT_FILES);
  expect(sounds.event("modern", died("d")).map((s) => [s.file, !!s.together])).toEqual([
    ["sounds/modern/death_1.m4a", false],
    ["sounds/modern/death_canine_1.m4a", true],
  ]);
  clock.now += 100;
  // no death_giant among these files, so an orc cries as other humanoids
  expect(sounds.event("modern", died("o", 2, 12)).map((s) => s.file)).toEqual(["sounds/modern/death_1.m4a", "sounds/modern/death_humanoid_1.m4a"]);
  clock.now += 100;
  expect(sounds.event("modern", died("v", 2, 13)).map((s) => s.file)).toEqual(["sounds/modern/death_1.m4a"]);
});

test("a bow twangs, and something thrown by hand whooshes lower the heavier it is", () => {
  const { sounds } = chooser(0, FIGHT_FILES);
  const launch = (launcher: number, weight: number): FxEvent => ({ kind: "launch", turn: 1, thrower: 0, x: 10, y: 5, weapon: 10, skill: 0, wclass: 0, launcher, weight, seen: true });
  expect(sounds.event("modern", launch(SKILL.bow, 1)).map((s) => s.file)).toEqual(["sounds/modern/wpn_launch_bow_1.m4a"]);
  expect(sounds.event("modern", launch(0, 40))[0]).toMatchObject({ file: "sounds/modern/wpn_launch_throw_1.m4a", pitch: 0.75 });
});

test("every fighting sound Modern's pack asks for is one its files have", () => {
  if (!existsSync(MODERN_FILES)) throw new Error("run pnpm run build:sounds first");
  const files = JSON.parse(readFileSync(MODERN_FILES, "utf8")) as string[];
  const events: FxEvent[] = [
    ...Object.values(SKILL).flatMap((skill) => [true, false].flatMap((hit) => [swing({ weapon: 1, skill, hit }), swing({ weapon: 1, skill: -skill, hit, ranged: true })])),
    swing({ bare: true }),
    swing({ bare: true, hit: false }),
    swing({ attacker: 7, defender: 0, x: 10 }),
    swing({ attacker: 7, defender: 8, hit: false }),
    ...[AD.fire, AD.cold, AD.magm, AD.elec, AD.drst, AD.acid].map((adtyp): FxEvent => ({ kind: "damage", turn: 1, target: 7, x: 11, y: 5, amount: 1, seen: true, adtyp })),
    ...[AD.fire, AD.cold, AD.magm, AD.elec, AD.drli].map((adtyp): FxEvent => ({ kind: "weapon_effect", turn: 1, target: 7, x: 11, y: 5, adtyp, seen: true })),
    ...[SKILL.bow, SKILL.crossbow, SKILL.sling, 0].map((launcher): FxEvent => ({ kind: "launch", turn: 1, thrower: 0, x: 10, y: 5, weapon: 1, skill: 0, wclass: 0, launcher, weight: 1, seen: true })),
  ];
  const silent = events.filter((event, i) => {
    const { sounds, clock } = chooser(0, files);
    clock.now += i * 1000;
    // a ranged miss with a weapon that isn't an arrow or stone is quiet on purpose
    return !sounds.event("modern", event).length && !(event.kind === "attack" && event.ranged && !event.hit);
  });
  expect(silent).toEqual([]);
  const classes = "dfasxS:NBcbjPFZMLVW D@hoHOTGkquYrC&iUe";
  const cries = [...classes].filter((c) => chooser(0, files).sounds.event("modern", died(c)).length < 2);
  expect(cries).toEqual([]);
});

test("what happens to the hero sounds from where the hero is, wherever the cursor has gone", () => {
  // the chooser's hero is at 10, 5; this hero was at 30, 5 when burned
  const { sounds } = chooser(0, FIGHT_FILES);
  expect(sounds.event("modern", { kind: "damage", turn: 1, target: 0, x: 30, y: 5, amount: 3, seen: true, adtyp: AD.fire })).toEqual([
    { file: "sounds/modern/hit_fire_1.m4a", volume: 0.7 * 0.8, pitch: 0.92, pan: 0 },
  ]);
});

test("Modern loads its fighting and level sounds ahead, and nothing else", () => {
  const files = new Set(["wpn_blade_hit_1", "hit_2", "hurt_1", "miss_1", "death_canine_1", "lvl_up_1", "amb_cave", "msg_death_1", "se_door_open_1"]);
  expect(MODERN.preload?.(files)).toEqual([
    "sounds/modern/wpn_blade_hit_1.m4a",
    "sounds/modern/hit_2.m4a",
    "sounds/modern/hurt_1.m4a",
    "sounds/modern/miss_1.m4a",
    "sounds/modern/death_canine_1.m4a",
    "sounds/modern/lvl_up_1.m4a",
  ]);
});

test("each pack's sample, to try the volume with, is its sound for gaining a level", () => {
  const { sounds } = chooser();
  expect(sounds.sample("nethack")).toEqual([{ file: "sounds/nethack/sa2_xplevelup.wav", volume: 1 }]);
  expect(sounds.sample("modern")).toEqual([expect.objectContaining({ file: "sounds/modern/lvl_up_1.m4a" })]);
  expect(sounds.sample("none")).toEqual([]);
});
