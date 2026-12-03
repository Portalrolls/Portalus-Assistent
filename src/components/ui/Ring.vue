<script setup lang="ts">
defineProps<{ value: number; size?: number; stroke?: number; color?: string }>()
</script>

<template>
  <svg :width="size || 28" :height="size || 28" viewBox="0 0 36 36" class="ring" aria-hidden="true">
    <circle cx="18" cy="18" r="15" class="bg" :style="{ strokeWidth: stroke || 3.5 }" />
    <circle cx="18" cy="18" r="15" class="fg" :style="{ strokeWidth: stroke || 3.5, stroke: color || 'var(--ink)', strokeDashoffset: 94.25 * (1 - Math.max(0, Math.min(1, value))) }" />
    <slot />
  </svg>
</template>

<style scoped>
.ring {
  transform: rotate(-90deg);
  flex: none;
}
circle {
  fill: none;
}
.bg {
  stroke: var(--raised-2);
}
.fg {
  stroke-linecap: round;
  stroke-dasharray: 94.25;
  transition: stroke-dashoffset 400ms var(--ease);
}
</style>
