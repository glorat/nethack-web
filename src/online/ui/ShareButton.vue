<!-- Shares a scored game's link: the device's share sheet where there is one, or else a copy of the link. -->
<script setup lang="ts">
import { shareAddress } from "../share";

const props = defineProps<{ game: string; label: string }>();
const emit = defineEmits<{ shared: [note: string] }>();

const share = async () => {
  const url = shareAddress(location.origin, props.game);
  try {
    if (navigator.share) await navigator.share({ url });
    else {
      await navigator.clipboard.writeText(url);
      emit("shared", `Copied the link to ${props.label}.`);
    }
  } catch (e) {
    // closing the share sheet is a choice, not a failure
    if ((e as Error).name !== "AbortError") emit("shared", `Couldn't share ${props.label}. Try again.`);
  }
};
</script>

<template>
  <button type="button" class="row-share" :aria-label="`Share ${label}`" @click="void share()">Share</button>
</template>

<style scoped>
.row-share {
  padding: 0;
  background: none;
  border: none;
  color: inherit;
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}
</style>
