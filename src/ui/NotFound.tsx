import { useTitle } from "./title";

export function NotFound() {
  useTitle("Nothing here · nethack.app");
  return (
    <div class="landing">
      <header class="landing-bar">
        <a class="landing-title" href="/">
          nethack.app
        </a>
      </header>
      <main class="legal">
        <h1>A trap door opens up under you!</h1>
        <p>There's nothing at this address.</p>
        <p>
          <a href="/">Back to nethack.app</a>
        </p>
      </main>
    </div>
  );
}
