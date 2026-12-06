<template>
  <section class="card">
    <slot />
  </section>
</template>

<style scoped>
.card { padding: 1em; }
.card :slotted(a) { color: blue; }
</style>
