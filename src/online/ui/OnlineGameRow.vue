<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { ascended, type FinishedGame, gameWatchAddress, outcome } from "../results";
import { described, endedOn } from "./finished-games";
import { useDeleteGame } from "./queries";
import ShareButton from "./ShareButton.vue";

type Asking = "no" | "sure?" | "deleting" | "unsaved" | "failed";

const PROBLEMS: Partial<Record<Asking, string>> = {
  unsaved: "This game is still being saved. You can delete it in a few minutes.",
  failed: "Couldn't delete this game. Try again.",
};

const props = defineProps<{ game: FinishedGame }>();
const emit = defineEmits<{ deleted: []; shared: [note: string] }>();

const asking = ref<Asking>("no");
const keep = ref<HTMLButtonElement | null>(null);
const del = ref<HTMLButtonElement | null>(null);
watch(
  asking,
  (now, before) => {
    if (now === "sure?") keep.value?.focus();
    else if (now === "no" && before !== "no") del.value?.focus();
  },
  { flush: "post" },
);
const deleting = computed(() => asking.value === "deleting");
const { deleteGame, forget } = useDeleteGame();
const remove = () => {
  if (deleting.value) return;
  asking.value = "deleting";
  deleteGame(props.game.game).then(
    (done) => {
      if (done !== "deleted") return void (asking.value = "unsaved");
      emit("deleted");
      forget(props.game.game);
    },
    (e) => {
      console.warn("couldn't delete the game", e);
      asking.value = "failed";
    },
  );
};
const label = computed(() => described(props.game));
</script>

<template>
  <li :class="ascended(game.result) ? 'ascended' : undefined">
    <strong>{{ game.result?.points !== undefined ? game.result.points.toLocaleString() : "–" }}</strong>
    <span>{{ outcome(game) }}</span>
    <small>{{ endedOn(game.endedAt) }}</small>
    <span class="online-actions">
      <a :href="gameWatchAddress(game.game)" :aria-label="`Watch ${label}`">Watch</a>
      <ShareButton v-if="game.result" :game="game.game" :label="label" @shared="(n) => emit('shared', n)" />
      <button ref="del" type="button" class="row-delete" :aria-label="`Delete ${label}`" :aria-expanded="asking !== 'no'" :disabled="asking !== 'no'" @click="asking = 'sure?'">Delete</button>
    </span>
    <div v-if="asking !== 'no'" class="row-confirm" role="group" :aria-label="`Delete ${label}`">
      <p>Delete this game? It goes from the site, your achievements and the high scores, and you can't undo it.</p>
      <p role="alert" :class="PROBLEMS[asking] ? undefined : 'visually-hidden'">{{ PROBLEMS[asking] ?? "" }}</p>
      <!-- not disabled while deleting, as that would take the focus with it -->
      <button type="button" class="danger" :aria-disabled="deleting" @click="remove">{{ deleting ? "Deleting…" : "Delete Game" }}</button>
      <button ref="keep" type="button" :aria-disabled="deleting" @click="!deleting && (asking = 'no')">Keep It</button>
    </div>
  </li>
</template>

<style scoped>
.online-actions {
  display: flex;
  gap: 12px;
  align-items: baseline;
}
.row-delete:hover:not(:disabled) {
  color: var(--danger);
}
.row-confirm {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  padding: 8px;
  border: 1px solid var(--frame, var(--border));
}
.row-confirm p {
  flex-basis: 100%;
  margin: 0;
}
</style>
