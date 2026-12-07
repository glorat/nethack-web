<!-- Every change worth a player's notice, newest first. -->
<script setup lang="ts">
import news from "../whats-new.yaml";

const shownDate = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
</script>

<template>
  <main class="page-main">
    <div class="page-head">
      <h1>What's New</h1>
    </div>
    <section v-for="group in news" :key="group.date" class="frame" :aria-labelledby="`news-${group.date}`">
      <h2 class="frame-label" :id="`news-${group.date}`"><time :datetime="group.date">{{ shownDate(group.date) }}</time></h2>
      <ul>
        <li v-for="(change, i) in group.changes" :key="i">{{ change }}</li>
      </ul>
    </section>
  </main>
</template>

<style scoped>
.page-main { max-width: 760px; }
ul { margin: 0; padding-left: 18px; }
li + li { margin-top: 4px; }
</style>
