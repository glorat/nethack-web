import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import type { FxEvent } from "../../src/port/fx";
import { soundsFor, unpackNotes } from "../../src/port/sound-packs";

const WAV = new URL("../../nethack/sound/wav/", import.meta.url);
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

test("notes come out as the core packed them, A as 1 in the lowest bits", () => {
  expect(unpackNotes(0)).toBe("");
  expect(unpackNotes(1 | (7 << 3) | (3 << 6))).toBe("AGC");
});

test("with no sounds chosen, nothing plays", () => {
  expect(soundsFor("none", effect("squeak_C"))).toEqual([]);
  expect(soundsFor("none", achievement("xplevelup"))).toEqual([]);
});

test("NetHack's sounds play for its squeaky boards and level changes, at the core's volume", () => {
  expect(soundsFor("nethack", effect("squeak_F_sharp", 50))).toEqual([{ file: "sounds/nethack/se_squeak_F_sharp.wav", volume: 0.5 }]);
  expect(soundsFor("nethack", achievement("xplevelup"))).toEqual([{ file: "sounds/nethack/sa2_xplevelup.wav", volume: 1 }]);
  expect(soundsFor("nethack", achievement("xpleveldown"))).toEqual([{ file: "sounds/nethack/sa2_xpleveldown.wav", volume: 1 }]);
  expect(soundsFor("nethack", effect("door_open"))).toEqual([]);
  expect(soundsFor("nethack", achievement("splashscreen"))).toEqual([]);
});

test("an instrument plays each note in turn, or its one sound", () => {
  expect(soundsFor("nethack", notes(74, "CEG")).map((s) => s.file)).toEqual([
    "sounds/nethack/sound_Wooden_Flute_C.wav",
    "sounds/nethack/sound_Wooden_Flute_E.wav",
    "sounds/nethack/sound_Wooden_Flute_G.wav",
  ]);
  expect(soundsFor("nethack", notes(117, "CCC"))).toEqual([{ file: "sounds/nethack/sound_Drum_Of_Earthquake.wav", volume: 0.5 }]);
  expect(soundsFor("nethack", notes(1, "C"))).toEqual([]);
});

test("every NetHack sound has an event that plays it, and every file played is one NetHack has", () => {
  const events = [
    ...EFFECTS.map((name) => effect(name)),
    achievement("xplevelup"),
    achievement("xpleveldown"),
    ...Array.from({ length: 128 }, (_, i) => notes(i, "ABCDEFG")),
  ];
  const played = new Set(events.flatMap((e) => soundsFor("nethack", e)).map((s) => s.file.replace("sounds/nethack/", "").replace(/\.wav$/, "")));
  const shipped = readdirSync(WAV).filter((f) => f.endsWith(".uu")).map((f) => f.replace(/\.uu$/, ""));
  expect([...played].sort()).toEqual(shipped.sort());
});
