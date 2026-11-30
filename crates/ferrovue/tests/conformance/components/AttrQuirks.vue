<script setup lang="ts">
defineProps<{
  label: string;
  note?: string;
}>();
</script>

<template>
  <div>
    <p v-bind="{ '^title': label, 'a^': label, '.value': label }">keys</p>
    <p v-bind="{ hidden: label, disabled: note, inert: label, open: true, required: false }">booleans</p>
    <label htmlFor="f" className="c">static DOM property names</label>
    <output htmlFor="f" for="g" acceptCharset="x">kept</output>
    <svg className="s" />
  </div>
</template>
