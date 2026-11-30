import { useEffect, useState } from "preact/hooks";
import { type Period, PERIODS, periodStart } from "../../port/high-scores";
import { scoresAddress } from "../../port/modes";
import { type BoardEntry, loadBoard } from "../server/public-data";
import { ScoreTable } from "./ScoreTable";

const TABS: Record<Period, string> = { all: "All Time", month: "This Month", today: "Today" };

const EMPTY: Record<Period, string> = {
  all: "No one is on the high scores yet. You hear the footsteps of a guard on patrol.",
  month: "No one has finished a game this month yet.",
  today: "No one has finished a game today yet.",
};

/** Everyone's best online games, of all time, this month or today, as the server's replay scored them. */
export function HighScores({ period, yourHandle }: { period: Period; yourHandle: string | null }) {
  const [boards, setBoards] = useState<Partial<Record<Period, BoardEntry[] | "failed">>>({});
  useEffect(() => {
    if (Array.isArray(boards[period])) return;
    loadBoard(period).then(
      (entries) => setBoards((b) => ({ ...b, [period]: entries })),
      (e) => {
        console.warn("couldn't load the high scores", e);
        setBoards((b) => ({ ...b, [period]: "failed" }));
      },
    );
  }, [period]);
  const board = boards[period];
  const now = new Date();
  const start = periodStart(period, now);
  const label = period === "all" ? "All time" : period === "today" ? "Today" : now.toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" });
  const since =
    start &&
    (period === "today"
      ? `Games that ended since midnight UTC, which was ${start.toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} your time.`
      : `Games that ended since ${start.toLocaleDateString(undefined, { day: "numeric", month: "long", timeZone: "UTC" })}, midnight UTC.`);
  return (
    <main class="page-main">
      <div class="page-head">
        <h1>High Scores</h1>
        <nav aria-label="Period">
          <ul class="periods">
            {PERIODS.map((p) => (
              <li key={p}>
                <a href={p === "all" ? scoresAddress() : `${scoresAddress()}?when=${p}`} aria-current={p === period ? "page" : undefined}>
                  {TABS[p]}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <section class="frame" aria-labelledby="board-label">
        <h2 class="frame-label" id="board-label">
          {label}
        </h2>
        {since ? <p class="period-note">{since}</p> : null}
        {board === undefined ? null : board === "failed" ? (
          <p class="empty" role="alert">
            Can't reach the server right now. Try again in a moment.
          </p>
        ) : board.length ? (
          <ScoreTable rows={board} player yourHandle={yourHandle} />
        ) : (
          <p class="empty">{EMPTY[period]}</p>
        )}
      </section>
    </main>
  );
}
