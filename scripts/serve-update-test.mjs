// Serves dist/ for the update test. GET /__next-version makes sw.js differ, as a new deploy would.
// GET /__pace?ms=<n> sends each file in 64 KB parts that far apart, as a slow connection would; /__pace alone sends at once.
// GET /__fail?path=<path> answers that file with an error; /__fail alone stops. /__failed says how many times it has.
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm", ".png": "image/png", ".jpg": "image/jpeg", ".bmp": "image/bmp", ".txt": "text/plain" };
const port = Number(process.argv[2]);
let version = 1;
let paceMs = 0;
let failing = null;
let failed = 0;
const PART = 64 * 1024;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

createServer(async (req, res) => {
  const path = normalize(new URL(req.url, "http://x").pathname);
  const params = new URL(req.url, "http://x").searchParams;
  if (path === "/__next-version") {
    version++;
    return res.end(String(version));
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
    // as the host does, an address with no file is the app's
    const file = join("dist", path.endsWith("/") ? `${path}index.html` : path);
    let body = await readFile(file).catch((e) => (extname(path) ? Promise.reject(e) : readFile(join("dist", "index.html"))));
    if (path === "/sw.js") body = body.toString().replace(/const VERSION = "([^"]*)"/, `const VERSION = "$1-v${version}"`);
    res.writeHead(200, { "content-type": TYPES[extname(path) || ".html"] ?? "application/octet-stream", "cache-control": "no-cache" });
    if (!paceMs || path === "/sw.js") return res.end(body);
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
