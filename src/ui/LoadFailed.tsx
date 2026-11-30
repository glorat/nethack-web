import { useTitle } from "./title";

/** In place of a page whose code couldn't be fetched. */
export function LoadFailed() {
  useTitle("nethack.app");
  return (
    <div class="landing">
      <header class="landing-bar">
        <a class="landing-title" href="/">
          nethack.app
        </a>
      </header>
      <main class="legal">
        <div role="alert">
          <h1>This page didn't load</h1>
          <p>Check your connection, then try again.</p>
        </div>
        <p>
          <button type="button" class="primary" onClick={() => location.reload()}>
            Try Again
          </button>
        </p>
      </main>
    </div>
  );
}
