<!-- A tip as text for screen readers only; screen readers support `aria-description` too unevenly to rely on. -->
<script setup lang="ts">
defineProps<{ tip?: string }>();
</script>

<template>
  <span v-if="tip" class="screen-reader-only">{{ tip }}</span>
</template>
