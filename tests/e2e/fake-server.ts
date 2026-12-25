import { type BrowserContext, type Page } from "@playwright/test";

export const PROD = "http://127.0.0.1:5198/";
export const RECAPTCHA = "https://www.google.com/recaptcha/enterprise.js*";
export const FAKE_RECAPTCHA = `window.grecaptcha = { enterprise: {
  ready: (f) => f(),
  render: (_, options) => { window.solved = options.callback; return 1; },
  execute: async () => { window.solved(); return "recaptcha-token"; },
} };`;

export const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };

/** Answers for the real project, so that a production build can play. Returns the App Check header each service got. */
export async function fakeServer(page: Page | BrowserContext): Promise<Map<string, string | undefined>> {
  const seen = new Map<string, string | undefined>();
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
  const answer = (pattern: string, service: string, body: (call: { method?: string; input?: { options?: string; config?: string } }) => object) =>
    page.route(pattern, (route) => {
      const request = route.request();
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      seen.set(service, request.headers()["x-firebase-appcheck"]);
      return route.fulfill({ json: body(request.postDataJSON().data ?? {}), headers: cors });
    });
  const jwtPart = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const idToken = `${jwtPart({ alg: "none" })}.${jwtPart({ sub: "player", exp: 4102444800 })}.x`;
  await answer("https://identitytoolkit.googleapis.com/**", "auth", () => ({ idToken, refreshToken: "r", expiresIn: "3600", localId: "player", users: [{ localId: "player" }] }));
  await answer("https://firestore.googleapis.com/**", "firestore", () => ({ writeResults: [{}], commitTime: new Date().toISOString() }));
  await answer("https://europe-west1-nethack-web-server.cloudfunctions.net/{user,publicApi}", "functions", ({ method, input }) => {
    const now = Math.floor(Date.now() / 1000);
    const answers: Record<string, object> = {
      listGames: { games: [] },
      profile: { signedIn: false, handle: null, request: null },
      leaderboard: { entries: [] },
      startGame: { game: "game", utcOffset: 0, options: input?.options, config: input?.config, now },
      seed: { seed: 1, now, validTurns: 1000, askAheadTurns: 5 },
      bones: { bones: null },
    };
    return { result: answers[method!] };
  });
  return seen;
}

/** A reCAPTCHA that passes, and the App Check token it earns. */
export async function fakeAppCheck(page: Page | BrowserContext): Promise<void> {
  await page.route(RECAPTCHA, (route) => route.fulfill({ contentType: "text/javascript", body: FAKE_RECAPTCHA }));
  await page.route("https://content-firebaseappcheck.googleapis.com/**", (route) =>
    route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: cors }) : route.fulfill({ json: { token: "app-check-token", ttl: "3600s" }, headers: cors }),
  );
}
