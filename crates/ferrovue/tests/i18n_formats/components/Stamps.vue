<script setup lang="ts">
import { useI18n } from "vue-i18n";
defineProps<{ times: Date[]; ms: number }>();
const { d } = useI18n();
</script>

<template>
  <ul>
    <li v-for="t in times">{{ $d(t, "short") }} | {{ d(t, "stamp") }} | {{ $d(t, "clock") }} | {{ $d(t, "day") }} | {{ $d(t, "missing") }} | {{ $d(t, "short", "nl") }}</li>
  </ul>
  <p :title="$d(ms, 'short')">{{ d(ms, "clock", "hi") }} {{ d(ms, "short", "de-CH") }}</p>
</template>
