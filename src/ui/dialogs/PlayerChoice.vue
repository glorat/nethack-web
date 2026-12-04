<script setup lang="ts">
defineProps<{ label: string; names: string[]; keys: string[]; jump: string; value: number; allowed: boolean[]; active: boolean }>();
const emit = defineEmits<{ activate: []; change: [i: number] }>();
</script>

<template>
  <div :class="active ? 'player-choice active' : 'player-choice'" role="radiogroup" :aria-label="label" :aria-keyshortcuts="jump" @pointerdown="emit('activate')" @focus.capture="emit('activate')">
    <span class="player-choice-label"
      >{{ label }} <kbd aria-hidden="true">{{ jump }}</kbd></span
    >
    <button
      v-for="(name, i) in names"
      :key="i"
      role="radio"
      :aria-checked="i === value"
      :aria-keyshortcuts="keys[i]"
      :class="i === value ? 'selected' : undefined"
      :disabled="!allowed[i]"
      @click="emit('change', i)"
    >
      <span class="player-key" aria-hidden="true">{{ keys[i] }}</span> {{ name }}
    </button>
  </div>
</template>

<style scoped>
.player-choice {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  border-radius: 6px;
  align-self: flex-start;
}
.player-choice button:disabled {
  opacity: 0.35;
}
@media (max-width: 520px) {
  .player-choice {
    gap: 4px;
  }
  .player-choice-label {
    width: 70px;
  }
}
</style>
