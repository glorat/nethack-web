<!-- Who first earned each achievement online, most impressive first: every one still unclaimed is a first to take. -->
<script setup lang="ts">
import { computed } from "vue";
import { playerAddress, scoresAddress } from "../../port/modes";
import type { Firsts } from "../server/public-data";
import { shareAddress } from "../share";
import { day } from "./profile-dates";
import { useFirsts } from "./queries";
import { useSlow } from "./slow";

const { data, error, isLoading } = useFirsts();
const found = computed((): Firsts | "failed" | undefined => data.value ?? (error.value ? "failed" : undefined));
const slow = useSlow(() => found.value === undefined && isLoading.value);
const claimed = computed(() => (found.value && found.value !== "failed" ? found.value.firsts.filter((f) => f.first).length : 0));
</script>

<template>
  <main class="page-main">
    <div class="page-head">
      <h1>Firsts</h1>
      <a :href="scoresAddress()">All High Scores</a>
    </div>
    <section class="frame" aria-labelledby="firsts-label">
      <h2 class="frame-label" id="firsts-label">The first to earn each achievement</h2>
      <p class="firsts-note">Only players with a name can hold a first. Sign in and choose one, and the firsts your games earn are yours.</p>
      <template v-if="found !== undefined">
        <p v-if="found === 'failed'" class="empty" role="alert">Can't reach the server right now. Try again in a moment.</p>
        <template v-else>
          <p class="firsts-count">{{ `${claimed.toLocaleString()} of ${(found.firsts.length + found.hiddenUnclaimed).toLocaleString()} claimed` }}</p>
          <ul class="achievements">
            <li v-for="f in found.firsts" :key="f.id" :class="f.first ? 'earned' : 'locked'">
              <strong>{{ f.name }}</strong>
              <span>{{ f.description }}</span>
              <small v-if="f.first"
                ><a :href="playerAddress(f.first.handle)">{{ f.first.handle }}</a
                >{{ `, ${day(f.first.at)}, turn ${f.first.turn.toLocaleString()}, in ` }}<a :href="shareAddress('', f.first.game)">this game</a></small
              >
              <small v-else>Unclaimed</small>
            </li>
          </ul>
          <p v-if="found.hiddenUnclaimed" class="firsts-note">
            {{ `And ${found.hiddenUnclaimed.toLocaleString()} hidden ${found.hiddenUnclaimed === 1 ? "one" : "ones"}, named once someone earns it.` }}
          </p>
        </template>
      </template>
      <p v-else-if="slow" class="empty" role="status">Loading…</p>
    </section>
  </main>
</template>

<style scoped>
.firsts-note {
  margin: 0 0 8px;
  color: var(--muted);
  font-size: 12.5px;
}
.firsts-count {
  margin: 0 0 10px;
  font-size: 12.5px;
}
.achievements + .firsts-note {
  margin-top: 12px;
}
</style>
