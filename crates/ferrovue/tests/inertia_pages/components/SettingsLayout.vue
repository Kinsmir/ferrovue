<script setup lang="ts">
import UserMenu from "./UserMenu.vue";

defineProps<{ section: string }>();
</script>

<template>
  <section :data-section="section">
    <nav>
      <slot name="nav">
        Settings
      </slot>
    </nav>
    <UserMenu />
    <slot />
  </section>
</template>
