import { expect, test } from "vitest";
import { KNOWN } from "../../src/online/public-paths";

test("the site passes through only the public addresses the server answers", () => {
  const game = "00000000-0000-4000-8000-000000000001";
  for (const path of ["/v1/leaderboard.json", "/v1/leaderboard/month.json", "/v1/leaderboard/today.json", `/v1/games/${game}.json`, `/v1/games/${game}/story.json`, `/v1/games/${game}/card.png`, "/v1/games/AAAAAAAAQACAAAAAAAAAAQ.json"])
    expect(KNOWN.test(path), path).toBe(true);
  for (const path of ["/v1/leaderboard/year.json", "/v1/leaderboard/month.json/x", "/v1/leaderboardmonth.json", "/v1/leaderboard.json?x=1", "/v1/games/nope.json", "/v1/elsewhere"])
    expect(KNOWN.test(path), path).toBe(false);
});
