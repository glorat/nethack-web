// Asks the core what's wrong with an options file, from a core of its own that reads the file as a new game
// would and is then dropped, so the game in play isn't touched.
import { CONFIG_FILE } from "./worker/game";
import type { CreateCore, NetHackModule } from "./worker/memory";
import { cores } from "./kept-cores";
import { coreFiles, locateCoreFile } from "./port/cores";
import type { Ruleset } from "./port/rulesets";

/** What the core says is wrong with a line of an options file, as a sentence; line is null if it doesn't say which. */
export interface ConfigProblem {
  line: number | null;
  message: string;
}

/** The core's "line<TAB>message" lines, line 0 when it doesn't know, some messages with a full stop and some without. */
export function configProblems(text: string): ConfigProblem[] {
  return text
    .split("\n")
    .filter(Boolean)
    .map((row) => {
      const tab = row.indexOf("\t");
      const line = Number(row.slice(0, tab));
      const message = row.slice(tab + 1);
      return { line: line > 0 ? line : null, message: /[.!?]$/.test(message) ? message : `${message}.` };
    });
}

export async function checkConfig(createModule: CreateCore, moduleOptions: { ruleset: string } & Record<string, unknown>, config: string): Promise<ConfigProblem[]> {
  const m = await createModule({
    ...moduleOptions,
    noInitialRun: true,
    print: () => {},
    printErr: () => {},
    preRun: [(core: NetHackModule) => core.FS.writeFile(CONFIG_FILE, config)],
  });
  return configProblems(m.ccall("nhweb_check_config", "string", [], []) as string);
}

/** As checkConfig, with a ruleset's core. */
export async function checkOptionsFile(ruleset: Ruleset, config: string): Promise<ConfigProblem[]> {
  // fetched as a game would, so it's kept for one; if it can't be, the import below fails as it would have
  await cores[ruleset].ready();
  const { default: createModule } = (await import(/* @vite-ignore */ coreFiles(ruleset).script)) as { default: CreateCore };
  return checkConfig(createModule, { ruleset, locateFile: locateCoreFile(ruleset) }, config);
}
