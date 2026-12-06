<script setup lang="ts">
import { Head } from "@inertiajs/vue3";
import AppLayout from "../../components/AppLayout.vue";
import SettingsLayout from "../../components/SettingsLayout.vue";

defineOptions({ layout: [AppLayout, SettingsLayout] });
defineProps<{ email: string; user: string }>();
</script>

<template>
  <Head><title>Profile of {{ user }}</title></Head>
  <form>
    <input
      name="email"
      :value="email"
    >
  </form>
</template>
