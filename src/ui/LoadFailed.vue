<!-- In place of a page whose code couldn't be fetched. -->
<script setup lang="ts">
import { useTitle } from "./page-title";

useTitle("nethack.app");
const tryAgain = () => location.reload();
</script>

<template>
  <div class="landing">
    <header class="landing-bar">
      <a class="landing-title" href="/">nethack.app</a>
    </header>
    <main class="legal">
      <div role="alert">
        <h1>This page didn't load</h1>
        <p>Check your connection, then try again.</p>
      </div>
      <p>
        <button type="button" class="primary" @click="tryAgain">Try Again</button>
      </p>
    </main>
  </div>
</template>
