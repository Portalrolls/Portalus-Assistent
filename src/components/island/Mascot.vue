<script setup lang="ts">
// Portalus himself: two eyes. Every mood is a shape of the eyes, nothing else.
import { computed } from 'vue'
import { mood, gaze, level } from '../../lib/mascot'

const props = defineProps<{ size?: number; color?: string }>()
const s = computed(() => props.size || 26)

const look = computed(() => {
  const m = mood.value
  if (m === 'thinking') return { x: 2.2, y: -2 }
  if (m === 'working') return { x: gaze.value.x * 5, y: gaze.value.y * 3 }
  return { x: 0, y: 0 }
})

const eyeH = computed(() => {
  const m = mood.value
  if (m === 'listening' || m === 'speaking') return 7 + level.value * 5
  if (m === 'working') return 5
  if (m === 'surprised') return 11
  return 10
})
</script>

<template>
  <svg class="mascot" :class="mood" :width="s" :height="s" viewBox="0 0 32 32" :style="{ color: color || 'var(--ink)' }" aria-hidden="true">
    <g class="eyes" :style="{ transform: `translate(${look.x}px, ${look.y}px)` }">
      <template v-if="mood === 'happy' || mood === 'music'">
        <path class="arc l" d="M7 17.5q3.5-5 7 0" />
        <path class="arc r" d="M18 17.5q3.5-5 7 0" />
      </template>
      <template v-else-if="mood === 'sleeping'">
        <path class="arc" d="M7 16q3.5 3 7 0" />
        <path class="arc" d="M18 16q3.5 3 7 0" />
      </template>
      <template v-else-if="mood === 'error'">
        <path class="arc" d="M8 12.5l5 3.5-5 3.5" />
        <path class="arc" d="M24 12.5l-5 3.5 5 3.5" />
      </template>
      <template v-else-if="mood === 'surprised'">
        <circle class="eye" cx="10.5" cy="16" r="4.4" />
        <circle class="eye" cx="21.5" cy="16" r="4.4" />
      </template>
      <template v-else>
        <rect class="eye blink" x="8" :y="16 - eyeH / 2" width="5" :height="eyeH" rx="2.5" />
        <rect class="eye blink" x="19" :y="16 - eyeH / 2" width="5" :height="eyeH" rx="2.5" />
      </template>
    </g>
    <g v-if="mood === 'thinking'" class="dots">
      <circle cx="26" cy="7" r="1.3" />
      <circle cx="29" cy="4" r="0.9" />
    </g>
    <text v-if="mood === 'sleeping'" class="z" x="25" y="9">z</text>
  </svg>
</template>

<style scoped>
.mascot {
  display: block;
  flex: none;
  overflow: visible;
}
.eyes {
  transition: transform 420ms var(--ease);
}
.eye {
  fill: currentColor;
  transition: y 160ms var(--ease), height 160ms var(--ease);
}
.arc {
  fill: none;
  stroke: currentColor;
  stroke-width: 2.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.blink {
  transform-box: fill-box;
  transform-origin: center;
  animation: blink 5.2s infinite;
}
.idle .eyes {
  animation: wander 9s var(--ease) infinite;
}
.music .eyes {
  animation: bob 0.6s var(--ease) infinite alternate;
}
.happy .eyes {
  animation: hop 520ms var(--ease);
}
.surprised .eye {
  animation: pop 300ms var(--ease);
  transform-box: fill-box;
  transform-origin: center;
}
.error .eyes {
  animation: shake 360ms var(--ease);
}
.dots circle {
  fill: currentColor;
  animation: fade 1.2s infinite;
}
.dots circle:nth-child(2) {
  animation-delay: 0.3s;
}
.z {
  fill: currentColor;
  font-size: 7px;
  font-weight: 700;
  animation: floatz 2.4s infinite;
}
@keyframes blink {
  0%,
  93%,
  100% {
    transform: scaleY(1);
  }
  96% {
    transform: scaleY(0.1);
  }
}
@keyframes wander {
  0%,
  30%,
  100% {
    transform: translate(0, 0);
  }
  38%,
  52% {
    transform: translate(-1.6px, 0.4px);
  }
  62%,
  80% {
    transform: translate(1.6px, -0.4px);
  }
}
@keyframes bob {
  to {
    transform: translateY(-1.5px);
  }
}
@keyframes hop {
  40% {
    transform: translateY(-3px);
  }
}
@keyframes pop {
  from {
    transform: scale(0.6);
  }
}
@keyframes shake {
  25% {
    transform: translateX(-2px);
  }
  75% {
    transform: translateX(2px);
  }
}
@keyframes fade {
  50% {
    opacity: 0.2;
  }
}
@keyframes floatz {
  from {
    opacity: 0;
    transform: translate(0, 2px);
  }
  50% {
    opacity: 1;
  }
  to {
    opacity: 0;
    transform: translate(2px, -3px);
  }
}
[data-motion='reduced'] .mascot * {
  animation: none !important;
}
</style>
