<!-- The way to the other mode's home, in that mode's colour; `keyed` makes its first letter its key, and is given the link. -->
<script setup lang="ts">
import { type GameMode, homeAddress } from "../../port/modes";
import Keyed from "./Keyed.vue";

defineProps<{ to: GameMode; label: string; keyed?: (el: HTMLElement | null) => void }>();
</script>

<template>
  <a :ref="(el) => keyed?.(el as HTMLElement | null)" :class="`mode-switch to-${to}`" :href="homeAddress(to)"
    ><Keyed v-if="keyed" :label="label" /><template v-else>{{ label }}</template></a
  >
</template>
