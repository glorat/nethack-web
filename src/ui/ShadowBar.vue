<script setup lang="ts">
import { computed } from "vue";
import type { ShadowStatus } from "../protocol";

const props = defineProps<{ status: ShadowStatus | null }>();
const emit = defineEmits<{ download: [] }>();

const summary = computed(() => {
  const { status } = props;
  if (!status) return "Shadow: starting";
  if (status.state === "following") return `Shadow: following, turn ${status.turn}`;
  if (status.state === "ended") return `Shadow: matched to the end, turn ${status.turn}`;
  if (status.state === "unrecorded") return "Shadow: not following, as this game has no whole recording";
  return `Shadow: went differently at turn ${status.turn}: ${status.message}`;
});
</script>

<template>
  <div class="replay-bar" role="status" aria-label="Shadow">
    <span :class="status?.state === 'mismatch' ? 'replay-error' : undefined">{{ summary }}</span>
    <span class="replay-spacer" />
    <button @click="emit('download')">Download Debug Package</button>
  </div>
</template>
