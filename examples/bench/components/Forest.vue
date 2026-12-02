<script setup lang="ts">
import { computed, ref, watch } from "vue";

export interface Leaf {
  label: string;
  values: number[];
}

export interface Branch {
  name: string;
  leaves: Leaf[];
}

const props = defineProps<{ branches: Branch[]; title: string }>();

// Deep watchers over a large tree. Vue walks the whole tree to track it, on the server too when
// one flushes in sync; on the server ferrovue leaves every `watch` to the client.
const changes = ref(0);
watch(() => props.branches, () => changes.value++, { deep: true, flush: "sync" });
watch(props, () => changes.value++, { deep: true });

const leafCount = computed(() => props.branches.reduce((n, b) => n + b.leaves.length, 0));
</script>

<template>
  <section class="forest">
    <h2>{{ title }}: {{ branches.length }} branches, {{ leafCount }} leaves, {{ changes }} changes</h2>
    <p v-for="b in branches" :key="b.name">{{ b.name }}: {{ b.leaves.length }}</p>
  </section>
</template>
