<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { checkOptionsFile, type ConfigProblem } from "../../config-check";
import { coreReady } from "../cores";
import { chosenRuleset } from "../../port/ruleset-choice";
import { choose, chosen, GAME_SETTINGS } from "../../port/game-settings";
import { BASE_OPTIONS, configFile } from "../../port/options";

const props = defineProps<{
  text: string;
  /** null to keep the file as it was; false back if the text couldn't be kept. */
  onDone: (text: string | null) => boolean;
  cancelLabel: string;
  saveLabel: string;
  /** Leave focus where it is as it opens. */
  noFocus?: boolean;
}>();

const value = ref(props.text);
/** As last kept, to tell whether there's anything to save. */
const kept = ref(props.text);
const dirty = computed(() => value.value !== kept.value);
const saved = ref(false);
const failed = ref(false);
const checking = ref(false);
const problems = ref<ConfigProblem[]>([]);
const area = ref<HTMLTextAreaElement | null>(null);
const common = ref<HTMLDivElement | null>(null);
const problemList = ref<HTMLDivElement | null>(null);
const settings = computed(() =>
  GAME_SETTINGS.map((setting) => {
    const now = chosen(value.value, setting);
    return { setting, written: "written" in now ? now.written : null, choice: "choice" in now ? now.choice : null };
  }),
);
onMounted(() => props.noFocus || common.value?.querySelector("select")?.focus());
const edit = (next: string) => {
  value.value = next;
  problems.value = [];
  saved.value = false;
};
// nothing can change or close the editor while the core checks the file, so its answer is about what's shown
const save = async () => {
  checking.value = true;
  const ruleset = chosenRuleset();
  const found = await coreReady(ruleset)
    .then((ready) => (ready ? checkOptionsFile(ruleset, configFile(BASE_OPTIONS, value.value)) : Promise.reject(new Error(`couldn't download ${ruleset}`))))
    .catch((e) => {
      // kept unchecked, as the core will say what's wrong at the start of the next game
      console.warn("couldn't check the options file", e);
      return [];
    });
  checking.value = false;
  if (found.length) {
    problems.value = found;
    requestAnimationFrame(() => problemList.value?.querySelector("button")?.focus());
    return;
  }
  const text = value.value;
  failed.value = !props.onDone(text);
  if (!failed.value) {
    kept.value = text;
    saved.value = true;
  }
};
const showLine = (line: number) => {
  const el = area.value;
  if (!el) return;
  const lines = value.value.split("\n");
  const start = lines.slice(0, line - 1).join("\n").length + (line > 1 ? 1 : 0);
  el.focus();
  el.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0));
};
defineExpose({ checking, dirty });
</script>

<template>
  <div class="settings-body">
    <div ref="common" class="settings-common">
      <label v-for="{ setting, written, choice: now } in settings" :key="setting.name" class="setting">
        <span class="setting-label">{{ setting.label }}</span>
        <select :disabled="checking" :value="now === null ? -1 : setting.choices.indexOf(now)" @change="edit(choose(value, setting, setting.choices[Number(($event.target as HTMLSelectElement).value)]))">
          <option v-if="written !== null" :value="-1" disabled>As in the file: {{ written }}</option>
          <option v-for="(choice, i) in setting.choices" :key="choice.label" :value="i">{{ choice.label }}</option>
        </select>
      </label>
    </div>
    <label class="settings-file">
      <span class="setting-label">Options file</span>
      <textarea ref="area" class="options-text" spellcheck="false" wrap="off" :readonly="checking" :value="value" @input="edit(($event.target as HTMLTextAreaElement).value)" />
    </label>
  </div>
  <div v-if="problems.length" ref="problemList" class="settings-problems" role="alert" aria-label="What's wrong with the options file">
    <ul>
      <template v-for="(p, i) in problems" :key="i">
        <li v-if="p.line === null">{{ p.message }}</li>
        <li v-else><button type="button" class="link-inline" @click="showLine(p.line)">Line {{ p.line }}</button>: {{ p.message }}</li>
      </template>
    </ul>
  </div>
  <div class="dialog-buttons">
    <span class="hint">{{ failed ? "This browser won't keep the file; copy it somewhere safe." : problems.length ? "Fix these lines to save." : saved ? "Saved. Changes take effect when you start a new game." : "Changes take effect when you start a new game." }}</span>
    <button :disabled="checking" @click="onDone(null)">{{ cancelLabel }}</button>
    <button class="primary" :disabled="checking" @click="void save()">{{ checking ? "Checking…" : saveLabel }}</button>
  </div>
</template>

<style scoped>
.settings-body { display: grid; grid-template-columns: minmax(220px, 1fr) 2fr; gap: 14px; min-height: 0; }
@media (max-width: 640px) {
  .settings-body { grid-template-columns: 1fr; }
}
.settings-common { display: flex; flex-direction: column; gap: 12px; }
.setting-label { font-size: 12px; color: var(--muted); }
.options-text { font: 12px/1.4 var(--mono); height: 50vh; resize: vertical; background: var(--bg); color: var(--text); border: 1px solid var(--border); border-radius: 6px; padding: 8px; user-select: text; }
.settings-problems ul { margin: 0; padding-left: 18px; }
.settings-problems { color: var(--danger); font-size: 13px; max-height: 20vh; overflow: auto; }
.hint { margin-right: auto; font-size: 12px; }
</style>
