// Plays the built Linux app through tauri-driver (W3C WebDriver): node tests/app/smoke.ts <app binary or AppImage>
// It needs tauri-driver starting on 4444 and a display, which CI gives it with xvfb-run.
import process from "node:process";

const BASE = "http://127.0.0.1:4444";
const app = process.argv[2];
if (!app) throw new Error("usage: node tests/app/smoke.ts <app binary or AppImage>");

async function call(method: string, path: string, body?: unknown): Promise<any> {
  const response = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = (await response.json().catch(() => ({}))) as { value?: unknown };
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${JSON.stringify(json.value).slice(0, 400)}`);
  return json.value;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function poll<T>(what: string, get: () => Promise<T>, timeout = 30_000): Promise<T> {
  const end = Date.now() + timeout;
  for (;;) {
    const value = await get().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(250);
  }
}

await poll("tauri-driver", async () => (await fetch(`${BASE}/status`)).ok);
const { sessionId } = await call("POST", "/session", { capabilities: { alwaysMatch: { "tauri:options": { application: app } } } });
const session = `/session/${sessionId}`;
const run = (script: string, ...args: unknown[]) => call("POST", `${session}/execute/sync`, { script, args });
const until = <T>(what: string, script: string, timeout?: number) => poll<T>(what, () => run(script), timeout);
const windows = (): Promise<string[]> => call("GET", `${session}/window/handles`);

const CTRL = "";
const ESCAPE = "";
/** Real key presses, through WebKit's own input: each a key, or [modifier, key]. */
async function press(...keys: (string | [string, string])[]) {
  const actions = keys.flatMap((k) =>
    typeof k === "string"
      ? [{ type: "keyDown", value: k }, { type: "keyUp", value: k }]
      : [{ type: "keyDown", value: k[0] }, { type: "keyDown", value: k[1] }, { type: "keyUp", value: k[1] }, { type: "keyUp", value: k[0] }],
  );
  await call("POST", `${session}/actions`, { actions: [{ type: "key", id: "keyboard", actions }] });
  await call("DELETE", `${session}/actions`);
}

const messages = (): Promise<string> => run("return document.querySelector('.messages')?.innerText ?? ''");
const turn = (): Promise<string | null> =>
  run("return [...document.querySelectorAll('.stat')].find((s) => s.querySelector('.stat-label')?.innerText.trim() === 'T')?.querySelector('.stat-value')?.innerText ?? null");
const clickButton = (pattern: string) => run("const b = [...document.querySelectorAll('button')].find((b) => new RegExp(arguments[0]).test(b.innerText)); b?.click(); return !!b", pattern);
/** A real click on the link, as a player's: WebKit opens no window for a click made by script. */
async function clickLink(text: string): Promise<boolean> {
  const found = await call("POST", `${session}/element`, { using: "link text", value: text }).catch(() => null);
  if (!found) return false;
  await call("POST", `${session}/element/${Object.values(found)[0]}/click`, {});
  return true;
}

/** Answers what the game asks until it waits for a command: the picker's own Play key, yes, or Escape. */
async function untilPlaying() {
  for (let i = 0; i < 30; i++) {
    const shown = await until<string>("the game or a dialog", "return document.querySelector('.app[data-commanding]') ? 'playing' : document.querySelector('[role=dialog]')?.innerText ?? null");
    if (shown === "playing") return;
    const text = shown.toLowerCase();
    await press(text.includes("choose your character") || text.includes("shall i pick") || text.includes("is this ok") ? "y" : ESCAPE);
    await sleep(500);
  }
  throw new Error("the game never waited for a command");
}

const checks: [string, () => Promise<void>][] = [
  ["it opens on the offline home, with no way online", async () => {
    await until("the offline home", "return [...document.querySelectorAll('button')].some((b) => /^(Play|Continue) Offline/.test(b.innerText))");
    const path = await run("return location.pathname");
    if (path !== "/offline/") throw new Error(`opened at ${path}`);
    if (await run("return /Go Online|Play online/i.test(document.body.innerText)")) throw new Error("the page offers online play");
  }],
  ["the licence notices open in a window of the app's, with the crates' and libraries' licences", async () => {
    const main = (await windows())[0];
    // the home's footer links them, as About does
    if (!(await clickLink("other open source software"))) throw new Error("no link to the notices");
    const opened = await poll("a second window", async () => (await windows()).find((w) => w !== main));
    await call("POST", `${session}/window`, { handle: opened });
    try {
      const text = await until<string>("the notices", "return document.body?.innerText.length > 1000 && document.body.innerText", 15_000);
      for (const part of ["The downloadable app for Linux", "tauri 2.", "Shared libraries in the nethack.app AppImage"])
        if (!text.includes(part)) throw new Error(`the notices lack "${part}"`);
    } finally {
      await call("DELETE", `${session}/window`);
      await call("POST", `${session}/window`, { handle: main });
    }
  }],
  ["a link to another site opens no window of the app's", async () => {
    const before = (await windows()).length;
    if (!(await clickLink("nethack.org"))) throw new Error("no link to nethack.org");
    await sleep(1500);
    const after = (await windows()).length;
    if (after !== before) throw new Error(`${after - before} more windows`);
  }],
  ["a game starts, its core running in its worker", async () => {
    // a name kept from an earlier run is changed first, as a returning player would
    await clickButton("^Change Name$");
    await until("the name box", "return !!document.querySelector('input')");
    await run("const i = document.querySelector('input'); i.value = 'Smoke'; i.dispatchEvent(new Event('input', { bubbles: true }))");
    await clickButton("^(Play|Continue) Offline");
    await untilPlaying();
    if (!/welcome to NetHack/.test(await messages())) throw new Error(`no welcome: ${await messages()}`);
  }],
  ["typed keys reach the game", async () => {
    const before = await turn();
    await press("2", "0", "s");
    await poll("time to pass", async () => (await turn()) !== before, 15_000);
  }],
  ["Ctrl-T, which a browser keeps for itself, reaches the game", async () => {
    await press([CTRL, "t"]);
    // ^T is #teleport: a character who can't says so, one who can is asked where to
    await until("the game's answer to ^T", "return /teleport|spell|where do you want/i.test((document.querySelector('.messages')?.innerText ?? '').split('\\n').slice(-3).join(' ') + (document.querySelector('[role=dialog]')?.innerText ?? ''))", 10_000);
    await press(ESCAPE);
    await untilPlaying();
  }],
  ["the game comes back after the window reloads", async () => {
    const before = await turn();
    await run("window.beforeReload = true; location.reload()");
    await until("the reload", "return !window.beforeReload && document.readyState === 'complete'");
    const shown = await until<string>("the game or the home", "return document.querySelector('.app[data-commanding]') ? 'game' : [...document.querySelectorAll('button')].some((b) => /^Continue Offline/.test(b.innerText)) ? 'home' : null");
    if (shown === "home") await clickButton("^Continue Offline");
    await untilPlaying();
    const after = await turn();
    if (after !== before) throw new Error(`turn ${before} came back as ${after}`);
  }],
];

let failed = 0;
for (const [name, check] of checks) {
  try {
    await check();
    console.log(`ok   ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}: ${(e as Error).message}`);
  }
}
await call("DELETE", session).catch(() => {});
process.exit(failed ? 1 : 0);
