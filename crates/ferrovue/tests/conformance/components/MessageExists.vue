<script setup lang="ts">
import { useI18n } from "vue-i18n";

const props = defineProps<{ name: string; locale: string }>();
const { te } = useI18n();
</script>

<template>
  <p>{{ $te("shop.hello") }}|{{ te("admin.users.title") }}|{{ $te("admin.users.title", "nl") }}|{{ te("shop.hello", "nl") }}|{{ $te("shop.nested") }}|{{ $te("shop.flat.key") }}|{{ $te("") }}</p>
  <p>{{ te(props.name) }}|{{ te(props.name, props.locale) }}|{{ $te("shop." + props.name) }}</p>
  <p v-if="te('shop.missing')">never</p>
  <p v-else-if="$te('greeting', props.locale)">{{ $t("greeting", { name: props.name }) }}</p>
  <p v-else>no greeting for {{ props.name }} in {{ props.locale }}</p>
</template>
