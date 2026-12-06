<script setup lang="ts">
import { computed } from "vue";
import { usePage } from "@inertiajs/vue3";
import type { SharedProps } from "../types";

const page = usePage<SharedProps>();
const name = computed(() => page.props.auth?.name ?? "guest");
</script>

<template>
  <p
    class="menu"
    :data-url="page.url"
    :data-page="page.component"
  >
    {{ page.props.appName }}: {{ name }}<span v-if="page.version"> ({{ page.version }})</span>
  </p>
</template>
