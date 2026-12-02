<script setup lang="ts">
import AppLayout from "../../components/AppLayout.vue";
import SettingsLayout from "../../components/SettingsLayout.vue";

defineOptions({ layout: [AppLayout, SettingsLayout] });
defineProps<{ email: string }>();
</script>

<template>
  <form><input name="email" :value="email" /></form>
</template>
