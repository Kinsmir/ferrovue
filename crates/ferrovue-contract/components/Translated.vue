<script setup lang="ts">
defineProps<{ name: string }>();
</script>

<template>
  <p>{{ $t("hello", { name }) }}</p>
  <p v-if="$te('hello') && $te('hello', 'nl')">both</p>
</template>
