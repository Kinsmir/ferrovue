<script setup lang="ts">
defineProps<{ name: string; count: number }>();
</script>

<template>
  <p>{{ $t("shop.cart", count) }}|{{ $t("shop.hello", { name }) }}|{{ $t("shop.linked", { name }) }}|{{ $t("shop.nested.deep") }}</p>
  <p>{{ $t("admin.users.title") }}|{{ $t("admin.users.seen") }}|{{ $t("shop.missing") }}|{{ $t("shop.flat.key") }}|{{ $t("greeting", { name }) }}</p>
</template>
