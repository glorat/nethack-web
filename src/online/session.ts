// An online game, from the page's side: the server holds it, and answers for what the core can't decide.
// Offline games never come here. Asking waits as long as it takes, and never makes up an answer.

import { fromBase64, namedBones } from "../port/debug-package";
import { COMPAT_VERSION, OUTDATED } from "./compat";
import { homeAddress, playAddress } from "../port/modes";
import { lastTurnIn } from "../port/recording";
import { isRuleset, LEGACY_RULESET, RULESETS, type Ruleset } from "../port/rulesets";
import type { SeedReply } from "../protocol";

const RETRY_MS = 5000;
/** The server has answered, and asking again won't change that. */
const FINAL = /^functions\/(?:not-found|invalid-argument|permission-denied|unauthenticated)$/;

export interface Build {
  version: string;
  core: string;
}

export interface GameStart {
  name: string;
  /** What a new game is played on; a game coming back is on its own. */
  ruleset: Ruleset;
  utcOffset: number;
  options: string;
  config: string;
  build: Build;
}

export interface OnlineGame {
  game: string;
  ruleset: Ruleset;
  utcOffset: number;
  options: string;
  config: string;
  /** The recording so far, which writing carries on from. */
  recording: string;
  /** The server's time, for the clock until the next seed. */
  now: number;
}

/** A game as the server sends it back, which names no ruleset for a game from before rulesets. */
type ServerGame = Omit<OnlineGame, "ruleset"> & { ruleset?: string };

export interface GameSummary {
  game: string;
  name: string;
  ruleset: Ruleset;
  startedAt: number;
  lastPlayedAt: number;
}

export interface OnlineDeps {
  listGames(input: { sentAt: number }): Promise<{ games: (Omit<GameSummary, "ruleset"> & { ruleset?: string })[] }>;
  /** `compat`, here and in `resumeGame`, is this page's `COMPAT_VERSION`. */
  startGame(input: GameStart & { compat: number; sentAt: number }): Promise<{ game: string; utcOffset: number; options: string; config: string; now: number }>;
  /**
   * The game named, or the player's latest unfinished one under this name; null if there isn't one. `rulesets` are
   * those this page can play: the server refuses a game on a ruleset not among them.
   */
  resumeGame(input: { game?: string; name: string; build: Build; rulesets: string[]; compat: number; sentAt: number }): Promise<ServerGame | null>;
  seed(input: { game: string; turn: number; inject?: boolean; sentAt: number }): Promise<{ seed: number; now: number; validTurns: number; askAheadTurns: number }>;
  bones(input: { game: string; level: string; sentAt: number }): Promise<{ bones: string | null }>;
  bonesFile(input: { hash: string; sentAt: number }): Promise<{ bones: string } | null>;
  now(): number;
  /** Whether play is held up waiting for the server. */
  waiting(on: boolean): void;
}

export class OnlineSession {
  private game = "";
  /** The last turn in the recording, or 0 before the first: what a seed is asked for. */
  private turn = 0;
  /** The answer for the turn, which the rest of the turn's seeds count up from. */
  private base: { turn: number; seed: number; now: number; validTurns: number; askAheadTurns: number; used: number } | null = null;

  constructor(private readonly deps: OnlineDeps) {}

  /** The game asked for, or the player's latest unfinished one, or if there's none or `fresh` is set, a new one. */
  async open(start: GameStart, want: { game?: string; fresh?: boolean }): Promise<OnlineGame> {
    const { name, build } = start;
    const found = want.fresh ? null : await this.untilAnswered(() => this.deps.resumeGame({ ...(want.game ? { game: want.game } : {}), name, build, rulesets: [...RULESETS], compat: COMPAT_VERSION, sentAt: this.deps.now() }));
    const game = found
      ? { ...found, ruleset: playable(found.ruleset) }
      : { ...(await this.untilAnswered(() => this.deps.startGame({ ...start, compat: COMPAT_VERSION, sentAt: this.deps.now() }))), ruleset: start.ruleset, recording: "" };
    this.game = game.game;
    this.turn = lastTurnIn(game.recording) ?? 0;
    return game;
  }

  /** The core's next seed for the turn the recording is on, or the answer for `inject`, to inject. */
  async seed(inject?: number): Promise<SeedReply> {
    const { game } = this;
    if (inject !== undefined) return this.untilAnswered(() => this.deps.seed({ game, turn: inject, inject: true, sentAt: this.deps.now() }));
    const { turn } = this;
    if (this.base?.turn !== turn) {
      const answer = await this.untilAnswered(() => this.deps.seed({ game, turn, sentAt: this.deps.now() }));
      this.base = { turn, ...answer, used: 0 };
    }
    const { seed, now, validTurns, askAheadTurns } = this.base;
    return { seed: (seed + this.base.used++) >>> 0, now, validTurns, askAheadTurns };
  }

  /** The bones waiting for a level the core is making, by its file name, or null for none. */
  async bones(level: string): Promise<Uint8Array | null> {
    const { game } = this;
    const { bones } = await this.untilAnswered(() => this.deps.bones({ game, level, sentAt: this.deps.now() }));
    return bones === null ? null : fromBase64(bones);
  }

  /** The bones a recording loaded, by hash, for replaying it; any the server doesn't have are left out. */
  async bonesFor(recording: string): Promise<Record<string, Uint8Array>> {
    const found = await Promise.all(
      namedBones(recording).map(async (hash) => [hash, await this.untilAnswered(() => this.deps.bonesFile({ hash, sentAt: this.deps.now() }))] as const),
    );
    return Object.fromEntries(found.flatMap(([hash, file]) => (file ? [[hash, fromBase64(file.bones)]] : [])));
  }

  /** More of the recording, or the whole of it when the game comes back, which says what turn it is. */
  recorded(text: string): void {
    this.turn = lastTurnIn(text) ?? this.turn;
  }

  private async untilAnswered<T>(ask: () => Promise<T>): Promise<T> {
    for (let held = false; ; held = true) {
      try {
        const answer = await ask();
        if (held) this.deps.waiting(false);
        return answer;
      } catch (e) {
        if (FINAL.test((e as { code?: string }).code ?? "")) throw e;
        console.warn("the server didn't answer", e);
        if (!held) this.deps.waiting(true);
        await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
      }
    }
  }
}

/** The ruleset of a game the server sent back, which names none for a game from before rulesets. */
function playable(ruleset: string | undefined): Ruleset {
  const named = ruleset ?? LEGACY_RULESET;
  if (!isRuleset(named)) throw new Error(`the game is played on ${named}, which this page can't play`);
  return named;
}

/** App Check said no, as opposed to not being reached. The SDK won't ask again for a day after a 403 or 404; other answers it retries. */
export function appCheckRefused(e: unknown): boolean {
  const { code, customData } = (e ?? {}) as { code?: string; customData?: { httpStatus?: unknown } };
  const status = Number(customData?.httpStatus);
  return (code === "appCheck/initial-throttle" || code === "appCheck/throttled") && (status === 403 || status === 404);
}

/** The online home, saying why an online game ended there. */
export function refusedAddress(): string {
  return `${homeAddress("online")}?refused`;
}

/** The server won't start or resume a game for a page this old. */
export function outdated(e: unknown): boolean {
  const { code, details } = (e ?? {}) as { code?: string; details?: { reason?: unknown } };
  return code === "functions/invalid-argument" && details?.reason === OUTDATED;
}

/** The online home, which moves to the new version, saying why the game page sent the player there. */
export function outdatedAddress(): string {
  return `${homeAddress("online")}?outdated`;
}

/** An address for the online game page: a new game on a ruleset, or `game` to go back to one. */
export function onlineAddress(name: string, to: { ruleset: Ruleset; game?: string }): string {
  const params = new URLSearchParams({ name, ruleset: to.ruleset });
  if (to.game) params.set("game", to.game);
  else params.set("new", "");
  return `${playAddress("online")}?${params}`;
}

/** The games a player can go back to on this page; asking waits for no one, as the page can offer to try again. */
export function loadGames(deps: Pick<OnlineDeps, "listGames" | "now">): Promise<GameSummary[]> {
  return deps.listGames({ sentAt: deps.now() }).then((answer) =>
    answer.games.flatMap(({ ruleset = LEGACY_RULESET, ...game }) => (isRuleset(ruleset) ? [{ ...game, ruleset }] : [])),
  );
}
