<script setup lang="ts">
import { computed } from 'vue'
const props = defineProps<{ values: number[]; max?: number; width?: number; height?: number; color?: string }>()
const W = computed(() => props.width || 120)
const H = computed(() => props.height || 36)
const path = computed(() => {
  const v = props.values
  if (v.length < 2) return ''
  const max = props.max ?? Math.max(1, ...v)
  const step = W.value / 59
  const off = W.value - (v.length - 1) * step
  return v.map((x, i) => `${i ? 'L' : 'M'}${(off + i * step).toFixed(1)},${(H.value - 2 - (Math.min(x, max) / max) * (H.value - 4)).toFixed(1)}`).join('')
})
const area = computed(() => (path.value ? `${path.value}L${W.value},${H.value}L${W.value - (props.values.length - 1) * (W.value / 59)},${H.value}Z` : ''))
</script>

<template>
  <svg :width="W" :height="H" :viewBox="`0 0 ${W} ${H}`" class="spark" aria-hidden="true">
    <path :d="area" class="area" :style="{ fill: color || 'var(--ink)' }" />
    <path :d="path" class="line" :style="{ stroke: color || 'var(--ink)' }" />
  </svg>
</template>

<style scoped>
.spark {
  display: block;
  width: 100%;
}
.line {
  fill: none;
  stroke-width: 1.6;
  stroke-linejoin: round;
}
.area {
  opacity: 0.1;
}
</style>
