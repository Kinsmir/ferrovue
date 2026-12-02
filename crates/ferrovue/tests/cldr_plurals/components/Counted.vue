<script setup lang="ts">
import type { Float } from "ferrovue/types";
defineProps<{ counts: number[]; share: Float }>();
</script>

<template>
  <ul>
    <li v-for="c in counts" :key="c">{{ $t("apples", c) }} / {{ $t("files", { n: c }) }} / {{ $t("link", c) }} / {{ $t("only", c) }} / {{ $t("seeing", c) }}</li>
  </ul>
  <p>{{ $t("apples", { count: share }) }} / {{ $t("files", { n: share }) }}</p>
</template>
