<script setup lang="ts">
import { Link } from "@inertiajs/vue3";

defineProps<{ to: string }>();
</script>

<template>
  <Link
    :href="to"
    class="nav"
  >
    <slot />
  </Link>
</template>

<style scoped>
.nav { color: red; }
</style>
