<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from "vue";
import { type Achievement, earned, grouped } from "../achievements";
import AchievementRow from "./AchievementRow.vue";

const props = defineProps<{ list: Achievement[] }>();
const emit = defineEmits<{ close: [] }>();

const onKey = (e: KeyboardEvent) => {
  e.stopPropagation();
  if (e.key !== "Escape") return;
  e.preventDefault();
  emit("close");
};
onMounted(() => window.addEventListener("keydown", onKey, true));
onBeforeUnmount(() => window.removeEventListener("keydown", onKey, true));
const shown = computed(() => grouped(props.list));
const count = computed(() => earned(props.list).length);
</script>

<template>
  <div class="dialog-backdrop">
    <div class="dialog achievements-dialog" role="dialog" aria-label="Your achievements">
      <div class="dialog-title">{{ `Your achievements: ${count} of ${list.length} earned` }}</div>
      <!-- a scroller holding links isn't reachable by keyboard unless it's focusable itself -->
      <div class="achievements-groups" tabindex="0" role="region" aria-label="All achievements">
        <section v-for="g in shown.groups" :key="g.name">
          <h3>
            {{ g.name }} <small>{{ `${g.items.filter((a) => a.earned).length} of ${g.items.length} earned` }}</small>
          </h3>
          <ul class="achievements">
            <AchievementRow v-for="a in g.items" :key="a.id" :a="a" />
          </ul>
        </section>
        <p v-if="shown.hidden" class="hint">{{ shown.hidden === 1 ? "1 more is hidden until you earn it." : `${shown.hidden} more are hidden until you earn them.` }}</p>
      </div>
      <div class="dialog-buttons">
        <button class="primary" autofocus @click="emit('close')">Close</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.achievements-dialog {
  width: min(720px, 92vw);
}
.achievements-groups {
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.achievements-groups h3 {
  margin: 0 0 8px;
  font-size: 14px;
}
.achievements-groups h3 small {
  color: var(--muted);
  font-weight: normal;
}
</style>
