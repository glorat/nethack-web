// Plays the built Linux app through tauri-driver (W3C WebDriver): node tests/app/smoke.ts <app binary>
// It needs tauri-driver listening on 4444 and a display, which CI gives it with xvfb-run.

const BASE = "http://127.0.0.1:4444";
const app = process.argv[2];
if (!app) throw new Error("usage: node tests/app/smoke.ts <app binary>");

async function call(method: string, path: string, body?: unknown): Promise<any> {
  const response = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = (await response.json().catch(() => ({}))) as { value?: unknown };
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${JSON.stringify(json.value).slice(0, 400)}`);
  return json.value;
}

const { sessionId } = await call("POST", "/session", { capabilities: { alwaysMatch: { "tauri:options": { application: app } } } });
const session = `/session/${sessionId}`;
const run = (script: string, ...args: unknown[]) => call("POST", `${session}/execute/sync`, { script, args });
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function until<T>(what: string, script: string, timeout = 30_000): Promise<T> {
  const end = Date.now() + timeout;
  for (;;) {
    const value = await run(script).catch(() => null);
    if (value) return value as T;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(250);
  }
}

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
  ["a game starts, its core running in its worker", async () => {
    // a name kept from an earlier run is changed first, as a returning player would
    await run("[...document.querySelectorAll('button')].find((b) => b.innerText === 'Change Name')?.click()");
    await until("the name box", "return !!document.querySelector('input')");
    await run("const i = document.querySelector('input'); i.value = 'Smoke'; i.dispatchEvent(new Event('input', { bubbles: true }))");
    await run("[...document.querySelectorAll('button')].find((b) => /^(Play|Continue) Offline/.test(b.innerText)).click()");
    await untilPlaying();
    if (!/welcome to NetHack/.test(await messages())) throw new Error(`no welcome: ${await messages()}`);
  }],
  ["typed keys reach the game", async () => {
    const before = await turn();
    await press("2", "0", "s");
    await until("the search to end", "return !!document.querySelector('.app[data-commanding]')");
    await sleep(1000);
    const after = await turn();
    if (before === after) throw new Error(`the turn stayed ${before}`);
  }],
  ["Ctrl-T, which a browser keeps for itself, reaches the game", async () => {
    const before = await messages();
    await press([CTRL, "t"]);
    await sleep(1500);
    if ((await messages()) === before && !(await run("return !!document.querySelector('[role=dialog]')"))) throw new Error("the game heard nothing");
    await press(ESCAPE);
    await untilPlaying();
  }],
  ["the game comes back after the window reloads", async () => {
    const before = await turn();
    await run("location.reload()");
    await sleep(1000);
    const shown = await until<string>("the game or the home", "return document.querySelector('.app[data-commanding]') ? 'game' : [...document.querySelectorAll('button')].some((b) => /^Continue Offline/.test(b.innerText)) ? 'home' : null");
    if (shown === "home") await run("[...document.querySelectorAll('button')].find((b) => /^Continue Offline/.test(b.innerText)).click()");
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
