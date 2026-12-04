<script setup lang="ts">
import { onMounted, ref } from "vue";

const props = defineProps<{ query: string; initial?: string }>();
const emit = defineEmits<{ done: [text: string | null] }>();

const text = ref(props.initial ?? "");
const input = ref<HTMLInputElement | null>(null);
onMounted(() => input.value?.focus());
const onKey = (e: KeyboardEvent) => {
  e.stopPropagation();
  if (e.key !== "Escape") return;
  e.preventDefault();
  // as Cocoa: the first Escape clears what's typed, the next cancels
  if (text.value) text.value = "";
  else emit("done", null);
};
</script>

<template>
  <div class="dialog-backdrop">
    <div class="dialog input-dialog" role="dialog">
      <form @submit.prevent="emit('done', text)">
        <label class="dialog-title" for="getlin">{{ query }}</label>
        <input id="getlin" ref="input" :value="text" maxlength="255" autocomplete="off" @input="text = ($event.target as HTMLInputElement).value" @keydown="onKey" />
        <div class="dialog-buttons">
          <button type="button" @click="emit('done', null)">Cancel</button>
          <button type="submit" class="primary">OK</button>
        </div>
      </form>
    </div>
  </div>
</template>

<style scoped>
.input-dialog form {
  display: contents;
}
</style>
