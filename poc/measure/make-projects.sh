#!/usr/bin/env bash
# Make the two projects the build measurements compile: a copy of examples/greeting (small) and
# 150 copies of a mid-sized component (large). Written to /tmp so edits don't touch the repo.
set -euo pipefail
R=$(cd "$(dirname "$0")/../.." && pwd)
rm -rf /tmp/proj-small /tmp/proj-large
cp -r "$R/examples/greeting" /tmp/proj-small && rm -rf /tmp/proj-small/src
mkdir -p /tmp/proj-large/components
cat > /tmp/proj-large/ferrovue.config.json <<'J'
{ "components": "components", "out": "src/generated" }
J
for i in $(seq 1 150); do
cat > /tmp/proj-large/components/Card$i.vue <<V
<script setup lang="ts">
const props = defineProps<{ title: string; items: { id: number; label: string; done: boolean }[]; tone?: "info" | "warn"; count: number }>();
</script>

<template>
  <section class="card" :class="[tone ?? 'info', { empty: items.length === 0 }]">
    <h2 :title="title">{{ title }} ({{ count }})</h2>
    <ul v-if="items.length">
      <li v-for="item in items" :key="item.id" :class="{ done: item.done }">
        <span>{{ item.label }}</span><em v-if="item.done">done</em>
      </li>
    </ul>
    <p v-else>Nothing yet in card $i.</p>
    <slot name="footer" :count="count" />
  </section>
</template>
V
done
echo made
