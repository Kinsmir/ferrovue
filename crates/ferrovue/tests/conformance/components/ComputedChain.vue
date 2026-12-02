<script setup lang="ts">
import { computed } from "vue";

interface Row {
  id: number;
  name: string;
  score: number;
  tags: string[];
}

const props = defineProps<{ rows: Row[]; query: string; min: number; details: boolean; stats: boolean }>();

const visible = computed(() => props.rows.filter((r) => r.score >= props.min));
const matching = computed(() => visible.value.filter((r) => r.name.includes(props.query)));
const total = computed(() => matching.value.reduce((sum, r) => sum + r.score, 0));
const best = computed(() => matching.value.reduce((top, r) => (r.score > top ? r.score : top), 0));
const labels = computed(() => matching.value.map((r) => `${r.name} (${r.score})`));
const shown = computed(() => labels.value.slice(0, 50));
const tags = computed(() => matching.value.flatMap((r) => r.tags));
const tagged = computed(() => tags.value.filter((t) => t.startsWith(props.query)).length);
const median = computed(() => {
  const sorted = matching.value.map((r) => r.score).toSorted((a, b) => a - b);
  return sorted.at(sorted.length / 2) ?? 0;
});
const ranked = computed(() => matching.value.toSorted((a, b) => b.score - a.score).slice(0, 10));
</script>

<template>
  <section>
    <h2>{{ matching.length }} of {{ rows.length }} rows, {{ total }} points, best {{ best }}</h2>
    <ul>
      <li v-for="label in shown" :key="label">{{ label }}</li>
    </ul>
    <ol>
      <li v-for="r in ranked" :key="r.id" :class="{ best: r.score === best }">{{ r.name }}: {{ Math.round((r.score * 100) / best) }}%</li>
    </ol>
    <table v-if="details"><tbody>
      <tr v-for="r in matching" :key="r.id">
        <td>{{ r.name }}</td>
        <td>{{ r.score }}</td>
        <td :class="{ top: r.score === best }">{{ r.score * matching.length }}/{{ total }}</td>
      </tr>
    </tbody></table>
    <p v-if="stats">median {{ median }}</p>
    <p>{{ tagged }} tagged</p>
  </section>
</template>
