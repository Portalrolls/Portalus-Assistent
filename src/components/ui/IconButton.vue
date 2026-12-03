<script setup lang="ts">
// Square icon button. The name shows on hover after a short delay, so no button is a mystery.
import { ref, type Component } from 'vue'

const props = withDefaults(defineProps<{ icon: Component; label: string; size?: number; active?: boolean; danger?: boolean; disabled?: boolean; tip?: 'top' | 'bottom' | 'right' | 'none'; filled?: boolean; weight?: 'regular' | 'fill' | 'bold' }>(), {
  size: 32,
  tip: 'bottom',
})
defineEmits<{ click: [MouseEvent] }>()
const hover = ref(false)
let timer = 0
function enter() {
  timer = window.setTimeout(() => (hover.value = true), 380)
}
function leave() {
  clearTimeout(timer)
  hover.value = false
}
</script>

<template>
  <button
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
    <span v-if="props.tip !== 'none'" class="tip" :class="[props.tip, { show: hover }]" role="tooltip">{{ props.label }}</span>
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
  position: absolute;
  left: 50%;
  z-index: 50;
  padding: 4px 8px;
  border-radius: 7px;
  background: var(--ink);
  color: var(--surface);
  font-size: 11.5px;
  font-weight: 500;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transform: translate(-50%, 2px);
  transition: opacity var(--t-fast) var(--ease), transform var(--t-fast) var(--ease);
}
[data-tone='light'] .tip {
  color: #fff;
}
.tip.bottom {
  top: calc(100% + 6px);
}
.tip.top {
  bottom: calc(100% + 6px);
}
.tip.right {
  left: calc(100% + 8px);
  top: 50%;
  transform: translate(-2px, -50%);
}
.tip.right.show {
  opacity: 1;
  transform: translate(0, -50%);
}
.tip.show:not(.right) {
  opacity: 1;
  transform: translate(-50%, 0);
}
</style>
