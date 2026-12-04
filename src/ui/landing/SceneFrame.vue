<!-- A room on the first level, with today's omens and a rumor, and the hero's status once they've a name. -->
<script setup lang="ts">
import RUMORS from "../../../nethack/dat/rumors.tru?raw";
import { cookie, omens, rumors } from "../../port/omens";
import Scene from "./Scene.vue";

defineProps<{ hero: string | null; notes: boolean }>();

const pick = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)];
const messages = [...omens(new Date()), ...cookie(pick(rumors(RUMORS)))];
</script>

<template>
  <section class="frame scene-frame" aria-labelledby="scene-title">
    <h2 class="frame-label" id="scene-title">The Dungeons of Doom, level 1</h2>
    <div class="scene-messages">
      <p v-for="(m, i) in messages" :key="i">{{ m }}</p>
    </div>
    <div class="scene-map"><Scene :notes="notes" /></div>
    <p class="scene-status" aria-hidden="true">{{ hero ? `${hero} the Evoker  ` : "" }}St:10 Dx:14 Co:12 In:18 Wi:11 Ch:9 Neutral<br />Dlvl:1 $:0 HP:12(12) Pw:7(7) AC:9 Xp:1</p>
  </section>
</template>

<style scoped>
.scene-messages {
  padding: 24px 16px 10px;
  font-size: 13px;
}
.scene-messages p {
  margin: 0;
}
.scene-map {
  display: flex;
  justify-content: center;
  padding: 16px;
  border-top: 1px dashed var(--rule);
  border-bottom: 1px dashed var(--rule);
  overflow: hidden;
}
</style>
