<script setup lang="ts">
// Portalus himself: two eyes. Every expression is the same six-point shape moved around,
// so the face morphs between moods instead of swapping pictures.
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { mood, gaze, level, type Mood } from '../../lib/mascot'

const props = defineProps<{ size?: number; color?: string }>()
const s = computed(() => props.size || 26)

type P = [number, number]
type Eye = [P, P, P, P, P, P] // top-left, top-mid, top-right, bottom-right, bottom-mid, bottom-left
const open = (h = 9.6, w = 7): Eye => {
  const t = 16 - h / 2
  const b = 16 + h / 2
  const x = (5 - w) / 2
  return [[x, t], [2.5, t - 1.2], [x + w, t], [x + w, b], [2.5, b + 1.2], [x, b]]
}
const closed: Eye = [[0, 16], [2.5, 16.6], [5, 16], [5, 17.2], [2.5, 17.8], [0, 17.2]]
const smile: Eye = [[-0.4, 17.6], [2.5, 13], [5.4, 17.6], [5.4, 18.4], [2.5, 15.4], [-0.4, 18.4]]
const mirror = (e: Eye): Eye => [2, 1, 0, 5, 4, 3].map((i) => [5 - e[i][0], e[i][1]]) as Eye

// left eye shapes; the right eye is mirrored unless a mood says otherwise
const shapes: Record<Mood, { l: Eye; r?: Eye; dx?: number; dy?: number }> = {
  idle: { l: open() },
  working: { l: open(6) },
  listening: { l: open(11) },
  speaking: { l: open(9) },
  thinking: { l: [[0, 13.4], [2.5, 13.2], [5, 12.6], [5, 19], [2.5, 19.4], [0, 19]], dx: 2.2, dy: -2.2 },
  happy: { l: smile },
  music: { l: smile },
  excited: { l: open(12.5, 6) },
  love: { l: smile },
  surprised: { l: open(12, 6.2) },
  sleeping: { l: closed },
  sleepy: { l: [[0, 15.2], [2.5, 15.2], [5, 15.2], [5, 20], [2.5, 20.4], [0, 20]], dy: 1 },
  angry: { l: [[0, 11.6], [2.5, 13.4], [5, 15.2], [5, 20.6], [2.5, 21], [0, 20.6]], dy: 0.6 },
  sad: { l: [[0, 15.2], [2.5, 13.4], [5, 11.8], [5, 20.6], [2.5, 21], [0, 20.6]], dy: 1.2 },
  wink: { l: open(), r: smile },
  confused: { l: open(10.5), r: [[0, 14.6], [2.5, 14.4], [5, 14.8], [5, 19], [2.5, 19.3], [0, 19]] },
  error: { l: [[0, 11.5], [5, 16], [5, 16], [0, 20.5], [2.4, 16], [0, 11.5]] },
}

const blinking = ref(false)
const wander = ref({ x: 0, y: 0 })
let blinkT = 0
let wanderT = 0
function scheduleBlink() {
  blinkT = window.setTimeout(() => {
    blinking.value = true
    setTimeout(() => (blinking.value = false), 130)
    // sometimes a double blink, like people do
    if (Math.random() < 0.18) setTimeout(() => ((blinking.value = true), setTimeout(() => (blinking.value = false), 110)), 280)
    scheduleBlink()
  }, 2200 + Math.random() * 4200)
}
function scheduleWander() {
  wanderT = window.setTimeout(() => {
    wander.value = Math.random() < 0.45 ? { x: 0, y: 0 } : { x: (Math.random() - 0.5) * 3.2, y: (Math.random() - 0.5) * 1.2 }
    scheduleWander()
  }, 1800 + Math.random() * 3500)
}
onMounted(() => {
  scheduleBlink()
  scheduleWander()
})
onUnmounted(() => {
  clearTimeout(blinkT)
  clearTimeout(wanderT)
})

// Smooth closed curve: the six points are control points, the midpoints between them are anchors.
function d(e: Eye, x0: number) {
  const p = e.map(([x, y]) => [x + x0, y])
  const mid = (a: number[], b: number[]) => `${((a[0] + b[0]) / 2).toFixed(2)} ${((a[1] + b[1]) / 2).toFixed(2)}`
  const pt = (a: number[]) => `${a[0].toFixed(2)} ${a[1].toFixed(2)}`
  let out = `M${mid(p[5], p[0])}`
  for (let i = 0; i < 6; i++) out += ` Q${pt(p[i])} ${mid(p[i], p[(i + 1) % 6])}`
  return `path("${out} Z")`
}

const face = computed(() => {
  const m = mood.value
  const sh = shapes[m] || shapes.idle
  let l = sh.l
  let r = sh.r || mirror(sh.l)
  if (m === 'listening' || m === 'speaking') {
    const h = 7 + level.value * 6
    l = open(h)
    r = open(h)
  }
  const canBlink = !['happy', 'music', 'love', 'sleeping', 'error', 'wink'].includes(m)
  if (blinking.value && canBlink) {
    l = closed
    r = closed
  }
  const followed = m === 'working' || m === 'idle' || m === 'listening'
  const gx = followed ? gaze.value.x * 3.2 : 0
  const gy = followed ? gaze.value.y * 2 : 0
  const still = gaze.value.x !== 0 || gaze.value.y !== 0
  return {
    l: d(l, 7.5),
    r: d(r, 19.5),
    x: (sh.dx || 0) + gx + (m === 'idle' && !still ? wander.value.x : 0),
    y: (sh.dy || 0) + gy + (m === 'idle' && !still ? wander.value.y : 0),
  }
})
</script>

<template>
  <svg class="mascot" :class="mood" :width="s" :height="s" viewBox="0 0 32 32" :style="{ color: color || 'var(--accent)' }" aria-hidden="true">
    <g class="eyes" :style="{ transform: `translate(${face.x}px, ${face.y}px)` }">
      <path class="eye" :style="{ d: face.l }" />
      <path class="eye" :style="{ d: face.r }" />
    </g>
    <g v-if="mood === 'love'" class="cheeks">
      <circle cx="6.6" cy="22" r="1.6" />
      <circle cx="25.4" cy="22" r="1.6" />
    </g>
    <g v-if="mood === 'thinking'" class="dots">
      <circle cx="27" cy="8" r="1.3" />
      <circle cx="30" cy="4.6" r="0.9" />
    </g>
    <path v-if="mood === 'angry'" class="vein" d="M25.5 5.5l2 2m0-2l-2 2" />
    <text v-if="mood === 'sleeping' || mood === 'sleepy'" class="z" x="25" y="9">z</text>
  </svg>
</template>

<style scoped>
.mascot {
  display: block;
  flex: none;
  overflow: visible;
}
.eyes {
  transition: transform calc(380ms * var(--speed, 1)) var(--ease);
}
.eye {
  fill: currentColor;
  stroke: currentColor;
  stroke-width: 1.2;
  stroke-linejoin: round;
  transition: d calc(200ms * var(--speed, 1)) var(--ease);
}
.music .eyes {
  animation: bob 0.6s var(--ease) infinite alternate;
}
.happy .eyes,
.love .eyes,
.excited .eyes {
  animation: hop 520ms var(--ease);
}
.excited .eyes {
  animation: hop 420ms var(--ease) 3;
}
.error .eyes,
.angry .eyes {
  animation: shake 360ms var(--ease);
}
.angry {
  color: var(--bad) !important;
}
.vein {
  fill: none;
  stroke: var(--bad);
  stroke-width: 1.6;
  stroke-linecap: round;
  animation: fade 900ms infinite;
}
.cheeks circle {
  fill: var(--bad);
  opacity: 0.55;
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
  transition: none !important;
}
</style>
