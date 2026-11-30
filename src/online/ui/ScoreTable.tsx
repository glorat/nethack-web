import { ascended } from "../results";
import type { BoardEntry } from "../server/public-data";
import { shareAddress } from "../share";
import { playerAddress } from "../../port/modes";

// in UTC, as the boards' days are, so a game on today's board ended today
const endedOn = (at: number) => new Date(at).toLocaleDateString(undefined, { dateStyle: "medium", timeZone: "UTC" });

/**
 * Games as the core's own high score list shows them, No and Points first, then who played and how it ended. `player`
 * adds a column for the handle, and marks the viewer's own games by theirs.
 */
export function ScoreTable({ rows, player, yourHandle }: { rows: BoardEntry[]; player: boolean; yourHandle: string | null }) {
  return (
    <div class="table-wrap">
      <table class="scores">
        <thead>
          <tr>
            <th class="num">No</th>
            <th class="num">Points</th>
            {player ? <th>Name</th> : null}
            <th class="character">Character</th>
            <th>How it ended</th>
            <th class="num turns-col">Turns</th>
            <th class="when-col">Ended, UTC</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => {
            const { result } = row;
            const character = [result.role, result.race].filter(Boolean).join("-");
            const turns = result.turns?.toLocaleString();
            const ended = row.endedAt !== undefined ? endedOn(row.endedAt) : "";
            const mine = player && yourHandle !== null && row.handle === yourHandle;
            const ending = result.death ?? "ended";
            // what a phone has no columns for, under the player or how it ended
            const folded = <span class="sub">{[character, turns && `turn ${turns}`, ended].filter(Boolean).join(", ")}</span>;
            return (
              <tr key={row.game ?? i} class={[ascended(result) && "won", mine && "yours"].filter(Boolean).join(" ") || undefined}>
                <td class="num rank">{i + 1}</td>
                <td class="num points">{result.points?.toLocaleString() ?? "–"}</td>
                {player ? (
                  <td class="who">
                    {row.handle ? <a href={playerAddress(row.handle)}>{row.handle}</a> : <span class="anon">Anonymous</span>}
                    {mine ? <span class="you"> (you)</span> : null}
                    {folded}
                  </td>
                ) : null}
                <td class="character">{character}</td>
                <td>
                  {row.game ? (
                    <a class="ended" href={shareAddress("", row.game)}>
                      {ending}
                    </a>
                  ) : (
                    <span class="ended">{ending}</span>
                  )}
                  {player ? null : folded}
                </td>
                <td class="num turns-col">{turns}</td>
                <td class="when when-col">{ended}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
