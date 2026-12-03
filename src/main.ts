import { PiniaColada } from "@pinia/colada";
import { createPinia } from "pinia";
import { createApp } from "vue";
import { createRouter, createWebHistory, RouterView } from "vue-router";
import { homeAddress, isGamePage, placeOf, rootMode, routedLinks } from "./port/modes";
import { holdOffUpdates, registerServiceWorker } from "./sw/register";
// before any component, so the components' own styles come after the shared ones
import "./styles.css";
import SitePage from "./ui/SitePage.vue";

const opened = placeOf(location.pathname);
// the app has no online pages: one asked for by address is left for the offline home before anything of it starts
const leaving = __OFFLINE_APP__ && opened?.mode === "online";
if (leaving) location.replace(homeAddress("offline"));
// a game page is always a document of its own, and holds off a new version from its load, before its own code arrives
if (opened && isGamePage(opened.page)) {
  holdOffUpdates();
  registerServiceWorker();
}

const router = createRouter({
  history: createWebHistory(),
  routes: [
    // replacing the root, so Back from the home doesn't come here to be sent on again
    { path: "/", redirect: () => homeAddress(rootMode()) },
    { path: "/:path(.*)*", component: SitePage },
  ],
});

// a link to one of this page's own routed pages moves within the page; the browser follows any other
const scope = routedLinks(location.pathname);
addEventListener("click", (e: MouseEvent) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.button !== 0) return;
  const link = e.composedPath().find((el): el is HTMLAnchorElement => el instanceof HTMLAnchorElement && !!el.href);
  const href = link?.getAttribute("href");
  if (!link || !href || link.origin !== location.origin || href.startsWith("#") || !/^(_?self)?$/i.test(link.target) || !scope.test(href) || link.download) return;
  e.preventDefault();
  void router.push(link.href.replace(location.origin, ""));
});

if (!leaving)
  createApp(RouterView)
    .use(router)
    .use(createPinia())
    // what's shown is asked for again when it's shown again, not when the window is focused or the connection comes back
    .use(PiniaColada, { queryOptions: { refetchOnWindowFocus: false, refetchOnReconnect: false } })
    .mount("#app");
