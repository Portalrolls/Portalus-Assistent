<script setup lang="ts" generic="T extends string">
const model = defineModel<T>({ required: true })
defineProps<{ options: { value: T; label: string }[]; label?: string }>()
</script>

<template>
  <div class="seg" role="radiogroup" :aria-label="label">
    <button v-for="o in options" :key="o.value" type="button" role="radio" :aria-checked="model === o.value" :class="{ on: model === o.value }" @click="model = o.value">
      {{ o.label }}
    </button>
  </div>
</template>

<style scoped>
.seg {
  display: flex;
  padding: 3px;
  gap: 2px;
  border-radius: 11px;
  background: var(--raised);
  box-shadow: var(--control-inset);
}
.seg button {
  flex: 1;
  height: 28px;
  padding: 0 10px;
  border-radius: 8px;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--muted);
  white-space: nowrap;
  transition: background var(--t-mid) var(--ease), color var(--t-mid);
}
.seg button.on {
  background: var(--raised-2);
  color: var(--accent);
  box-shadow: var(--control-shadow);
}
[data-material='neu'] .seg button.on {
  background: var(--island-fill);
}
</style>
