<script setup lang="ts">
export interface Props {
  title: string;
  author: string;
  likes: number;
  tags: string[];
}

defineProps<Props>();
</script>

<template>
  <article class="post">
    <h3>{{ title }}</h3>
    <p class="by">by {{ author }}, {{ likes }} {{ likes === 1 ? "like" : "likes" }}</p>
    <ul v-if="tags.length">
      <li v-for="t in tags" :key="t">#{{ t }}</li>
    </ul>
  </article>
</template>
