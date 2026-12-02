<script setup lang="ts">
defineProps<{ section: string }>();
</script>

<template>
  <section :data-section="section">
    <nav><slot name="nav">Settings</slot></nav>
    <slot />
  </section>
</template>
