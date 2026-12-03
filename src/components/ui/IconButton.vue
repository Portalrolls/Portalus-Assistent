<script setup lang="ts">
// Square icon button. The name shows on hover after a short delay, so no button is a mystery.
import { ref, nextTick, type Component } from 'vue'

const props = withDefaults(defineProps<{ icon: Component; label: string; size?: number; active?: boolean; danger?: boolean; disabled?: boolean; tip?: 'top' | 'bottom' | 'right' | 'none'; filled?: boolean; weight?: 'regular' | 'fill' | 'bold' }>(), {
  size: 32,
  tip: 'bottom',
})
defineEmits<{ click: [MouseEvent] }>()
const hover = ref(false)
const btn = ref<HTMLButtonElement>()
const tipEl = ref<HTMLElement>()
const pos = ref({ x: 0, y: 0 })
let timer = 0
// The tooltip lives in <body> so the island's clip and stacking never hide it.
async function place() {
  const b = btn.value?.getBoundingClientRect()
  if (!b) return
  hover.value = true
  await nextTick()
  const t = tipEl.value?.getBoundingClientRect()
  const w = t?.width || 0
  const h = t?.height || 0
  const vw = window.innerWidth
  const vh = window.innerHeight
  let x: number
  let y: number
  if (props.tip === 'right') {
    x = b.right + 8
    y = b.top + b.height / 2 - h / 2
    if (x + w > vw - 4) x = b.left - 8 - w
  } else {
    x = b.left + b.width / 2 - w / 2
    y = props.tip === 'top' ? b.top - 6 - h : b.bottom + 6
    if (y + h > vh - 4) y = b.top - 6 - h
    if (y < 4) y = b.bottom + 6
  }
  pos.value = { x: Math.max(4, Math.min(x, vw - w - 4)), y: Math.max(4, Math.min(y, vh - h - 4)) }
}
function enter() {
  timer = window.setTimeout(place, 380)
}
function leave() {
  clearTimeout(timer)
  hover.value = false
}
</script>

<template>
  <button
    ref="btn"
    class="ib"
    :class="{ active: props.active, danger: props.danger, filled: props.filled }"
    :style="{ width: props.size + 'px', height: props.size + 'px' }"
    :aria-label="props.label"
    :disabled="props.disabled"
    @mouseenter="enter"
    @mouseleave="leave"
    @click="(e) => { leave(); $emit('click', e) }"
  >
    <component :is="props.icon" :size="Math.round(props.size * 0.54)" :weight="props.weight || (props.active || props.filled ? 'fill' : 'regular')" />
    <Teleport v-if="props.tip !== 'none' && hover" to="body">
      <span ref="tipEl" class="tip" role="tooltip" :style="{ left: pos.x + 'px', top: pos.y + 'px' }">{{ props.label }}</span>
    </Teleport>
  </button>
</template>

<style scoped>
.ib {
  position: relative;
  display: inline-grid;
  place-items: center;
  flex: none;
  border-radius: 10px;
  color: var(--ink);
  transition: background var(--t-fast) var(--ease), transform var(--t-fast) var(--ease), color var(--t-fast);
}
.ib:hover:not(:disabled) {
  background: var(--raised-2);
}
.ib:active:not(:disabled) {
  transform: scale(0.92);
}
.ib.active {
  background: var(--raised-2);
  box-shadow: var(--control-inset);
}
.ib.filled {
  background: var(--accent);
  color: var(--on-accent);
}
.ib.filled:hover:not(:disabled) {
  background: color-mix(in srgb, var(--accent) 86%, var(--ink));
}
.ib.danger {
  color: var(--bad);
}
.tip {
  position: fixed;
  z-index: 2147483000;
  padding: 4px 8px;
  border-radius: 7px;
  background: var(--ink);
  color: var(--surface);
  font: 500 11.5px/1.3 var(--font);
  white-space: nowrap;
  pointer-events: none;
  animation: tip-in var(--t-fast) var(--ease) both;
  box-shadow: 0 4px 14px rgb(0 0 0 / 0.25);
}
[data-tone='light'] .tip {
  color: #fff;
}
@keyframes tip-in {
  from {
    opacity: 0;
  }
}
</style>
