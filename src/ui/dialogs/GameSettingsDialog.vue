<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import OptionsEditor from "./OptionsEditor.vue";

const props = defineProps<{
  text: string;
  /** null to keep the file as it was; false back if the text couldn't be kept. */
  onDone: (text: string | null) => boolean;
}>();

const editor = ref<InstanceType<typeof OptionsEditor> | null>(null);
// keys typed here are text, not commands for the game, which listens on window
const onKey = (e: KeyboardEvent) => {
  e.stopPropagation();
  if (e.key === "Escape" && !e.isComposing && !editor.value?.checking) props.onDone(null);
};
onMounted(() => window.addEventListener("keydown", onKey, true));
onBeforeUnmount(() => window.removeEventListener("keydown", onKey, true));
</script>

<template>
  <div class="dialog-backdrop">
    <div class="dialog settings-dialog" role="dialog" aria-label="Game Settings">
      <div class="dialog-title">Game Settings</div>
      <OptionsEditor ref="editor" :text="text" :on-done="onDone" cancel-label="Cancel" save-label="OK" />
    </div>
  </div>
</template>

<style scoped>
.settings-dialog {
  width: min(900px, 94vw);
  max-width: none;
}
</style>
