<script setup lang="ts">
import UserMenu from "../components/UserMenu.vue";

defineProps<{ greeting: string }>();
</script>

<template>
  <h1>{{ greeting }}</h1>
  <p>Two roots at {{ $page.url }}, the page {{ $page.component }}.</p>
  <UserMenu />
</template>
