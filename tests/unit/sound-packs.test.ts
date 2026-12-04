import { existsSync, readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import type { FxEvent } from "../../src/port/fx";
import { MODERN_MESSAGE_SOUNDS, MODERN_PLACE_SOUNDS } from "../../src/port/modern-sounds";
import { SoundChooser, unpackNotes } from "../../src/port/sound-packs";

const WAV = new URL("../../nethack/sound/wav/", import.meta.url);
const MODERN_FILES = new URL("../../public/sounds/modern/files.json", import.meta.url);
const EFFECTS = [...readFileSync(new URL("../../nethack/include/seffects.h", import.meta.url), "utf8").matchAll(/seffect\((\w+)\)/g)].map((m) => m[1]);

const effect = (name: string, volume = 100): FxEvent => ({ kind: "sound_effect", turn: 1, effect: 1, volume, name });
const achievement = (name: string): FxEvent => ({ kind: "sound_achievement", turn: 1, achievement: 0, sa2: 4, value: 2, name });
const notes = (instrument: number, played: string, volume = 50): FxEvent => ({
  kind: "sound_notes",
  turn: 1,
  instrument,
  notes: [...played].reduce((packed, n, i) => packed | (("ABCDEFG".indexOf(n) + 1) << (3 * i)), 0),
  volume,
});

/** A chooser on a clock the test moves, whose random choices are always `random`. */
function chooser(random = 0) {
  const clock = { now: 10_000 };
  const sounds = new SoundChooser(() => clock.now, () => random);
  sounds.knowFiles("modern", ["se_door_open_1", "door_open_1", "door_open_2", "se_boulder_drop_1", "lvl_up_1", "msg_death_1", "hear_1", "amb_town", "amb_cave", "acc_creak_1"]);
  return { sounds, clock };
}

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
