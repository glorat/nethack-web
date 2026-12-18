import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { LogUploader, MAX_BATCH, type UploadNotice, type WriteResult } from "../../src/online/upload";
import { rebuildRecording } from "../rebuild-recording";

const GAME = "game-1";
const numbered = (n: number, from = 1) => Array.from({ length: n }, (_, i) => `1 k ${from + i}`);
const text = (lines: string[]) => `${lines.join("\n")}\n`;

class Server {
  batches = new Map<string, { lines: string; sentAt: number }>();
  /** What the next writes do: "down" fails, "lost" stores but says it failed. */
  next: ("down" | "lost")[] = [];
  writes: string[] = [];
  async write(id: string, lines: string, sentAt: number): Promise<WriteResult> {
    this.writes.push(id);
    const fault = this.next.shift();
    if (fault === "down") return "failed";
    if (this.batches.has(id)) return "exists";
    this.batches.set(id, { lines, sentAt });
    return fault === "lost" ? "failed" : "stored";
  }
  rebuilt(): string {
    return rebuildRecording([...this.batches].sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, b]) => ({ id, lines: b.lines })));
  }
}

let server: Server;
let notices: (UploadNotice | null)[];
const uploader = (sent = 0) =>
  new LogUploader({ now: () => 1000, notice: (n) => notices.push(n), write: (_game, id, lines, sentAt) => server.write(id, lines, sentAt) }, GAME, sent);

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  server = new Server();
  notices = [];
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test("lines are sent in one batch a second after the first of them", async () => {
  const up = uploader();
  up.add(numbered(2), true);
  await vi.advanceTimersByTimeAsync(500);
  up.add(numbered(1, 3), true);
  await vi.advanceTimersByTimeAsync(499);
  expect(server.writes).toEqual([]);
  await vi.advanceTimersByTimeAsync(1);
  expect(server.writes).toEqual(["0001-0000000001"]);
  expect(server.rebuilt()).toBe(text(numbered(3)));
  expect(server.batches.get("0001-0000000001")!.sentAt).toBe(1000);
});

test("lines from a game that's over go at once, not a second later", async () => {
  const up = uploader();
  up.add(numbered(2), true);
  up.add(numbered(1, 3), true, true);
  await vi.advanceTimersByTimeAsync(0);
  expect(server.writes).toEqual(["0001-0000000001"]);
  expect(server.rebuilt()).toBe(text(numbered(3)));
});

test("steady play still sends", async () => {
  const up = uploader();
  for (let i = 1; i <= 10; i++) {
    up.add([`1 k ${i}`], true);
    await vi.advanceTimersByTimeAsync(300);
  }
  expect(server.writes.length).toBeGreaterThan(1);
});

test("new lines don't put off a retry", async () => {
  const up = uploader();
  server.next = ["down"];
  up.add(numbered(1), true);
  await vi.advanceTimersByTimeAsync(1000);
  for (let i = 0; i < 6; i++) {
    up.add(numbered(1, 2 + i), true);
    await vi.advanceTimersByTimeAsync(1000);
  }
  expect(server.batches.size).toBeGreaterThan(0);
});

test("a batch only ever ends where the core stopped to wait", async () => {
  const up = uploader();
  up.add(numbered(2), false);
  await vi.advanceTimersByTimeAsync(5000);
  expect(server.writes).toEqual([]);
  up.add([], true);
  await vi.advanceTimersByTimeAsync(1000);
  expect(server.rebuilt()).toBe(text(numbered(2)));
});

test("a failed write says so, is tried again exactly, and later lines wait for a later batch", async () => {
  const up = uploader();
  server.next = ["down"];
  up.add(numbered(2), true);
  await vi.advanceTimersByTimeAsync(1000);
  expect(notices).toEqual(["unsent"]);
  up.add(numbered(1, 3), true);
  await vi.advanceTimersByTimeAsync(5000);
  expect(notices.at(-1)).toBeNull();
  expect(server.batches.get("0001-0000000001")!.lines).toBe(numbered(2).join("\n"));
  expect(server.rebuilt()).toBe(text(numbered(3)));
});

test("a batch stored whose answer was lost counts as sent when tried again", async () => {
  const up = uploader();
  server.next = ["lost"];
  up.add(numbered(2), true);
  await vi.advanceTimersByTimeAsync(1000);
  await vi.advanceTimersByTimeAsync(5000);
  up.add(numbered(1, 3), true);
  await vi.advanceTimersByTimeAsync(1000);
  expect(notices.at(-1)).toBeNull();
  expect(server.rebuilt()).toBe(text(numbered(3)));
});

test("a first write that finds its batch there means someone else is playing, and stops", async () => {
  server.batches.set("0001-0000000003", { lines: "1 k other", sentAt: 1 });
  const up = uploader(2);
  up.before(text(numbered(2)));
  up.add(numbered(1, 3), true);
  await vi.advanceTimersByTimeAsync(1000);
  expect(notices).toEqual(["elsewhere"]);
  up.add(numbered(1, 4), true);
  await vi.advanceTimersByTimeAsync(10000);
  expect(server.writes).toHaveLength(1);
});

test("a game that comes back carries on from what the server holds", async () => {
  let up = uploader();
  up.add(numbered(3), true);
  await vi.advanceTimersByTimeAsync(1000);
  up = uploader(3);
  up.before(text(numbered(3)));
  up.add(["1 back", ...numbered(1, 4)], true);
  await vi.advanceTimersByTimeAsync(1000);
  expect(server.writes).toEqual(["0001-0000000001", "0001-0000000004"]);
  expect(server.rebuilt()).toBe(text([...numbered(3), "1 back", "1 k 4"]));
});

test("a game that ended is sent at once, whole, and retried while the page lasts", async () => {
  const up = uploader();
  up.add(numbered(2), false);
  server.next = ["down"];
  up.finished(text([...numbered(2), "1 end over"]));
  await vi.advanceTimersByTimeAsync(0);
  expect(notices).toEqual(["unsent"]);
  await vi.advanceTimersByTimeAsync(5000);
  expect(server.rebuilt()).toBe(text([...numbered(2), "1 end over"]));
});

test("a long backlog is split to fit a batch, and goes straight on", async () => {
  const line = `1 l "${"x".repeat(100 * 1024)}"`;
  const up = uploader();
  up.add([line, line, line], true);
  await vi.advanceTimersByTimeAsync(1000);
  expect(server.writes).toEqual(["0001-0000000001", "0001-0000000003"]);
  expect(server.rebuilt()).toBe(text([line, line, line]));
});

test("a long backlog is split only where the core waited, never before a line it reads partway through a command", async () => {
  const answer = `1 l "${"x".repeat(150 * 1024)}"`;
  // sized so the key, the answer and this fill a batch to within a line of the seed after them
  const check = `1 = ${"x".repeat(MAX_BATCH - 4 - 19 - 150 * 1024)}`;
  const lines = ["1 k 106", answer, check, "1 seed 7", "1 k 107"];
  expect(["1 k 106", answer, check].join("\n").length).toBeLessThanOrEqual(MAX_BATCH);
  expect(["1 k 106", answer, check, "1 seed 7"].join("\n").length).toBeGreaterThan(MAX_BATCH);
  const up = uploader();
  up.add(lines, true);
  await vi.advanceTimersByTimeAsync(1000);
  // the seed is read partway through the command after the answer, so the batch ends where the core waited for it
  expect(server.writes).toEqual(["0001-0000000001", "0001-0000000002", "0001-0000000005"]);
  expect(server.rebuilt()).toBe(text(lines));
});

test("a line too long for any batch stops the upload rather than being refused for good", async () => {
  const up = uploader();
  up.add(["x".repeat(MAX_BATCH + 1)], true);
  await vi.advanceTimersByTimeAsync(10000);
  expect(server.writes).toEqual([]);
});

test("a session's last lines go at once, and settling waits for them", async () => {
  const up = uploader();
  let settled = false;
  up.add(["1 k 1"], true);
  void up.settled().then(() => (settled = true));
  await vi.advanceTimersByTimeAsync(10);
  expect(settled).toBe(false);
  up.add(["1 end save"], true);
  await vi.advanceTimersByTimeAsync(0);
  expect(settled).toBe(true);
  expect(server.rebuilt()).toBe(text(["1 k 1", "1 end save"]));
});

test("settling doesn't wait for an upload that has stopped", async () => {
  server.batches.set("0001-0000000001", { lines: "other", sentAt: 1 });
  const up = uploader();
  let settled = false;
  up.add(["1 end save"], true);
  void up.settled().then(() => (settled = true));
  await vi.advanceTimersByTimeAsync(0);
  expect(settled).toBe(true);
});

test("the last batch is the one holding the last line, once everything has reached the server", async () => {
  const up = uploader();
  expect(up.lastBatch()).toBeNull();
  up.add(numbered(2), true);
  await vi.advanceTimersByTimeAsync(1000);
  expect(up.lastBatch()).toBe("0001-0000000001");
  server.next = ["down"];
  up.finished(text([...numbered(2), "1 end over"]));
  await vi.advanceTimersByTimeAsync(0);
  expect(up.lastBatch()).toBeNull();
  await vi.advanceTimersByTimeAsync(5000);
  expect(up.lastBatch()).toBe("0001-0000000003");
});

test("there's no last batch once another tab has the game", async () => {
  const other = uploader();
  server.batches.set("0001-0000000001", { lines: "1 x", sentAt: 0 });
  other.finished(text(["1 end over"]));
  await vi.advanceTimersByTimeAsync(0);
  expect(other.lastBatch()).toBeNull();
});
