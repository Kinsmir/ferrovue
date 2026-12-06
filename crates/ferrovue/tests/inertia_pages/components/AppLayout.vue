<script setup lang="ts">
import { Head } from "@inertiajs/vue3";

defineProps<{ appName: string; auth: { name: string } | null }>();
</script>

<template>
  <div class="shell">
    <Head>
      <meta
        name="description"
        :content="appName"
        head-key="description"
      >
      <link
        rel="icon"
        href="/favicon.ico"
      >
    </Head>
    <header>{{ appName }}<span v-if="auth"> · {{ auth.name }}</span></header>
    <main><slot /></main>
  </div>
</template>
