<script setup lang="ts">
import { Link, router } from "@inertiajs/vue3";
import NavLink from "../components/NavLink.vue";
import InfoCard from "../components/InfoCard.vue";

defineProps<{ id: number; path: string; paths: string[] }>();

function reload() {
  router.reload();
}
</script>

<template>
  <nav>
    <Link
      href="/users"
      class="plain"
      @click="reload"
    >
      Users
    </Link>
    <Link
      :href="`/users/${id}/edit`"
      :class="{ on: id > 1 }"
      prefetch
      preserve-scroll
      :only="['user']"
    >
      Edit <b>{{ id }}</b>
    </Link>
    <Link
      :href="path"
      data-x="1"
    >
      Given
    </Link>
    <Link
      href="/a b/../c?q=a b'#top it"
      title="Literal"
    >
      Literal
    </Link>
    <Link
      href="HTTPS://Example.COM:443/x"
      target="_blank"
    >
      Away
    </Link>
    <Link
      href="/logout"
      method="post"
      :data="{ id }"
    >
      Log out
    </Link>
    <Link
      :href="{ url: `/users/${id}`, method: 'delete' }"
      class="danger"
    >
      Delete
    </Link>
    <Link
      href="/settings"
      as="li"
      :style="{ color: 'red' }"
    >
      Settings
    </Link>
    <Link
      href="/submit"
      as="button"
      type="submit"
    >
      Submit
    </Link>
    <NavLink
      to="/home"
      class="extra"
      data-y="2"
    >
      Home <b>!</b>
    </NavLink>
    <InfoCard>
      <Link
        href="/in-slot"
        class="slotted"
      >
        <i>{{ id }}</i> in a card
      </Link>
      <NavLink to="/nav-in-slot">
        <em>nav</em>
      </NavLink>
    </InfoCard>
    <NavLink
      v-for="p in paths"
      :key="p"
      :to="p"
    >
      {{ p }}
    </NavLink>
  </nav>
</template>

<style scoped>
nav { display: flex; }
</style>
