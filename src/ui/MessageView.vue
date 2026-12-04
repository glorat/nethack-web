<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { messageHint } from "../port/hints";
import { isUrgent, messageLook, pinnedMessage } from "../port/messages";
import type { Message } from "../port/state";
import HintMarker from "./HintMarker.vue";

const props = defineProps<{ messages: Message[]; batch: number; letGo: number }>();
const emit = defineEmits<{ letGo: [id: number] }>();

const list = ref<HTMLDivElement | null>(null);
const toBottom = () => {
  const el = list.value;
  if (el) el.scrollTop = el.scrollHeight;
};
onMounted(toBottom);
watch(() => props.messages, toBottom, { flush: "post" });
const pinned = computed(() => pinnedMessage(props.messages, props.letGo));
const classOf = (m: Message) => {
  const classes = m.separator ? ["separator"] : [m.batch === props.batch && "current", messageLook(m.text, m.attr), isUrgent(m.attr) && "urgent", m.id === pinned.value && "pinned"];
  return ["message", ...classes].filter(Boolean).join(" ");
};
const clicked = (m: Message) => {
  if (m.id === pinned.value) emit("letGo", m.id);
};
</script>

<template>
  <div ref="list" class="messages">
    <div v-for="m in messages" :key="m.id" :class="classOf(m)" :title="m.id === pinned ? 'Kept in view. Click to let it scroll away.' : undefined" @click="clicked(m)">
      {{ m.text }}<HintMarker v-if="!m.separator" :id="messageHint(m.text)" />
    </div>
  </div>
</template>
