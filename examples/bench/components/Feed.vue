<script setup lang="ts">
import { computed } from "vue";
import Post from "./Post.vue";

export interface Entry {
  id: number;
  title: string;
  author: string;
  likes: number;
  tags: string[];
}

const props = defineProps<{ entries: Entry[] }>();

// A component per item: what each costs Vue, against a function call in ferrovue.
const liked = computed(() => props.entries.filter((e) => e.likes > 10).length);
</script>

<template>
  <main class="feed">
    <h1>{{ entries.length }} posts, {{ liked }} liked</h1>
    <Post v-for="e in entries" :key="e.id" :title="e.title" :author="e.author" :likes="e.likes" :tags="e.tags" />
  </main>
</template>
