<script setup lang="ts">
defineProps<{ name: string; unread: number }>();
</script>

<template>
  <p class="greeting">Hello, {{ name }}!<b v-if="unread">{{ unread }} new</b></p>
</template>
