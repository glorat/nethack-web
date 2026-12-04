<script setup lang="ts">
import { computed } from "vue";
import type { EquipmentSlot, MenuItem } from "../protocol";
import { equipmentTip } from "../port/equipment";
import { tileBox, tileStyle, type TileSheet } from "../tiles";

const props = defineProps<{ equipment: EquipmentSlot[]; inventory: MenuItem[]; sheet: TileSheet }>();
const emit = defineEmits<{ choose: [letter: string] }>();

// slot order matches nhweb_equip_obj() in sys/libnh/libnhmain.c
const SLOT_NAMES = ["amulet", "helmet", "blindfold/lenses", "weapon", "armor", "shield", "gloves", "shirt", "cloak", "left ring", "boots", "right ring"];

const CELL = 32;

const slots = computed(() => {
  const icon = tileBox(props.sheet, CELL, CELL);
  return SLOT_NAMES.map((name, slot) => {
    const item = props.equipment[slot];
    const letter = item?.letter ?? "";
    const text = letter ? props.inventory.find((i) => i.accelerator === letter)?.text : undefined;
    return {
      letter,
      title: equipmentTip(name, letter, text),
      style: { width: `${icon.width}px`, height: `${icon.height}px`, ...(item ? tileStyle(props.sheet, item.tile, icon.width, icon.height) : {}) },
    };
  });
});
</script>

<template>
  <div class="equipment">
    <button v-for="(s, i) in slots" :key="i" class="equip-slot" :title="s.title" :disabled="!s.letter" :style="s.style" @click="s.letter && emit('choose', s.letter)" />
  </div>
</template>

<style scoped>
.equip-slot {
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: 3px;
  background-color: var(--slot);
  background-repeat: no-repeat;
  /* an actual border would shrink the background's painting area and shift the tile */
  box-shadow: inset 0 0 0 1px var(--border);
  image-rendering: auto;
}
.equip-slot:hover:not(:disabled) {
  box-shadow: inset 0 0 0 1px var(--border-hover);
}
.equip-slot:disabled {
  opacity: 1;
}
</style>
