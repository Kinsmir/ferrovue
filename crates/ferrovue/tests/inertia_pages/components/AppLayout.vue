<script setup lang="ts">
defineProps<{ appName: string; auth: { name: string } | null }>();
</script>

<template>
  <div class="shell">
    <header>{{ appName }}<span v-if="auth"> · {{ auth.name }}</span></header>
    <main><slot /></main>
  </div>
</template>
