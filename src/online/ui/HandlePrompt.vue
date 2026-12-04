<!-- A signed-in player's choice of handle, which the server grants in its own time. -->
<script setup lang="ts">
import { computed, ref } from "vue";
import { HANDLE_FORMAT, HANDLE_HINT, type Profile, requestNote } from "../account";
import { askForHandle, loadProfile } from "../server/api";

const props = defineProps<{ profile: Profile }>();
const emit = defineEmits<{ profile: [profile: Profile] }>();

const handle = ref("");
const state = ref<"choosing" | "sending" | "awaiting" | "failed">("choosing");
const valid = computed(() => HANDLE_FORMAT.test(handle.value));
const note = computed(() => (state.value === "choosing" ? requestNote(props.profile) : null));
const send = async () => {
  state.value = "sending";
  try {
    await askForHandle(handle.value);
    state.value = "awaiting";
    const fresh = await loadProfile();
    // a refusal comes back as a note on the request, to choose again
    if (fresh.handle || requestNote(fresh)) state.value = "choosing";
    emit("profile", fresh);
  } catch (e) {
    console.warn("couldn't ask for a handle", e);
    state.value = "failed";
  }
};
const submit = () => {
  if (valid.value && state.value !== "sending") void send();
};
</script>

<template>
  <form class="frame handle-prompt" @submit.prevent="submit">
    <h2 class="frame-label">Choose your handle</h2>
    <p>The name others see on all your games and scores, whatever you call your characters. It can't be changed for now.</p>
    <label for="handle">Handle</label>
    <input id="handle" v-model="handle" maxlength="20" autocomplete="off" aria-describedby="handle-hint" />
    <small id="handle-hint">{{ HANDLE_HINT }}</small>
    <button type="submit" class="primary" :disabled="!valid || state === 'sending'">Request Handle</button>
    <p v-if="note" role="alert">{{ note }}</p>
    <p v-if="state === 'awaiting'" role="status">Checking your handle…</p>
    <p v-if="state === 'failed'" role="alert">Can't reach the server. Try again.</p>
  </form>
</template>

<style scoped>
.handle-prompt {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.handle-prompt small {
  color: var(--muted);
}
.handle-prompt button {
  align-self: flex-start;
}
</style>
