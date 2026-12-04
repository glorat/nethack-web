<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { SOUND_PACKS, soundPack } from "../port/sound-packs";
import OptionsEditor from "./dialogs/OptionsEditor.vue";
import { saveTab, savedTab, type SettingsPage, type SettingsTab, tileChoices } from "./game/settings";

const props = defineProps<{
  page: SettingsPage;
  /** A dialog of its own is open over it, which has the keys. */
  covered: boolean;
}>();
const emit = defineEmits<{ close: [] }>();

const TABS: { id: SettingsTab; title: string }[] = [
  { id: "sound", title: "Sound" },
  { id: "display", title: "Display" },
  { id: "help", title: "Help" },
  { id: "nethack", title: "NetHack Options" },
];
const tab = ref(savedTab());
const choose = (next: SettingsTab) => {
  tab.value = next;
  saveTab(next);
};
const tabList = ref<HTMLDivElement | null>(null);
const focusTab = () => void nextTick(() => tabList.value?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus());
const moveTab = (to: (i: number) => number) => {
  choose(TABS[(to(TABS.findIndex((t) => t.id === tab.value)) + TABS.length) % TABS.length].id);
  focusTab();
};
const TAB_KEYS: Record<string, (i: number) => number> = { ArrowRight: (i) => i + 1, ArrowLeft: (i) => i - 1, Home: () => 0, End: () => TABS.length - 1 };

const page = computed(() => props.page);
const tiles = computed(() => tileChoices(page.value));
const hasLoop = computed(() => !!soundPack(page.value.soundPack).loop);
// kept once shown, so what's typed there survives a look at another tab; remounted to drop it
const editorShown = ref(tab.value === "nethack");
watch(tab, (t) => t === "nethack" && (editorShown.value = true));
const editorKey = ref(0);
const editor = ref<InstanceType<typeof OptionsEditor> | null>(null);
const optionsDone = (text: string | null): boolean => {
  if (text === null) {
    editorKey.value++;
    return true;
  }
  return page.value.saveOptions(text);
};
const close = () => {
  if (editor.value?.checking) return;
  if (editor.value?.dirty && !window.confirm("Discard your changes to the options file?")) return;
  emit("close");
};

const panel = ref<HTMLDivElement | null>(null);
// Tab stays within the panel, as the map behind it can't be used while it's open
const trap = (e: KeyboardEvent) => {
  const stops = [...(panel.value?.querySelectorAll<HTMLElement>("button, input, select, textarea") ?? [])].filter((el) => !(el as HTMLButtonElement).disabled && el.tabIndex >= 0 && el.offsetParent !== null);
  if (!stops.length) return;
  const at = stops.indexOf(document.activeElement as HTMLElement);
  const next = e.shiftKey ? (at <= 0 ? stops.length - 1 : at - 1) : at === stops.length - 1 ? 0 : at + 1;
  e.preventDefault();
  stops[next].focus();
};
// keys typed here are for the panel, not commands for the game, which listens on window; so the panel acts on them itself
const onKey = (e: KeyboardEvent) => {
  if (props.covered) return;
  e.stopPropagation();
  if (e.isComposing) return;
  if (e.key === "Escape") return close();
  if (e.key === "Tab") return trap(e);
  const move = TAB_KEYS[e.key];
  if (move && (e.target as Element).getAttribute?.("role") === "tab") {
    e.preventDefault();
    moveTab(move);
  }
};
// focus goes back where it was, the button or menu that opened the panel
const opener = document.activeElement as HTMLElement | null;
onMounted(() => {
  window.addEventListener("keydown", onKey, true);
  focusTab();
});
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKey, true);
  if (opener?.isConnected) opener.focus();
});
const volume = (e: Event) => Number((e.target as HTMLInputElement).value);
</script>

<template>
  <div class="settings-backdrop" @mousedown.self="close">
    <div ref="panel" class="settings-panel" :class="{ wide: tab === 'nethack' }" role="dialog" aria-modal="true" aria-label="Settings">
      <div class="settings-head">
        <div class="dialog-title">Settings</div>
        <button class="settings-close" aria-label="Close" @click="close">✕</button>
      </div>
      <div ref="tabList" class="settings-tabs" role="tablist" aria-label="Settings">
        <button
          v-for="t in TABS"
          :id="`settings-tab-${t.id}`"
          :key="t.id"
          role="tab"
          :aria-selected="tab === t.id"
          :aria-controls="`settings-${t.id}`"
          :tabindex="tab === t.id ? 0 : -1"
          @click="choose(t.id)"
        >
          {{ t.title }}
        </button>
      </div>

      <section v-if="tab === 'sound'" id="settings-sound" class="settings-tab" role="tabpanel" aria-labelledby="settings-tab-sound">
        <div v-if="!page.soundOn" class="settings-note">
          <span>All sound is off.</span>
          <button @click="page.setSoundOn(true)">Turn Sound On</button>
        </div>
        <fieldset>
          <legend>Sounds</legend>
          <label v-for="pack in SOUND_PACKS" :key="pack.id" class="settings-choice">
            <input type="radio" name="sound-pack" :checked="page.soundPack === pack.id" @change="page.setSoundPack(pack.id)" />
            {{ pack.title }}
          </label>
        </fieldset>
        <fieldset>
          <legend>Volume</legend>
          <div class="settings-volume">
            <label class="settings-choice"><input type="checkbox" :checked="page.effects" @change="page.setEffects(!page.effects)" /> Effects</label>
            <input type="range" min="0" max="100" step="5" aria-label="Effects volume" :disabled="!page.effects" :value="page.effectsVolume" @input="page.setVolume('effects', volume($event))" @change="page.playSample()" />
          </div>
          <div class="settings-volume">
            <label class="settings-choice"><input type="checkbox" :checked="page.ambience" :disabled="!hasLoop" @change="page.setAmbience(!page.ambience)" /> Level Ambience</label>
            <input type="range" min="0" max="100" step="5" aria-label="Level ambience volume" :disabled="!page.ambience || !hasLoop" :value="page.ambienceVolume" @input="page.setVolume('ambience', volume($event))" />
          </div>
        </fieldset>
        <div class="settings-buttons"><button @click="page.restoreSoundDefaults()">Restore Defaults</button></div>
      </section>

      <section v-else-if="tab === 'display'" id="settings-display" class="settings-tab" role="tabpanel" aria-labelledby="settings-tab-display">
        <fieldset>
          <legend>Map</legend>
          <label class="settings-choice">
            <input type="radio" name="map-look" :checked="page.ascii" :disabled="!page.toggleAscii" @change="page.toggleAscii?.(true)" />
            ASCII
          </label>
          <label v-for="choice in tiles" :key="`${choice.set.imported ? 'imported' : 'shipped'}:${choice.set.file}`" class="settings-choice">
            <input
              type="radio"
              name="map-look"
              :checked="choice.chosen"
              :disabled="page.ascii && !page.toggleAscii"
              @change="
                page.setTileSet(choice.set, choice.keep);
                if (page.ascii) page.toggleAscii?.(false);
              "
            />
            {{ choice.title }}
          </label>
          <div class="settings-row">
            <button :disabled="page.ascii && !page.toggleAscii" @click="page.importTileSet()">Import Tile Set…</button>
            <button v-if="page.tileSet.imported && !page.ascii" @click="page.removeTileSet(page.tileSet)">Remove "{{ page.tileSet.file }}"…</button>
          </div>
          <div class="settings-row"><button :disabled="!page.chooseFont" @click="page.chooseFont?.()">Choose ASCII Font…</button></div>
          <label class="settings-choice"><input type="checkbox" :checked="page.animateMovement" @change="page.setAnimateMovement(!page.animateMovement)" /> Animate Movement</label>
        </fieldset>
        <fieldset>
          <legend>Fights</legend>
          <label class="settings-choice"><input type="checkbox" :checked="page.combatNumbers" @change="page.setCombatNumbers(!page.combatNumbers)" /> Show Combat Numbers</label>
          <label class="settings-choice"><input type="checkbox" :checked="page.animateAttacks" @change="page.setAnimateAttacks(!page.animateAttacks)" /> Animate Attacks</label>
          <label class="settings-choice"><input type="checkbox" :checked="page.animateDeaths" @change="page.setAnimateDeaths(!page.animateDeaths)" /> Animate Deaths</label>
        </fieldset>
        <fieldset>
          <legend>Hero</legend>
          <label class="settings-choice"><input type="checkbox" :checked="page.statusChanges" @change="page.setStatusChanges(!page.statusChanges)" /> Show Status Changes</label>
          <label class="settings-choice"><input type="checkbox" :checked="page.xpGained" @change="page.setXpGained(!page.xpGained)" /> Show XP Gained</label>
          <label class="settings-choice"><input type="checkbox" :checked="page.statusAuras" @change="page.setStatusAuras(!page.statusAuras)" /> Show Status Auras</label>
        </fieldset>
        <div class="settings-buttons"><button @click="page.restoreDisplayDefaults()">Restore Defaults</button></div>
      </section>

      <section v-else-if="tab === 'help'" id="settings-help" class="settings-tab" role="tabpanel" aria-labelledby="settings-tab-help">
        <fieldset>
          <legend>Hints</legend>
          <label class="settings-choice"><input type="checkbox" :checked="page.hints.show" @change="page.hints.setShow(!page.hints.show)" /> Show Hints</label>
          <div class="settings-row"><button :disabled="!page.hints.anySeen" @click="page.hints.reset()">Reset Hints</button></div>
        </fieldset>
      </section>

      <section v-if="editorShown" v-show="tab === 'nethack'" id="settings-nethack" class="settings-tab" role="tabpanel" aria-labelledby="settings-tab-nethack">
        <OptionsEditor ref="editor" :key="editorKey" :text="page.options()" :on-done="optionsDone" cancel-label="Revert" save-label="Save" no-focus />
      </section>
    </div>
  </div>
</template>

<style scoped>
/* the map stays in sight beside it, so a change shows as it's made; under the menu bar, which stays usable */
.settings-backdrop { position: absolute; inset: 0; z-index: 10; }
.settings-panel {
  position: absolute; top: 0; right: 0; bottom: 0; width: min(360px, 100vw);
  background: var(--panel); border-left: 1px solid var(--border); box-shadow: -8px 0 32px rgba(0, 0, 0, 0.45);
  display: flex; flex-direction: column; gap: 10px; padding: 14px; overflow-y: auto;
}
.settings-panel.wide { width: min(560px, 100vw); }
.settings-head { display: flex; align-items: center; justify-content: space-between; }
.settings-close { background: none; border: none; padding: 2px 6px; }
.settings-tabs { display: flex; flex-wrap: wrap; gap: 4px; border-bottom: 1px solid var(--border); padding-bottom: 8px; }
.settings-tabs button { background: none; border-color: transparent; }
.settings-tabs button[aria-selected="true"] { background: var(--selected); border-color: var(--accent); }
.settings-tab { display: flex; flex-direction: column; gap: 12px; }
fieldset { border: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
legend { font-size: 12px; color: var(--muted); padding: 0; margin-bottom: 4px; }
.settings-choice { display: flex; align-items: center; gap: 8px; }
.settings-volume { display: grid; grid-template-columns: 9.5em 1fr; align-items: center; gap: 8px; }
.settings-volume input[type="range"] { width: 100%; }
.settings-row { display: flex; flex-wrap: wrap; gap: 8px; }
.settings-buttons { display: flex; justify-content: flex-end; }
.settings-note { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 10px; border: 1px solid var(--border); border-radius: 6px; }
.settings-tab :deep(.settings-body) { grid-template-columns: 1fr; }
.settings-tab :deep(.options-text) { height: 40vh; }
@media (max-width: 640px) {
  .settings-panel, .settings-panel.wide { width: 100vw; border-left: none; }
}
</style>
