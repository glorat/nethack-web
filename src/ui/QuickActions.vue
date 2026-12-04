<!-- What the hero can do where they stand, as buttons over the map's bottom-left corner. -->
<script setup lang="ts">
import { computed } from "vue";
import { ACTION_HINTS } from "../port/hints";
import { toolbarActions } from "../port/here-actions";
import HintMarker from "./HintMarker.vue";

const props = defineProps<{ names: string; leavesDungeon: boolean }>();
const emit = defineEmits<{ run: [name: string] }>();

const actions = computed(() => toolbarActions(props.names, props.leavesDungeon));
</script>

<template>
  <div v-if="actions.length" class="quick-actions" role="group" aria-label="What you can do here">
    <span v-for="a in actions" :key="a.name" class="quick-action"
      ><button @click="emit('run', a.name)">
        {{ a.label }}<span class="quick-key" aria-hidden="true">{{ a.key }}</span></button
      ><HintMarker :id="ACTION_HINTS[a.name] ?? null"
    /></span>
  </div>
</template>
