import { type ComponentType, render } from "preact";
import { useLayoutEffect } from "preact/hooks";
import { LocationProvider, Route, Router, lazy, useLocation } from "preact-iso";
import { homeAddress, isGamePage, keepLastMode, lastMode, placeOf, rootMode, routedLinks } from "./port/modes";
import { holdOffUpdates, registerServiceWorker } from "./sw/register";
import { LoadFailed } from "./ui/LoadFailed";
import { NotFound } from "./ui/NotFound";
import "./styles.css";

// a game page is always a document of its own, and holds off a new version from its load, before its own code arrives
const opened = placeOf(location.pathname);
if (opened && isGamePage(opened.page)) {
  holdOffUpdates();
  registerServiceWorker();
}

/** A page whose code loads when it's first shown, or says it couldn't. */
const onDemand = <P,>(load: () => Promise<ComponentType<P>>) =>
  lazy(() =>
    load().catch((e: unknown): ComponentType<P> => {
      console.warn("couldn't load the page", e);
      return LoadFailed;
    }),
  );

const ModePages = onDemand(() => import("./ui/Landing").then((m) => m.ModePages));
const GamePage = onDemand(() => import("./ui/GamePage").then((m) => m.GamePage));

function Door() {
  const { route } = useLocation();
  // replace, so Back from the home doesn't come here to be sent on again
  useLayoutEffect(() => route(homeAddress(rootMode()), true), []);
  return null;
}

// read before this visit is kept, so a first visit opens the help
const RETURNING = lastMode() !== null;

function ModePage({ path }: { path: string }) {
  const place = placeOf(path);
  // kept at once, as the page may be left before its own code has loaded
  useLayoutEffect(() => {
    if (place) keepLastMode(place.mode);
  }, [place?.mode]);
  if (!place) return <NotFound />;
  return isGamePage(place.page) ? <GamePage mode={place.mode} page={place.page} /> : <ModePages mode={place.mode} page={place.page} handle={place.handle} returning={RETURNING} />;
}

render(
  <LocationProvider scope={routedLinks(location.pathname)}>
    <Router>
      <Route path="/" component={Door} />
      <Route path="/:mode/:page?" component={ModePage} />
      <Route path="/:mode/:page/:handle" component={ModePage} />
      <Route default component={NotFound} />
    </Router>
  </LocationProvider>,
  document.getElementById("app")!,
);
