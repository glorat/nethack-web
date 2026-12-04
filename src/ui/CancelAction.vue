<!-- Esc as a button, in the toolbar's place, while the core waits for a key that isn't a command. -->
<script setup lang="ts">
const emit = defineEmits<{ cancel: [] }>();
</script>

<template>
  <div class="quick-actions" role="group" aria-label="Cancel">
    <span class="quick-action"
      ><button @click="emit('cancel')">Cancel<span class="quick-key" aria-hidden="true">Esc</span></button></span
    >
  </div>
</template>
