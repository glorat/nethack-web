import { useEffect, useState } from "preact/hooks";
import { afterPlayer, ascended, type LeaderboardEntry } from "../results";
import { loadLeaderboard } from "../server/api";
import { shareAddress } from "../share";
import { playerAddress, scoresAddress } from "../../port/modes";

/** The home shows the top of the list; the rest is on the high scores page. */
const SHOWN = 10;

const endedOn = (at: number) => new Date(at).toLocaleDateString(undefined, { dateStyle: "medium" });

/** Everyone's best online games, as the server's replay scored them: the top few, and the way to the rest. */
export function Leaderboard({ reload }: { reload: number }) {
  const [entries, setEntries] = useState<LeaderboardEntry[] | null>(null);
  useEffect(() => {
    loadLeaderboard().then(setEntries, (e) => console.warn("couldn't load the leaderboard", e));
  }, [reload]);
  if (!entries) return null;
  return (
    <section class="frame landing-device" aria-labelledby="high-scores">
      <h2 class="frame-label" id="high-scores">
        High scores
      </h2>
      {entries.length ? (
        <>
          <div class="leaderboard-head" aria-hidden="true">
            <small>No</small>
            <small>Points</small>
            <small>Name</small>
          </div>
          <ol class="device-scores leaderboard">
          {entries.slice(0, SHOWN).map((entry, i) => (
            <li key={i} class={[ascended(entry.result) && "ascended", entry.yours && "yours"].filter(Boolean).join(" ") || undefined}>
              <small>{i + 1}</small>
              <strong>{entry.result.points?.toLocaleString() ?? "–"}</strong>
              <span>
                {entry.handle ? <a href={playerAddress(entry.handle)}>{entry.handle}</a> : "Anonymous"}
                {afterPlayer(entry).startsWith("(") ? " " : ""}
                {/* the rest of the line opens the game */}
                {entry.game ? <a href={shareAddress("", entry.game)}>{afterPlayer(entry)}</a> : afterPlayer(entry)}
                {entry.yours ? <em> (yours)</em> : null}
              </span>
              <small>{entry.endedAt !== undefined ? endedOn(entry.endedAt) : null}</small>
            </li>
          ))}
          </ol>
          <a class="more-link" href={scoresAddress()}>
            All High Scores
          </a>
        </>
      ) : (
        <p>No one is on the high scores yet. You hear the footsteps of a guard on patrol.</p>
      )}
    </section>
  );
}
