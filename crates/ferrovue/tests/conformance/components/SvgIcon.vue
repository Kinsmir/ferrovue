<script setup lang="ts">
defineProps<{ label: string }>();
</script>

<template>
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
  >
    <title>{{ label }}</title>
  </svg>
</template>
