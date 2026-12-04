import { afterEach, expect, test, vi } from "vitest";

const started: string[] = [];
const fetched = new Map<string, () => void>();

class FakeAudio {
  state = "running";
  currentTime = 0;
  destination = {};
  resume = () => Promise.resolve();
  decodeAudioData = (name: string) => Promise.resolve({ duration: 1, name });
  createBufferSource() {
    const source = {
      buffer: null as { name: string } | null,
      playbackRate: { value: 1 },
      connect: (next: unknown) => next,
      start: () => started.push(source.buffer!.name),
    };
    return source;
  }
  createGain = () => ({ gain: { value: 1 }, connect: (next: unknown) => next });
  createStereoPanner = () => ({ pan: { value: 0 }, connect: (next: unknown) => next });
}

function stubAudio() {
  started.length = 0;
  fetched.clear();
  vi.stubGlobal("AudioContext", FakeAudio);
  // each file arrives when the test lets it
  vi.stubGlobal("fetch", (url: string) => {
    const name = url.split("/").pop()!;
    return new Promise((resolve) => fetched.set(name, () => resolve({ ok: true, arrayBuffer: () => name })));
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

test("a sound already loaded waits behind an earlier one still loading, so they play in the order they came", async () => {
  stubAudio();
  const { playSounds, preloadSounds } = await import("../../src/ui/sounds");
  const preloaded = preloadSounds(["death.m4a"]);
  fetched.get("death.m4a")!();
  await preloaded;

  const hit = playSounds([{ file: "hit.m4a", volume: 1 }]);
  const death = playSounds([{ file: "death.m4a", volume: 1 }]);
  expect(started).toEqual([]);
  fetched.get("hit.m4a")!();
  await Promise.all([hit, death]);
  expect(started).toEqual(["hit.m4a", "death.m4a"]);
});

test("a sound already loaded starts at once when nothing is loading ahead of it", async () => {
  stubAudio();
  const { playSounds, preloadSounds } = await import("../../src/ui/sounds");
  const preloaded = preloadSounds(["death.m4a"]);
  fetched.get("death.m4a")!();
  await preloaded;

  void playSounds([{ file: "death.m4a", volume: 1 }]);
  expect(started).toEqual(["death.m4a"]);
});
