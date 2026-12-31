/// <reference types="vitest/config" />
import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import vue from "@vitejs/plugin-vue";
import { parse as parseYaml } from "yaml";
import { type Head, pageHeads } from "./src/port/site-pages";
import { DEFAULT_RULESET } from "./src/port/offered-rulesets";
import type { CoreFiles } from "./src/port/cores";
import { RULESETS, type Ruleset } from "./src/port/rulesets";
import { DEFAULT_TILE_SET, TILE_SETS } from "./src/port/tilesets";
import { type BundledPackage, thirdPartyNotices, unshippable } from "./scripts/third-party-notices";

function publicFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return publicFiles(path);
    // _routes.json is the host's, not served
    return ["README", "social.jpg", "_routes.json"].includes(name) || name.startsWith(".") ? [] : [path];
  });
}

/** Few players use these, so the worker keeps each once it's used rather than fetching them all in advance. */
const ON_USE = [
  ...TILE_SETS.filter((s) => s !== DEFAULT_TILE_SET).flatMap((s) => (s.core ? RULESETS.map((r) => `cores/${r}/${s.file}`) : [`tiles/${s.file}`])),
  "fonts/JuliaMono-Regular.ttf",
];
/** And every sound, as a game plays few of them. */
const onUse = (f: string) => ON_USE.includes(f) || f.startsWith("sounds/");

/** The HTML files Vite builds, by directory: the app, which the host answers every other address with, and the legal pages. */
const PAGES = ["", "terms/", "privacy/"];

const CORE_PARTS = ["js", "wasm"] as const;

/** Each built core's two files, named for a hash of both, so a page never pairs one build's nethack.js with another's nethack.wasm. */
function hashedCores(): Record<Ruleset, CoreFiles> {
  return Object.fromEntries(
    RULESETS.map((r) => {
      const read = CORE_PARTS.map((part) => readFileSync(new URL(`./public/cores/${r}/nethack.${part}`, import.meta.url)));
      const hash = createHash("sha256");
      for (const file of read) hash.update(file);
      const name = `nethack.${hash.digest("hex").slice(0, 12)}`;
      return [r, { js: { name: `${name}.js`, bytes: read[0].byteLength }, wasm: { name: `${name}.wasm`, bytes: read[1].byteLength } }];
    }),
  ) as Record<Ruleset, CoreFiles>;
}

/** The dev server and the headless tests load the cores as build:wasm writes them. */
const UNHASHED: CoreFiles = { js: { name: "nethack.js", bytes: 0 }, wasm: { name: "nethack.wasm", bytes: 0 } };
const isCoreFile = (f: string) => /^cores\/[^/]+\/nethack\.[^/]*(js|wasm)$/.test(f);

/** Copies of the app the build writes, one for each of a mode's pages, with that page's own head. */
const APP_COPIES = pageHeads();

const attribute = (text: string) => text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

/** The app's page with another page's title, description and address in its head. */
function withHead(app: string, directory: string, head: Head): string {
  let page = app;
  const replace = (pattern: RegExp, to: string) => {
    if (!pattern.test(page)) throw new Error(`index.html has no ${pattern}`);
    page = page.replace(pattern, to);
  };
  const site = /<meta property="og:url" content="([^"]*)"/.exec(app)?.[1] ?? "";
  replace(/<title>[^<]*<\/title>/, `<title>${attribute(head.title)}</title>`);
  for (const key of ['name="description"', 'property="og:description"'])
    replace(new RegExp(`<meta ${key} content="[^"]*"`), `<meta ${key} content="${attribute(head.description)}"`);
  replace(/<meta property="og:title" content="[^"]*"/, `<meta property="og:title" content="${attribute(head.title)}"`);
  replace(/<meta property="og:url" content="[^"]*"/, `<meta property="og:url" content="${attribute(new URL(directory, site).href)}"`);
  return page;
}

/** The app's page without the landing pages' fonts, which a game page doesn't use. */
function withoutFontPreloads(app: string): string {
  const preloads = /\s*<link rel="preload" as="font"[^>]*>/g;
  if (!preloads.test(app)) throw new Error("index.html preloads no fonts");
  return app.replace(preloads, "");
}

/** Writes the app's copies, so a link preview, which runs no script, finds each page's own head. */
function appCopies(): Plugin {
  let outDir = "";
  return {
    name: "nethack-app-copies",
    apply: "build",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    writeBundle() {
      const app = readFileSync(join(outDir, "index.html"), "utf8");
      for (const [directory, head, game] of APP_COPIES) {
        mkdirSync(join(outDir, directory), { recursive: true });
        writeFileSync(join(outDir, directory, "index.html"), withHead(game ? withoutFontPreloads(app) : app, directory, head));
      }
    },
  };
}

/** Emits sw.js with a precache list of everything the built game loads but the cores, which it emits under hashed names. */
function serviceWorker(cores: Record<Ruleset, CoreFiles>): Plugin {
  let publicDir = "";
  let outDir = "";
  return {
    name: "nethack-service-worker",
    apply: "build",
    configResolved(config) {
      publicDir = config.publicDir;
      outDir = resolve(config.root, config.build.outDir);
    },
    // after Vite's own, which drops the empty chunk of each page whose script another page shares
    generateBundle: { order: "post", handler(_options, bundle) {
      const publicPaths = publicFiles(publicDir).map((f) => relative(publicDir, f).split("\\").join("/")).filter((f) => !isCoreFile(f));
      const coreFiles = RULESETS.flatMap((r) => CORE_PARTS.map((part) => `cores/${r}/${cores[r][part].name}`));
      for (const r of RULESETS) for (const part of CORE_PARTS) this.emitFile({ type: "asset", fileName: `cores/${r}/${cores[r][part].name}`, source: readFileSync(join(publicDir, `cores/${r}/nethack.${part}`)) });
      const bytes = (f: string) => {
        const output = bundle[f];
        if (!output) return statSync(join(publicDir, f)).size;
        return output.type === "chunk" ? Buffer.byteLength(output.code) : typeof output.source === "string" ? Buffer.byteLength(output.source) : output.source.byteLength;
      };
      // each copy of the app is about the size of the app, as only its head differs
      const pages: [string, number][] = [...PAGES.map((page): [string, number] => [page, bytes(`${page}index.html`)]), ...APP_COPIES.map(([directory]): [string, number] => [directory, bytes("index.html")])];
      const precache = new Map<string, number>([
        ...pages.map(([page, size]): [string, number] => [`./${page}`, size]),
        ...Object.keys(bundle).filter((f) => !/\.(map|html)$/.test(f) && !isCoreFile(f)).map((f): [string, number] => [`./${f}`, bytes(f)]),
        ...publicPaths.filter((f) => !onUse(f)).map((f): [string, number] => [`./${f}`, bytes(f)]),
      ]);
      const hash = createHash("sha256");
      for (const f of Object.values(bundle)) hash.update(f.type === "chunk" ? f.code : f.source);
      for (const f of publicFiles(publicDir)) hash.update(readFileSync(f));
      // the pages aren't in the bundle yet, and an unchanged sw.js would never fetch them again
      for (const page of PAGES) hash.update(readFileSync(new URL(`./${page}index.html`, import.meta.url)));
      hash.update(JSON.stringify(APP_COPIES));
      const source = readFileSync(new URL("./src/sw/sw.js", import.meta.url), "utf8");
      const hostPaths = (JSON.parse(readFileSync(join(publicDir, "_routes.json"), "utf8")) as { include: string[] }).include.map((p) => p.replace(/\*$/, ""));
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: `const PRECACHE = ${JSON.stringify([...precache.keys()])};\nconst PRECACHE_BYTES = ${JSON.stringify([...precache.values()])};\nconst ON_USE = ${JSON.stringify(publicPaths.filter(onUse).map((f) => `./${f}`))};\nconst VERSION = "${hash.digest("hex").slice(0, 12)}";\nconst HOST_PATHS = ${JSON.stringify(hostPaths)};\nconst CORE_FILES = ${JSON.stringify(coreFiles.map((f) => `./${f}`))};\n${source}`,
      });
    } },
    // Vite copies the cores as build:wasm names them, which nothing in the build asks for
    writeBundle() {
      for (const r of RULESETS) for (const part of CORE_PARTS) rmSync(join(outDir, `cores/${r}/nethack.${part}`), { force: true });
    },
  };
}

/** The landing pages' fonts at fixed addresses, for the game pages that Pages Functions render outside Vite. */
function shareFonts(): Plugin {
  const FONTS = ["vt323/files/vt323-latin-400-normal.woff2", "ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2", "ibm-plex-mono/files/ibm-plex-mono-latin-600-normal.woff2"];
  return {
    name: "nethack-share-fonts",
    apply: "build",
    generateBundle() {
      for (const font of FONTS) {
        this.emitFile({ type: "asset", fileName: `fonts/${font.split("/").pop()}`, source: readFileSync(new URL(`./node_modules/@fontsource/${font}`, import.meta.url)) });
      }
    },
  };
}

/** The landing pages' fonts, fetched with the page rather than once its code has loaded and drawn text in them. */
function preloadFonts(): Plugin {
  const FONTS = ["vt323-latin-400-normal.woff2", "ibm-plex-mono-latin-400-normal.woff2", "ibm-plex-mono-latin-600-normal.woff2"];
  let base = "/";
  return {
    name: "nethack-preload-fonts",
    apply: "build",
    configResolved(config) {
      base = config.base;
    },
    transformIndexHtml: {
      order: "post",
      // the app's page; the legal pages don't use them
      handler(_html, { path, bundle }) {
        if (!bundle || path !== "/index.html") return;
        return FONTS.map((font) => {
          const asset = Object.values(bundle).find((f) => f.type === "asset" && f.names.includes(font) && f.fileName.startsWith("assets/"));
          if (!asset) throw new Error(`the bundle has no ${font}`);
          return { tag: "link", attrs: { rel: "preload", as: "font", type: "font/woff2", href: `${base}${asset.fileName}`, crossorigin: "" }, injectTo: "head" as const };
        });
      },
    },
  };
}

/** Reads a YAML file in as its data, so no YAML parser ships to players. */
function yamlData(): Plugin {
  return {
    name: "nethack-yaml",
    transform(text, id) {
      if (!id.endsWith(".yaml")) return null;
      return { code: `export default ${JSON.stringify(parseYaml(text))};`, map: null };
    },
  };
}

const coreFile = (ruleset: Ruleset, path: string) => readFileSync(new URL(`./cores/${ruleset}/${path}`, import.meta.url), "utf8");

/** "5.0.0", from the core's patchlevel.h. */
function nethackVersion(ruleset: Ruleset): string {
  const header = coreFile(ruleset, "include/patchlevel.h");
  const level = (name: string) => header.match(new RegExp(`#define ${name} (\\d+)`))?.[1] ?? "0";
  return [level("VERSION_MAJOR"), level("VERSION_MINOR"), level("PATCHLEVEL")].join(".");
}

/** The Guidebook's paragraph on each role and race, by the name it opens with ("Valkyries"), from "What is going on here?". */
function guidebookCharacters(): [string, string][] {
  const guidebook = coreFile(DEFAULT_RULESET, "doc/Guidebook.mn");
  const section = guidebook.split(/^\.hn 1$/m).find((s) => s.startsWith("\nWhat is going on here?"));
  if (!section) throw new Error("the Guidebook has no \"What is going on here?\" section");
  return section.split(/^\.pg.*$/m).flatMap((paragraph): [string, string][] => {
    const name = paragraph.match(/^\s*\\fI([^\\]+)\\fP/)?.[1];
    return name ? [[name, paragraph.replace(/\\f[IPB]/g, "").replace(/\s+/g, " ").trim()]] : [];
  });
}

function coreCommit(ruleset: Ruleset): string {
  try {
    return execSync(`git -C cores/${ruleset} rev-parse --short HEAD`, { cwd: new URL(".", import.meta.url), encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}

const NOTICES = "third-party-licenses.txt";
const BUNDLED = ".vite/licenses.json";

/**
 * Writes third-party-licenses.txt: the notices in licenses/ for what isn't an npm package, then one for each npm package
 * the build bundles. A package under a licence the site doesn't ship ends the build.
 */
function thirdPartyLicenses(): Plugin {
  const handWritten = () => readFileSync(new URL("./licenses/not-from-npm.txt", import.meta.url), "utf8");
  return {
    name: "nethack-third-party-licenses",
    // the dev server has no bundle to list, so it shows the hand-written notices alone
    configureServer(server) {
      server.middlewares.use(`/${NOTICES}`, (_req, res) => {
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.end(handWritten());
      });
    },
    generateBundle: {
      order: "post",
      handler(_options, bundle) {
        const data = bundle[BUNDLED];
        if (!data || data.type !== "asset") return this.error(`Vite wrote no ${BUNDLED}, so the notices can't be written`);
        delete bundle[BUNDLED];
        const packages = JSON.parse(String(data.source)) as BundledPackage[];
        const problems = unshippable(packages);
        if (problems.length) this.error(`can't ship: ${problems.join("; ")}`);
        const apache = readFileSync(new URL("./licenses/apache-2.0.txt", import.meta.url), "utf8");
        this.emitFile({ type: "asset", fileName: NOTICES, source: thirdPartyNotices(handWritten(), packages, apache) });
      },
    },
  };
}

export default defineConfig(({ command }) => {
  const cores = command === "build" ? hashedCores() : null;
  return {
    define: {
      __CORES__: JSON.stringify(Object.fromEntries(RULESETS.map((r) => [r, { version: nethackVersion(r), commit: coreCommit(r), ...(cores?.[r] ?? UNHASHED) }]))),
      __GUIDEBOOK_CHARACTERS__: JSON.stringify(guidebookCharacters()),
    },
    plugins: [vue(), yamlData(), shareFonts(), preloadFonts(), thirdPartyLicenses(), ...(cores ? [serviceWorker(cores)] : []), appCopies()],
    // the core sources the front end and tests read, from the core new games are played on
    resolve: { alias: { "@default-core": fileURLToPath(new URL(`./cores/${DEFAULT_RULESET}`, import.meta.url)) } },
    worker: { format: "es" },
    // in production the site's Pages Functions put the server's public data here; in development, the emulator's
    server: { proxy: { "/v1/": { target: "http://127.0.0.1:5299", rewrite: (path) => `/demo-nethack/europe-west1/publicData${path}` } } },
    build: {
      license: { fileName: BUNDLED },
      rollupOptions: {
        input: Object.fromEntries(PAGES.map((page) => [page.replaceAll("/", "-") || "root", new URL(`./${page}index.html`, import.meta.url).pathname])),
      },
    },
    test: {
      include: ["tests/unit/**/*.test.ts", "tests/headless/**/*.test.ts"],
    },
  };
});
