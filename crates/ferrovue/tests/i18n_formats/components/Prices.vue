<script setup lang="ts">
import { useI18n } from "vue-i18n";
import type { Float } from "ferrovue/types";
defineProps<{ amounts: Float[]; count: number }>();
const { n } = useI18n();
</script>

<template>
  <ul>
    <li v-for="a in amounts">{{ $n(a, "price") }} | {{ n(a, "share") }} | {{ $n(a, "exact") }} | {{ $n(a, "plain") }} | {{ $n(a, "yen") }} | {{ $n(a, "missing") }} | {{ $n(a, "price", "nl") }}</li>
  </ul>
  <p :title="$n(count)">{{ $n(count) }} {{ n(count, "price", "de-CH") }}</p>
</template>
