<script setup lang="ts">
// Four bars driven by CSS only: no audio analysis, no timers, zero CPU when paused.
defineProps<{ playing: boolean; color?: string; height?: number }>()
</script>

<template>
  <span class="eq" :class="{ playing }" :style="{ height: (height || 14) + 'px', color: color || 'var(--ink)' }" aria-hidden="true">
    <i /><i /><i /><i />
  </span>
</template>

<style scoped>
.eq {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex: none;
}
i {
  width: 3px;
  height: 30%;
  border-radius: 2px;
  background: currentColor;
  transition: height var(--t-mid) var(--ease);
}
.playing i {
  animation: bar 0.9s var(--ease) infinite alternate;
}
.playing i:nth-child(2) {
  animation-duration: 0.7s;
  animation-delay: -0.3s;
}
.playing i:nth-child(3) {
  animation-duration: 1.05s;
  animation-delay: -0.5s;
}
.playing i:nth-child(4) {
  animation-duration: 0.8s;
  animation-delay: -0.2s;
}
@keyframes bar {
  from {
    height: 25%;
  }
  to {
    height: 100%;
  }
}
[data-motion='reduced'] .playing i {
  animation: none;
  height: 70%;
}
</style>
