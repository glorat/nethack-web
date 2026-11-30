import { useEffect, useRef, useState } from "preact/hooks";
import { scoresAddress } from "../../port/modes";
import { ascended } from "../results";
import { loadPlayer, type PlayerRecord } from "../server/public-data";
import { shareAddress } from "../share";
import { ScoreTable } from "./ScoreTable";
import { useTitle } from "../../ui/title";

const day = (at: number) => new Date(at).toLocaleDateString(undefined, { dateStyle: "medium", timeZone: "UTC" });

/** A player's public record: what they've scored, how they've got on, and what they've earned. */
export function Profile({ handle, yourHandle }: { handle: string; yourHandle: string | null }) {
  const [record, setRecord] = useState<PlayerRecord | null | "failed" | undefined>(undefined);
  useEffect(() => {
    loadPlayer(handle).then(setRecord, (e) => {
      console.warn("couldn't load a player's record", e);
      setRecord("failed");
    });
  }, []);
  // as the player chose it, whatever case the address has
  useTitle(`${record && record !== "failed" ? record.handle : handle} · nethack.app · Online`);
  if (record === undefined) return <main class="page-main" />;
  if (record === null || record === "failed")
    return (
      <main class="page-main">
        <section class="frame" aria-labelledby="player-missing">
          <h1 class="frame-label" id="player-missing">
            {handle}
          </h1>
          <p class="empty" role={record === "failed" ? "alert" : undefined}>
            {record === "failed" ? "Can't reach the server right now. Try again in a moment." : "There's no player by that name."}
          </p>
          <p>
            <a href={scoresAddress()}>All High Scores</a>
          </p>
        </section>
      </main>
    );
  const mine = yourHandle !== null && yourHandle.toLowerCase() === record.handle.toLowerCase();
  const best = record.top[0]?.result.points;
  return (
    <main class="page-main">
      <div class="page-head">
        <h1>
          {record.handle}
          {mine ? <small> (you)</small> : null}
          {record.since !== undefined ? <small> Playing since {day(record.since)}</small> : null}
        </h1>
        <a href={scoresAddress()}>All High Scores</a>
      </div>
      <section class="frame" aria-labelledby="record-label">
        <h2 class="frame-label" id="record-label">
          Record
        </h2>
        <dl class="summary">
          <div>
            <dt>Games scored</dt>
            <dd>{record.games.toLocaleString()}</dd>
          </div>
          <div>
            <dt>Ascensions</dt>
            <dd>{record.ascensions.toLocaleString()}</dd>
          </div>
          <div>
            <dt>Best</dt>
            <dd>{best?.toLocaleString() ?? "–"}</dd>
          </div>
          <div>
            <dt>Achievements</dt>
            <dd>{record.achievements.length.toLocaleString()}</dd>
          </div>
        </dl>
      </section>
      {record.progress.length > 1 ? (
        <section class="frame" aria-labelledby="progress-label">
          <h2 class="frame-label" id="progress-label">
            Progress
          </h2>
          <ProgressChart record={record} />
        </section>
      ) : null}
      <section class="frame" aria-labelledby="top-label">
        <h2 class="frame-label" id="top-label">
          Top games {record.games > record.top.length ? <small>{`${record.top.length} of ${record.games.toLocaleString()}`}</small> : null}
        </h2>
        {record.top.length ? <ScoreTable rows={record.top.map((g) => ({ ...g, handle: record.handle }))} player={false} yourHandle={null} /> : <p class="empty">No scored games yet.</p>}
      </section>
      {record.achievements.length ? (
        <section class="frame" aria-labelledby="earned-label">
          <h2 class="frame-label" id="earned-label">
            Achievements
          </h2>
          <EarnedAchievements earned={record.achievements} />
        </section>
      ) : null}
    </main>
  );
}

/** What a player has earned, each group in the order they first earned something in it. */
function EarnedAchievements({ earned }: { earned: PlayerRecord["achievements"] }) {
  const groups = new Map<string, PlayerRecord["achievements"]>();
  for (const a of earned) groups.set(a.group, [...(groups.get(a.group) ?? []), a]);
  return (
    <>
      {[...groups].map(([group, items]) => (
        <div class="ach-group" key={group}>
          <h3>{group}</h3>
          <ul class="achievements">
            {items.map((a) => (
              <li key={a.id} class="earned">
                <strong>{a.name}</strong>
                <span>{a.description}</span>
                <small>
                  {day(a.at)}, in <a href={shareAddress("", a.game)}>this game</a>
                </small>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}

const H = 240;
const PAD = { left: 48, right: 12, top: 12, bottom: 28 };
const compact = (n: number) => n.toLocaleString(undefined, { notation: "compact" });

/** Points for each scored game by when it ended, on a log scale, with the best so far as a step line. */
function ProgressChart({ record }: { record: PlayerRecord }) {
  // drawn at the frame's own width, so its text stays the page's size on a phone too
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(1040);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const seen = new ResizeObserver(() => setW(Math.max(280, Math.round(el.clientWidth))));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  const games = record.progress
    .filter(([at, points]) => Number.isFinite(at) && Number.isFinite(points))
    .map(([at, points]) => ({ at, points: Math.max(points, 1) }))
    .sort((a, b) => a.at - b.at);
  const won = new Set(record.top.filter((g) => ascended(g.result) && g.endedAt !== undefined).map((g) => g.endedAt));
  if (games.length < 2) return null;
  const first = games[0].at;
  const last = Math.max(games[games.length - 1].at, first + 86_400_000);
  const low = Math.floor(Math.log10(Math.min(...games.map((g) => g.points))));
  const high = Math.max(low + 1, Math.ceil(Math.log10(Math.max(...games.map((g) => g.points)))));
  const x = (at: number) => PAD.left + ((at - first) / (last - first)) * (W - PAD.left - PAD.right);
  const y = (points: number) => PAD.top + (1 - (Math.log10(points) - low) / (high - low)) * (H - PAD.top - PAD.bottom);
  const ticks = Array.from({ length: high - low + 1 }, (_, i) => 10 ** (low + i));
  const labels = Math.max(2, Math.min(6, Math.floor(W / 150)));
  const dayOf = (d: number) => new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
  // a day named once, at the first label that falls on it
  const dates = Array.from({ length: labels }, (_, i) => first + ((last - first) * i) / (labels - 1)).filter((d, i, all) => i === 0 || dayOf(d) !== dayOf(all[i - 1]));
  let best = 0;
  let path = "";
  for (const g of games) {
    if (g.points <= best) continue;
    path += path ? `H${x(g.at).toFixed(1)}V${y(g.points).toFixed(1)}` : `M${x(g.at).toFixed(1)} ${y(g.points).toFixed(1)}`;
    best = g.points;
  }
  path += `H${x(last).toFixed(1)}`;
  const label = `Points for each of ${record.handle}'s ${games.length.toLocaleString()} scored games from ${day(first)} to ${day(games[games.length - 1].at)}, on a log scale, best ${best.toLocaleString()}.`;
  return (
    <div ref={box}>
      <svg class="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        {ticks.map((t) => (
          <g key={t}>
            <line class="grid" x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} />
            <text class="axis" x={PAD.left - 8} y={y(t) + 4} text-anchor="end">
              {compact(t)}
            </text>
          </g>
        ))}
        {dates.map((d, i) => (
          <text key={d} class="axis" x={x(d)} y={H - 8} text-anchor={i === 0 ? "start" : i === dates.length - 1 ? "end" : "middle"}>
            {dayOf(d)}
          </text>
        ))}
        <path class="best" d={path} />
        {/* ascensions last, so no other game's dot covers one */}
        {[...games.filter((g) => !won.has(g.at)), ...games.filter((g) => won.has(g.at))].map((g, i) => (
          <circle key={i} class={won.has(g.at) ? "dot won" : "dot"} cx={x(g.at).toFixed(1)} cy={y(g.points).toFixed(1)} r={won.has(g.at) ? 6 : 3.5} />
        ))}
      </svg>
      <ul class="legend" aria-hidden="true">
        <li>
          <i class="k-dot" />A game
        </li>
        <li>
          <i class="k-won" />
          Ascended
        </li>
        <li>
          <i class="k-best" />
          Best so far
        </li>
      </ul>
    </div>
  );
}
