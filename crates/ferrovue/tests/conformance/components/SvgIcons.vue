<script setup lang="ts">
import SvgIcon from "./SvgIcon.vue";

defineProps<{ label: string; rule: string }>();
</script>

<template>
  <p>
    <SvgIcon
      :label="label"
      v-bind="{ viewBox: '0 0 16 16', fillRule: rule, strokeWidth: '2' }"
      :aria-label="label"
    />
    <SvgIcon :label="label" />
    <svg><foreignObject v-bind="{ viewBox: '0 0 1 1', clipPathUnits: rule }" /></svg>
  </p>
</template>
