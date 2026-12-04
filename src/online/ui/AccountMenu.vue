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
    <div :id="id" ref="popup" popover="auto" class="account-popup" @toggle="toggled">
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

<style scoped>
.account-popup {
  /* below the handle, ending at its right edge, or starting at its left edge where that would run off the screen */
  position-anchor: --account;
  position-area: bottom span-left;
  position-try-fallbacks: flip-inline;
  margin: 4px 0 0;
  min-width: 220px;
  max-width: calc(100vw - 32px);
  padding: 4px;
  color: inherit;
  background: var(--panel);
  border: 1px solid var(--border);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
}
.account-who {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px 10px;
}
.account-who span {
  color: var(--muted);
  overflow-wrap: anywhere;
}
.account-popup hr {
  border: none;
  border-top: 1px solid var(--border);
  margin: 4px 0;
}
.account-popup [role="menuitem"] {
  width: 100%;
  background: none;
  border: none;
  padding: 4px 10px;
  text-align: left;
}
.account-popup a[role="menuitem"] {
  display: block;
  box-sizing: border-box;
  color: inherit;
  text-decoration: none;
}
.account-popup [role="menuitem"]:hover,
.account-popup [role="menuitem"]:focus-visible {
  background: var(--menu-hover);
  color: var(--on-menu-hover);
}
</style>
