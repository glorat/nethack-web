<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import type { BarMenu, MenuEntry } from "./menu-bar";

defineProps<{ menus: BarMenu[] }>();

const open = ref<string | null>(null);
const onKey = (e: KeyboardEvent) => {
  // not keys typed ahead, replayed into a dialog: the player hasn't seen that the menu is open
  if (open.value === null || !e.isTrusted) return;
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopImmediatePropagation();
  }
  open.value = null;
};
const close = () => (open.value = null);
// added as the game starts, before any dialog's listener, so an open menu hears keys first:
// Escape only closes the menu; any other key closes it and plays on
onMounted(() => {
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("blur", close);
});
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKey, true);
  window.removeEventListener("blur", close);
});
const run = (entry: MenuEntry) => {
  open.value = null;
  entry.run();
};
</script>

<template>
  <nav class="menubar" role="menubar">
    <div v-if="open" class="menubar-backdrop" @mousedown="open = null" />
    <div v-for="menu in menus" :key="menu.title" class="menubar-menu">
      <button
        :class="`menubar-title${open === menu.title ? ' open' : ''}`"
        role="menuitem"
        aria-haspopup="menu"
        :aria-expanded="open === menu.title"
        @mousedown.prevent="open = open === menu.title ? null : menu.title"
        @mouseenter="open && (open = menu.title)"
      >{{ menu.title }}</button>
      <div v-if="open === menu.title" class="menubar-list" role="menu" :aria-label="menu.title">
        <template v-for="(entry, i) in menu.entries" :key="i">
          <button
            v-if="entry"
            :role="entry.checked === undefined ? 'menuitem' : 'menuitemcheckbox'"
            :aria-checked="entry.checked"
            :class="entry.indent ? 'indent' : undefined"
            :disabled="entry.disabled"
            @click="run(entry)"
          ><span><span class="menubar-check">{{ entry.checked ? "✓" : "" }}</span>{{ entry.title }}</span><span v-if="entry.key" class="menubar-key">{{ entry.key }}</span></button>
          <hr v-else />
        </template>
      </div>
    </div>
  </nav>
</template>
