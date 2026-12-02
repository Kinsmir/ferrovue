<script setup lang="ts">
defineProps<{ user: { id: number; name: string; bio?: string }; canEdit: boolean }>();
</script>

<template>
  <article class="user">
    <h1>{{ user.name }} <small>#{{ user.id }}</small></h1>
    <p v-if="user.bio">{{ user.bio }}</p>
    <a v-if="canEdit" :href="`/users/${user.id}/edit`">Edit</a>
  </article>
</template>
