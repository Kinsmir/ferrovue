<script setup lang="ts">
import { Head } from "@inertiajs/vue3";

defineProps<{ user: { id: number; name: string; bio?: string }; canEdit: boolean }>();
</script>

<template>
  <article class="user">
    <Head :title="user.name">
      <meta
        name="description"
        :content="user.bio ?? ''"
        head-key="description"
      >
      <meta
        v-if="canEdit"
        name="robots"
        content="noindex"
      >
    </Head>
    <h1>{{ user.name }} <small>#{{ user.id }}</small></h1>
    <p v-if="user.bio">
      {{ user.bio }}
    </p>
    <a
      v-if="canEdit"
      :href="`/users/${user.id}/edit`"
    >Edit</a>
  </article>
</template>
