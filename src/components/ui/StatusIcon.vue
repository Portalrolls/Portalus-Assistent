<script setup lang="ts">
// Spinner that morphs into a drawn check or cross. Used by every activity in the app.
defineProps<{ state: 'progress' | 'done' | 'fail' | 'idle' | 'run' | 'ok' | 'stopped'; size?: number; progress?: number }>()
</script>

<template>
  <svg class="status" :class="state" :width="size || 22" :height="size || 22" viewBox="0 0 24 24" aria-hidden="true">
    <circle class="track" cx="12" cy="12" r="10" />
    <circle
      v-if="progress != null && (state === 'progress' || state === 'run')"
      class="bar"
      cx="12"
      cy="12"
      r="10"
      :style="{ strokeDashoffset: 62.83 * (1 - Math.max(0, Math.min(1, progress))) }"
    />
    <circle v-else class="ring" cx="12" cy="12" r="10" />
    <path v-if="state === 'done' || state === 'ok'" class="mark" d="M7.5 12.4l3 3 6-6.4" />
    <g v-else-if="state === 'fail'" class="mark">
      <path d="M8.5 8.5l7 7" />
      <path d="M15.5 8.5l-7 7" style="animation-delay: 120ms" />
    </g>
    <rect v-else-if="state === 'stopped'" class="stopmark" x="8.5" y="8.5" width="7" height="7" rx="1.5" />
  </svg>
</template>

<style scoped>
.status {
  flex: none;
  overflow: visible;
}
circle {
  fill: none;
  stroke-width: 2.2;
}
.track {
  stroke: var(--raised-2);
}
.ring {
  stroke: var(--ink);
  stroke-linecap: round;
  stroke-dasharray: 18 45;
  transform-origin: center;
  animation: spin 0.9s linear infinite;
  transition: stroke-dasharray var(--t-mid) var(--ease), stroke var(--t-mid);
}
.bar {
  stroke: var(--ink);
  stroke-linecap: round;
  stroke-dasharray: 62.83;
  transform: rotate(-90deg);
  transform-origin: center;
  transition: stroke-dashoffset 300ms var(--ease);
}
.done .ring,
.ok .ring {
  animation: none;
  stroke: var(--ok);
  stroke-dasharray: 63 0;
  animation: close 360ms var(--ease) both;
}
.fail .ring {
  animation: none;
  stroke: var(--bad);
  stroke-dasharray: 63 0;
  animation: close 360ms var(--ease) both;
}
.stopped .ring {
  animation: none;
  stroke: var(--muted);
  stroke-dasharray: 63 0;
}
.stopmark {
  fill: var(--muted);
}
.idle .ring {
  animation: none;
  stroke-dasharray: 0 63;
}
.mark,
.mark path {
  fill: none;
  stroke-width: 2.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.done .mark,
.ok .mark {
  stroke: var(--ok);
  stroke-dasharray: 16;
  stroke-dashoffset: 16;
  animation: draw 320ms 180ms var(--ease) forwards;
}
.fail .mark path {
  stroke: var(--bad);
  stroke-dasharray: 10;
  stroke-dashoffset: 10;
  animation: draw 240ms 180ms var(--ease) forwards;
}
@keyframes draw {
  to {
    stroke-dashoffset: 0;
  }
}
@keyframes close {
  from {
    stroke-dasharray: 18 45;
  }
}
</style>
