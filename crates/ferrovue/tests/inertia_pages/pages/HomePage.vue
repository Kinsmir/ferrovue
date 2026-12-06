<script setup lang="ts">
import { Head } from "@inertiajs/vue3";
import UserMenu from "../components/UserMenu.vue";

defineProps<{ greeting: string }>();
</script>

<template>
  <Head>
    <title>Home &amp; away</title><meta
      name="greeting"
      :content="greeting"
      async
    >
  </Head>
  <h1>{{ greeting }}</h1>
  <p>Two roots at {{ $page.url }}, the page {{ $page.component }}.</p>
  <UserMenu />
</template>
