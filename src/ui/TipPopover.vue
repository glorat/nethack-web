<!-- A toggletip's popover, while one is open. -->
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { wikiUrl } from "../port/describe";
import { tipParts } from "../port/hints";
import type { Open } from "./tooltip";

const props = defineProps<{ open: Open }>();
const emit = defineEmits<{ dismiss: []; close: [] }>();

const MODIFIERS = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "AltGraph"]);

const popover = ref<HTMLDivElement | null>(null);
// any key closes the popover and still plays, but Escape only closes it, as the map's menu does
const onKey = (e: KeyboardEvent) => {
  // not keys typed ahead, replayed into a dialog, nor a modifier held for a Cmd-click on the link
  if (!e.isTrusted || MODIFIERS.has(e.key)) return;
  if (e.key === "Escape") {
    e.preventDefault();
    // a dialog that opened under the popover listens on window too
    e.stopImmediatePropagation();
  }
  emit("dismiss");
};
const close = () => emit("close");
// keep the popover inside the window, above what it explains if there's no room below
const place = () => {
  const el = popover.value;
  const { open } = props;
  if (!el) return;
  el.style.left = `${open.left}px`;
  const { width, height } = el.getBoundingClientRect();
  const top = open.top + height > window.innerHeight ? open.above - height : open.top;
  el.style.left = `${Math.max(0, Math.min(open.left, window.innerWidth - width))}px`;
  el.style.top = `${Math.max(0, top)}px`;
};
// listening as it shows, before paint
onMounted(() => {
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("blur", close);
  window.addEventListener("resize", close);
  place();
});
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKey, true);
  window.removeEventListener("blur", close);
  window.removeEventListener("resize", close);
});
watch(() => props.open, place, { flush: "post" });
</script>

<template>
  <div class="tip-backdrop" @mousedown="emit('dismiss')" @contextmenu.prevent>
    <div ref="popover" class="tip-popover" role="dialog" aria-label="What this means" @mousedown.stop>
      <p><template v-for="(p, i) in tipParts(open.text)" :key="i"><kbd v-if="p.key">{{ p.text }}</kbd><template v-else>{{ p.text }}</template></template></p>
      <a v-if="open.wiki" :href="wikiUrl(open.wiki)" target="_blank" rel="noopener" @click="emit('dismiss')">Search the NetHack Wiki for ‘{{ open.wiki }}’</a>
    </div>
  </div>
</template>
