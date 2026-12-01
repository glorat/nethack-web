<!-- The game, or watching a finished one. -->
<script setup lang="ts">
import { ref } from "vue";
import { type GameMode, headOf } from "../port/site-pages";
import App from "./App.vue";
import "./game-fonts";
import { useTitle } from "./page-title";

const props = defineProps<{ mode: GameMode; page: "play" | "watch" }>();

useTitle(() => headOf(props.mode, props.page).title);
const handedOver = ref<string>();
</script>

<template>
  <App :key="handedOver === undefined ? 'played' : 'replayed'" :handed-over="handedOver" @replay="(text) => (handedOver = text)" />
</template>
