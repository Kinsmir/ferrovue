<script setup lang="ts">
import { computed } from "vue";

export interface Player {
  id: number;
  name: string;
  team: string;
  score: number;
  badges: string[];
}

const props = defineProps<{ players: Player[]; query: string; minScore: number; showStats: boolean }>();

// A chain of computeds, each reading the one before: Vue caches each and tracks what it reads.
const active = computed(() => props.players.filter((p) => p.score >= props.minScore));
const matching = computed(() => active.value.filter((p) => p.name.includes(props.query)));
const total = computed(() => matching.value.reduce((sum, p) => sum + p.score, 0));
const best = computed(() => matching.value.reduce((top, p) => (p.score > top ? p.score : top), 1));
const ranked = computed(() => matching.value.toSorted((a, b) => b.score - a.score).slice(0, 20));
const badges = computed(() => matching.value.flatMap((p) => p.badges));
const gold = computed(() => badges.value.filter((b) => b === "gold").length);
// Read only when `showStats` is set: Vue never works it out otherwise, and neither does ferrovue.
const median = computed(() => {
  const scores = matching.value.map((p) => p.score).toSorted((a, b) => a - b);
  return scores.at(scores.length / 2) ?? 0;
});
</script>

<template>
  <section class="leaderboard">
    <h2>{{ matching.length }} of {{ players.length }} players, {{ total }} points</h2>
    <ol>
      <li v-for="p in ranked" :key="p.id" :class="{ leader: p.score === best }">{{ p.name }} ({{ p.team }}): {{ p.score }}</li>
    </ol>
    <table>
      <tbody>
        <tr v-for="p in matching" :key="p.id">
          <td>{{ p.name }}</td>
          <td>{{ p.team }}</td>
          <td>{{ Math.round((p.score * 100) / best) }}%</td>
          <td>{{ matching.length }}</td>
        </tr>
      </tbody>
    </table>
    <p>{{ gold }} gold badges</p>
    <p v-if="showStats">median {{ median }}</p>
  </section>
</template>
