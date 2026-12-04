<!-- A label whose first letter is its key on this page, as the game's menus mark theirs, and words only a screen reader needs. -->
<script setup lang="ts">
defineProps<{ label: string; hidden?: string }>();
</script>

<template>
  <span class="hotkey">{{ label[0] }}</span>{{ label.slice(1) }}<span v-if="hidden" class="visually-hidden">{{ hidden }}</span>
</template>

<style scoped>
.hotkey {
  text-decoration: underline;
  text-underline-offset: 3px;
}
</style>
