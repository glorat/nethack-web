// Serves dist/ for the update test. GET /__next-version makes sw.js differ, as a new deploy would.
// GET /__pace?ms=<n> sends each file but the cores in 64 KB parts that far apart, as a slow connection would; /__pace alone sends at once.
// GET /__fail?path=<path> answers that file with an error; /__fail alone stops. /__failed says how many times it has.
// GET /__next-version?core=<ruleset> also gives that ruleset's core a new name, as a version that changes it would;
// GET /__cores goes back to the built names.
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm", ".png": "image/png", ".jpg": "image/jpeg", ".bmp": "image/bmp", ".txt": "text/plain" };
const port = Number(process.argv[2]);
let version = 1;
let paceMs = 0;
let failing = null;
let failed = 0;
/** Each core name given out in place of a built one, and the built one it stands for. */
const renamed = new Map();
/** A ruleset's core name, as the build gave it, from the core files it lists in sw.js. */
function builtName(ruleset) {
  const files = JSON.parse(/const CORE_FILES = (\[.*?\]);/.exec(readFileSync(join("dist", "sw.js"), "utf8"))[1]);
  const file = files.find((f) => f.startsWith(`./cores/${ruleset}/`));
  return file.slice(file.lastIndexOf("/") + 1, file.lastIndexOf("."));
}
const PART = 64 * 1024;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

createServer(async (req, res) => {
  const path = normalize(new URL(req.url, "http://x").pathname);
  const params = new URL(req.url, "http://x").searchParams;
  if (path === "/__next-version") {
    version++;
    const core = params.get("core");
    if (core) {
      const built = builtName(core);
      renamed.set(`${built}-v${version}`, built);
    }
    return res.end(String(version));
  }
  if (path === "/__cores") {
    renamed.clear();
    return res.end();
  }
  if (path === "/__pace") {
    paceMs = Number(params.get("ms") ?? 0);
    return res.end(String(paceMs));
  }
  if (path === "/__fail") {
    failing = params.get("path");
    return res.end(String(failing));
  }
  if (path === "/__failed") return res.end(String(failed));
  if (path === failing) {
    failed++;
    res.writeHead(500);
    return res.end();
  }
  try {
    const base = path.slice(path.lastIndexOf("/") + 1);
    const name = base.slice(0, base.lastIndexOf("."));
    const asked = renamed.has(name) ? path.replace(`/${name}.`, `/${renamed.get(name)}.`) : path;
    // a renamed core is gone by its built name, as a deploy that changed it leaves it
    const gone = [...renamed.values()].includes(name);
    const file = join("dist", gone ? "missing" : asked.endsWith("/") ? `${asked}index.html` : asked);
    // as the host does, an address with no file is the app's, even one that names a file
    let found = true;
    let body = await readFile(file).catch(() => ((found = false), readFile(join("dist", "index.html"))));
    if (path === "/sw.js") body = Buffer.from(body.toString().replace(/const VERSION = "([^"]*)"/, `const VERSION = "$1-v${version}"`));
    // every page and script of the new version names its renamed core by the new name
    if (found && /\.(js|html)$|\/$/.test(file) && !/\/cores\//.test(file)) for (const [given, built] of renamed) body = Buffer.from(body.toString().replaceAll(built, given));
    res.writeHead(200, { "content-type": TYPES[found ? extname(asked) || ".html" : ".html"] ?? "application/octet-stream", "cache-control": "no-cache" });
    // a core is no part of a version's download, and comes at once
    if (!paceMs || path === "/sw.js" || path.startsWith("/cores/")) return res.end(body);
    for (let at = 0; at < body.length && !res.destroyed; at += PART) {
      res.write(body.subarray(at, at + PART));
      await wait(paceMs);
    }
    res.end();
  } catch {
    res.writeHead(404);
    res.end();
  }
}).listen(port, "127.0.0.1");
