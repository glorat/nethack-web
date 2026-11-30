import { WIKI_URL } from "../../port/describe";

/** How to play, open for a first visit. */
export function Help({ open }: { open: boolean }) {
  return (
    <details class="frame landing-help" open={open}>
      <summary>
        <h2 class="frame-label">New to NetHack?</h2>
      </summary>
      <ul>
        <li>
          Move with the arrow keys or <kbd>h</kbd> <kbd>j</kbd> <kbd>k</kbd> <kbd>l</kbd>, and <kbd>y</kbd> <kbd>u</kbd> <kbd>b</kbd> <kbd>n</kbd> for diagonals.
        </li>
        <li>Click the map to walk somewhere, and right-click to look at it.</li>
        <li>Every command is in the menus, with its key beside it.</li>
        <li>
          <kbd>?</kbd> opens the game's help, and <kbd>S</kbd> saves and brings you back here.
        </li>
      </ul>
      <p>
        The{" "}
        <a href={WIKI_URL} target="_blank" rel="noopener">
          NetHack Wiki
        </a>{" "}
        covers everything.
      </p>
    </details>
  );
}
