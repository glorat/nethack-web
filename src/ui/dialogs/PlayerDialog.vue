<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { guidebookText } from "../../port/guidebook";
import { ALIGNS, GENDERS, cycleStage, moveChoice, nextStage, prevStage, randomPick, randomStage, withRace, withRole, type PlayerFocus, type PlayerStage } from "../../port/player";
import type { PlayerChoices, PlayerPick } from "../../protocol";
import { beep } from "../beep";
import { tileBox, tileStyle, type TileSheet } from "../../tiles";
import PlayerChoice from "./PlayerChoice.vue";

const props = defineProps<{ choices: PlayerChoices; sheet: TileSheet }>();
const emit = defineEmits<{ done: [pick: PlayerPick]; quit: [] }>();

const ROLE_KEYS = "abchkmprRstvw";
const RACE_KEYS = "hedgo";
const GENDER_KEYS = ["m", "f"];
const ALIGN_KEYS = ["l", "n", "c"];

const JUMPS: Record<string, PlayerStage> = { "?": "role", "/": "race", '"': "gender", "[": "align" };
const JUMP_KEY: Record<PlayerStage, string> = { role: "?", race: "/", gender: '"', align: "[" };

const ICON = 32;
const PORTRAIT = 96;
const FEMALE = 1;

const pick = ref(randomPick(props.choices));
const active = ref<PlayerFocus>("role");
const female = computed(() => pick.value.gender === FEMALE);
const role = computed(() => props.choices.roles[pick.value.role]);
const race = computed(() => props.choices.races[pick.value.race]);
const icon = computed(() => tileBox(props.sheet, ICON, ICON));
const portrait = computed(() => tileBox(props.sheet, PORTRAIT, PORTRAIT));
const iconStyle = (tile: number) => ({ width: `${icon.value.width}px`, height: `${icon.value.height}px`, ...tileStyle(props.sheet, tile, icon.value.width, icon.value.height) });
const portraitStyle = computed(() =>
  role.value
    ? {
        width: `${portrait.value.width}px`,
        height: `${portrait.value.height}px`,
        ...tileStyle(props.sheet, female.value ? role.value.femaleTile : role.value.tile, portrait.value.width, portrait.value.height),
      }
    : {},
);

const go = (next: PlayerPick, from: PlayerStage, advance = true) => {
  pick.value = next;
  active.value = advance ? (nextStage(props.choices, next, from) ?? "play") : from;
};
const chooseRole = (i: number, advance = true) => go(withRole(props.choices, pick.value, i), "role", advance);
const chooseRace = (i: number, advance = true) => go(withRace(props.choices, pick.value, i), "race", advance);
const chooseGender = (i: number, advance = true) => go({ ...pick.value, gender: i }, "gender", advance);
const chooseAlign = (i: number, advance = true) => go({ ...pick.value, align: i }, "align", advance);
const randomize = (stage: PlayerStage) => go(randomStage(props.choices, pick.value, stage), stage);
const accept = (stage: PlayerStage) => (active.value = nextStage(props.choices, pick.value, stage) ?? "play");
const escape = () => {
  const back = prevStage(props.choices, pick.value, active.value);
  if (back) active.value = back;
  else emit("quit");
};
const randomizeActive = () => active.value !== "play" && randomize(active.value);

const onKey = (e: KeyboardEvent) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key;
  const now = active.value;
  const handled = () => {
    e.preventDefault();
    e.stopPropagation();
  };
  if (k === "q") {
    handled();
    emit("quit");
    return;
  }
  if (k === "Escape") {
    handled();
    escape();
    return;
  }
  if (k === "Tab") {
    handled();
    active.value = cycleStage(props.choices, pick.value, now, e.shiftKey);
    return;
  }
  if (now === "play") {
    if (k === "Enter" || k === " " || k.toLowerCase() === "y") {
      handled();
      emit("done", pick.value);
    } else if (Object.hasOwn(JUMPS, k)) {
      handled();
      active.value = JUMPS[k];
    } else if (k.length === 1) {
      handled();
      beep();
    }
    return;
  }
  const delta: -1 | 1 | null = now === "role" || now === "race" ? (k === "ArrowUp" ? -1 : k === "ArrowDown" ? 1 : null) : k === "ArrowLeft" ? -1 : k === "ArrowRight" ? 1 : null;
  if (delta) {
    handled();
    const moved = moveChoice(props.choices, pick.value, now, delta);
    if (moved) pick.value = moved;
    return;
  }
  if (k.toLowerCase() === "y") {
    handled();
    emit("done", pick.value);
    return;
  }
  if (k === "Enter" || k === " ") {
    handled();
    accept(now);
    return;
  }
  if (k === "*") {
    handled();
    randomize(now);
    return;
  }
  if (Object.hasOwn(JUMPS, k)) {
    handled();
    active.value = JUMPS[k];
    return;
  }
  const keys = now === "role" ? ROLE_KEYS : now === "race" ? RACE_KEYS : now === "gender" ? GENDER_KEYS : ALIGN_KEYS;
  const i = k.length === 1 ? [...keys].indexOf(now === "role" ? k : k.toLowerCase()) : -1;
  if (i >= 0) {
    handled();
    if (now === "role") chooseRole(i);
    else if (now === "race") chooseRace(i);
    else if (now === "gender") chooseGender(i);
    else chooseAlign(i);
  } else if (k.length === 1) {
    beep();
  }
};
// before the dialog is painted, or a fast key press is lost
onMounted(() => window.addEventListener("keydown", onKey, true));
onBeforeUnmount(() => window.removeEventListener("keydown", onKey, true));
</script>

<template>
  <div class="dialog-backdrop">
    <div class="dialog player-dialog" role="dialog" aria-label="Choose your character">
      <div class="dialog-title">Choose your character</div>
      <div class="player-lists">
        <div class="player-column role">
          <div class="player-heading" aria-hidden="true">
            Role <kbd>{{ JUMP_KEY.role }}</kbd>
          </div>
          <div
            :class="active === 'role' ? 'player-list active' : 'player-list'"
            role="listbox"
            aria-label="Role"
            :aria-keyshortcuts="JUMP_KEY.role"
            @pointerdown="active = 'role'"
            @focus.capture="active = 'role'"
          >
            <button
              v-for="(r, ro) in choices.roles"
              :key="ro"
              role="option"
              :aria-selected="ro === pick.role"
              :aria-keyshortcuts="ROLE_KEYS[ro]"
              :class="ro === pick.role ? 'player-item selected' : 'player-item'"
              @click="chooseRole(ro, false)"
            >
              <span class="player-key" aria-hidden="true">{{ ROLE_KEYS[ro] }}</span><span class="player-icon" :style="iconStyle(female ? r.femaleTile : r.tile)" />{{ female ? r.femaleName : r.name }}
            </button>
          </div>
        </div>
        <div class="player-column">
          <div class="player-heading" aria-hidden="true">
            Race <kbd>{{ JUMP_KEY.race }}</kbd>
          </div>
          <div
            :class="active === 'race' ? 'player-list active' : 'player-list'"
            role="listbox"
            aria-label="Race"
            :aria-keyshortcuts="JUMP_KEY.race"
            @pointerdown="active = 'race'"
            @focus.capture="active = 'race'"
          >
            <button
              v-for="(r, ra) in choices.races"
              :key="ra"
              role="option"
              :aria-selected="ra === pick.race"
              :aria-keyshortcuts="RACE_KEYS[ra]"
              :class="ra === pick.race ? 'player-item selected' : 'player-item'"
              :disabled="!choices.validRace[pick.role][ra]"
              @click="chooseRace(ra, false)"
            >
              <span class="player-key" aria-hidden="true">{{ RACE_KEYS[ra] }}</span><span class="player-icon" :style="iconStyle(female ? r.femaleTile : r.tile)" />{{ r.name }}
            </button>
          </div>
        </div>
        <div class="player-about" aria-live="polite">
          <span v-if="role" class="player-portrait" aria-hidden="true" :style="portraitStyle" />
          <p>{{ role ? guidebookText(role.name) : null }}</p>
          <p>{{ race ? guidebookText(race.name) : null }}</p>
        </div>
      </div>
      <PlayerChoice
        label="Gender"
        :names="GENDERS"
        :keys="GENDER_KEYS"
        :jump="JUMP_KEY.gender"
        :value="pick.gender"
        :allowed="choices.validGender[pick.role][pick.race]"
        :active="active === 'gender'"
        @activate="active = 'gender'"
        @change="(i) => chooseGender(i, false)"
      />
      <PlayerChoice
        label="Alignment"
        :names="ALIGNS"
        :keys="ALIGN_KEYS"
        :jump="JUMP_KEY.align"
        :value="pick.align"
        :allowed="choices.validAlign[pick.role][pick.race]"
        :active="active === 'align'"
        @activate="active = 'align'"
        @change="(i) => chooseAlign(i, false)"
      />
      <div class="dialog-buttons">
        <button class="player-quit" aria-keyshortcuts="q" @click="emit('quit')"><span class="player-key" aria-hidden="true">q</span> Quit</button>
        <button aria-keyshortcuts="*" :disabled="active === 'play'" @click="randomizeActive"><span class="player-key" aria-hidden="true">*</span> Random</button>
        <button :class="active === 'play' ? 'primary active' : 'primary'" aria-keyshortcuts="y" @click="emit('done', pick)"><span class="player-key" aria-hidden="true">y</span> Play</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.player-dialog {
  width: min(720px, 92vw);
}
/* the lists stay side by side, and scroll with the text when it wraps below them on a small screen */
.player-lists {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  min-height: 0;
  overflow-y: auto;
  container-type: inline-size;
  padding: 4px;
  margin: -4px;
}
.player-list {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border);
  border-radius: 6px;
}
.player-item:disabled {
  opacity: 0.35;
}
.player-about {
  flex: 1 1 240px;
  color: var(--muted);
  line-height: 1.45;
}
.player-about p {
  margin: 0 0 10px;
}
.player-portrait {
  display: block;
  width: 96px;
  height: 96px;
  margin-bottom: 8px;
  background-repeat: no-repeat;
}
/* where the text has wrapped below the lists, the portrait would only push the buttons down */
@container (max-width: 539px) {
  /* the guidebook wraps below the lists here and no longer fits without clipping */
  .player-about {
    display: none;
  }
  /* 13 roles at 32px each fit the phone's list; the icons already carry the row */
  .player-item {
    padding-top: 0;
    padding-bottom: 0;
  }
}
.player-icon {
  width: 32px;
  height: 32px;
  flex: none;
  background-repeat: no-repeat;
}
</style>
