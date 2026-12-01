<!-- The page for the address: a mode's game, or its other pages in their frame, or nothing there. -->
<script lang="ts">
import { lastMode } from "../port/modes";

// read before this visit is kept, so a first visit opens the help
const RETURNING = lastMode() !== null;
</script>

<script setup lang="ts">
import { type Component, computed, defineAsyncComponent, watch } from "vue";
import { useRoute } from "vue-router";
import { isGamePage, keepLastMode, placeOf } from "../port/modes";
import LoadFailed from "./LoadFailed.vue";
import NotFound from "./NotFound.vue";

/** A page whose code loads when it's first shown, or says it couldn't. */
const onDemand = (load: () => Promise<Component>) =>
  defineAsyncComponent(() =>
    load().catch((e: unknown) => {
      console.warn("couldn't load the page", e);
      return LoadFailed;
    }),
  );

const ModePages = onDemand(() => import("./ModePages.vue").then((m) => m.default));
const GamePage = onDemand(() => import("./GamePage.vue").then((m) => m.default));

const route = useRoute();
const place = computed(() => placeOf(route.path));
// kept at once, as the page may be left before its own code has loaded
watch(
  () => place.value?.mode,
  (mode) => {
    if (mode) keepLastMode(mode);
  },
  { immediate: true },
);
const when = computed(() => {
  const value = route.query.when;
  return (Array.isArray(value) ? value.at(-1) : value) ?? undefined;
});
</script>

<template>
  <NotFound v-if="!place" />
  <GamePage v-else-if="isGamePage(place.page)" :mode="place.mode" :page="place.page" />
  <ModePages v-else :mode="place.mode" :page="place.page" :handle="place.handle" :when="when" :returning="RETURNING" />
</template>
