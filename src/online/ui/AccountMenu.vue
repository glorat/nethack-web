<script setup lang="ts">
import { computed, ref, useId } from "vue";
import { playerAddress } from "../../port/modes";
import type { Profile } from "../account";

const props = defineProps<{ profile: Profile }>();
const emit = defineEmits<{ signOut: [] }>();

const id = useId();
const button = ref<HTMLButtonElement | null>(null);
const popup = ref<HTMLElement | null>(null);
const first = ref<HTMLElement | null>(null);
const name = computed(() => props.profile.handle ?? "Signed In");

const toggled = (e: ToggleEvent) => {
  if (e.newState === "open") first.value?.focus();
};
const toProfile = () => {
  popup.value?.hidePopover();
  button.value?.focus();
};
const signOut = () => {
  popup.value?.hidePopover();
  emit("signOut");
};
</script>

<template>
  <div class="account-menu">
    <button ref="button" type="button" class="account" aria-haspopup="menu" :popovertarget="id">{{ name }}</button>
    <div :id="id" ref="popup" popover class="account-popup" @toggle="toggled">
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
