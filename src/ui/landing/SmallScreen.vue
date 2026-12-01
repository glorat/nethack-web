<script setup lang="ts">
import { ref } from "vue";

defineProps<{ advice: "turn" | "bigger" }>();
const emit = defineEmits<{ playAnyway: [] }>();

const copied = ref(false);
const sendLink = async () => {
  const url = `${location.origin}${location.pathname}`;
  if (navigator.share) {
    // cancelling the share sheet rejects, and needs no answer
    await navigator.share({ title: "nethack.app", url }).catch(() => undefined);
    return;
  }
  await navigator.clipboard.writeText(url).then(
    () => (copied.value = true),
    () => undefined,
  );
};
</script>

<template>
  <p class="start-advice">{{ advice === "turn" ? "Turn your tablet sideways to play." : "NetHack needs a bigger screen. Play on a computer, or on a tablet held sideways." }}</p>
  <div v-if="advice === 'bigger'" class="start-buttons">
    <button type="button" class="primary" @click="void sendLink()">Send Me the Link</button>
  </div>
  <p v-if="copied" class="start-sub" role="status">Link copied.</p>
  <div class="start-links">
    <button type="button" @click="emit('playAnyway')">Play Anyway</button>
  </div>
</template>
