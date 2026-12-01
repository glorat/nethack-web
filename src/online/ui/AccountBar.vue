<!-- Who's signed in, in the landing bar, with their account's menu, or the way to sign in. -->
<script setup lang="ts">
import type { Profile } from "../account";
import AccountMenu from "./AccountMenu.vue";

defineProps<{ profile: Profile | null; signingIn: boolean }>();
const emit = defineEmits<{ signIn: []; signOut: [] }>();
</script>

<template>
  <!-- not known yet, which is neither signed in nor out -->
  <template v-if="profile">
    <AccountMenu v-if="profile.signedIn" :profile="profile" @sign-out="emit('signOut')" />
    <button v-else type="button" class="account" :disabled="signingIn" @click="emit('signIn')">{{ profile.email ? "Verify Email…" : "Sign In" }}</button>
  </template>
</template>
