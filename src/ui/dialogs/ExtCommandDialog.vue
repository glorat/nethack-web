<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { commandToRun, completionOf, listCommands } from "../../port/extcmd";
import type { ExtCommand } from "../../protocol";

const props = defineProps<{ commands: ExtCommand[]; initial?: string }>();
const emit = defineEmits<{ done: [index: number] }>();

const initial = props.initial ?? "";
// what the player typed, which the list follows; the field also holds any completion
const filter = ref(initial);
let typed = initial;
// with nothing typed nothing is highlighted, so a stray Return runs nothing
const active = ref(initial.trim() ? 0 : -1);
const input = ref<HTMLInputElement | null>(null);
const list = ref<HTMLDivElement | null>(null);

const type = (text: string) => {
  typed = text;
  filter.value = text;
  active.value = text.trim() ? 0 : -1;
};
// the completed part stays selected, so typing on replaces it
const show = (field: HTMLInputElement, text: string, completion: string | null) => {
  field.value = completion ?? text;
  field.setSelectionRange(text.length, field.value.length);
};

const shown = computed(() => listCommands(props.commands, filter.value));
const pick = computed(() => (active.value < 0 ? undefined : shown.value[Math.min(active.value, shown.value.length - 1)]));
const scrollToPick = () => {
  if (pick.value) list.value?.children[shown.value.indexOf(pick.value)]?.scrollIntoView({ block: "nearest" });
};
// before the dialog is painted, or keys typed fast after # are lost
onMounted(() => {
  const field = input.value!;
  field.focus();
  show(field, initial, completionOf(props.commands, initial, ""));
  scrollToPick();
});
watch(pick, scrollToPick, { flush: "post" });

const onInput = (e: Event) => {
  const field = e.currentTarget as HTMLInputElement;
  const text = field.value;
  if (!(e as InputEvent).isComposing) {
    const completion = completionOf(props.commands, text, typed);
    if (completion) show(field, text, completion);
  }
  type(text);
};
const onKey = (e: KeyboardEvent) => {
  e.stopPropagation();
  if (e.isComposing) return;
  const field = e.currentTarget as HTMLInputElement;
  // as tty, Esc clears what's typed before it cancels
  if (e.key === "Escape" && field.value) {
    field.value = "";
    type("");
  } else if (e.key === "Escape") emit("done", -1);
  else if (e.key === "Enter") emit("done", commandToRun(props.commands, field.value, pick.value)?.index ?? -1);
  // choosing a row drops the completion, so Return runs the row
  else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    show(field, typed, null);
    active.value = e.key === "ArrowDown" ? Math.min(active.value + 1, shown.value.length - 1) : Math.max(active.value - 1, 0);
  } else return;
  e.preventDefault();
};
</script>

<template>
  <div class="dialog-backdrop">
    <div class="dialog ext-dialog" role="dialog">
      <div class="dialog-title">#</div>
      <input ref="input" autocomplete="off" placeholder="Extended command" @input="onInput" @keydown="onKey" />
      <div ref="list" class="ext-list">
        <button v-for="c in shown" :key="c.index" :class="c === pick ? 'ext-item active' : 'ext-item'" @click="emit('done', c.index)">
          <span class="ext-name">{{ c.name }}</span><span class="ext-desc">{{ c.description }}</span>
        </button>
      </div>
      <div class="hint">Return runs the highlighted command, Esc cancels.</div>
      <div class="dialog-buttons">
        <button @click="emit('done', -1)">Cancel</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ext-name {
  font-family: var(--mono);
  min-width: 110px;
}
.ext-desc {
  color: var(--muted);
}
</style>
