<!-- The core's tombstone for a finished game, as text. -->
<script setup lang="ts">
import { computed } from "vue";
import { tombstone } from "../../port/tombstone";

const props = defineProps<{ who: string; points?: number; death?: string; year?: number }>();

const engraved = computed(() =>
  tombstone(props)
    .map((r) => `${r.before}${r.engraved ?? ""}${r.after ?? ""}`)
    .join("\n"),
);
const label = computed(() => [props.who, props.points !== undefined ? `${props.points.toLocaleString("en-US")} points` : "", props.death, props.year].filter(Boolean).join(", "));
</script>

<template>
  <pre class="grave" role="img" :aria-label="label">{{ engraved }}</pre>
</template>
