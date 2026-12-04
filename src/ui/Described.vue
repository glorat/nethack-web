<!-- A tip as text for screen readers only; screen readers support `aria-description` too unevenly to rely on. -->
<script setup lang="ts">
defineProps<{ tip?: string }>();
</script>

<template>
  <span v-if="tip" class="screen-reader-only">{{ tip }}</span>
</template>

<style scoped>
.screen-reader-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>
