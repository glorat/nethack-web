<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { playerAddress } from "../../port/modes";
import type { Profile } from "../account";

const props = defineProps<{ profile: Profile }>();
const emit = defineEmits<{ signOut: [] }>();

const open = ref(false);
const button = ref<HTMLButtonElement | null>(null);
const first = ref<HTMLElement | null>(null);
const name = computed(() => props.profile.handle ?? "Signed In");

const onKey = (e: KeyboardEvent) => {
  if (e.key !== "Escape") return;
  e.preventDefault();
  open.value = false;
  button.value?.focus();
};
const close = () => (open.value = false);
const listen = (on: boolean) => {
  const change = on ? window.addEventListener : window.removeEventListener;
  change("keydown", onKey);
  change("blur", close);
};
// once it's drawn and before paint, so a key pressed as the menu appears already finds it listening
watch(
  open,
  (now) => {
    listen(now);
    if (now) first.value?.focus();
  },
  { flush: "post" },
);
onBeforeUnmount(() => listen(false));

const focusOut = (e: FocusEvent) => {
  if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) open.value = false;
};
const toProfile = () => {
  open.value = false;
  button.value?.focus();
};
const signOut = () => {
  open.value = false;
  emit("signOut");
};
</script>

<template>
  <div class="account-menu" @focusout="focusOut">
    <div v-if="open" class="menubar-backdrop" @mousedown="open = false" />
    <button ref="button" type="button" class="account" aria-haspopup="menu" :aria-expanded="open" @click="open = !open">{{ name }}</button>
    <div v-if="open" class="account-popup">
      <div class="account-who">
        <strong>{{ name }}</strong>
        <span v-if="profile.email">{{ profile.email }}</span>
      </div>
      <hr />
      <div role="menu" aria-label="Account">
        <a v-if="profile.handle" :ref="(el) => (first = el as HTMLElement | null)" role="menuitem" :href="playerAddress(profile.handle)" @click="toProfile">Your Profile</a>
        <button :ref="(el) => profile.handle || (first = el as HTMLElement | null)" type="button" role="menuitem" @click="signOut">Sign Out</button>
      </div>
    </div>
  </div>
</template>
