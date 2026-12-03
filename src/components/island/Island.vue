<script setup lang="ts">
// One surface that morphs between pill, activity, mini chat, player and full panel.
import { computed, ref, watch } from 'vue'
import Compact from './Compact.vue'
import Chat from '../views/Chat.vue'
import Music from '../views/Music.vue'
import Panel from '../panel/Panel.vue'
import { mode, shape, open, visible, hovering } from '../../lib/ui'
import { track, wantFast } from '../../lib/media'
import { current } from '../../lib/activity'
import { settings } from '../../lib/settings'
import { mood } from '../../lib/mascot'

const props = defineProps<{ embedded?: boolean }>()
const el = ref<HTMLElement>()
defineExpose({ el })

const scale = computed(() => (settings.size === 's' ? 0.9 : settings.size === 'l' ? 1.1 : 1))
const style = computed(() => {
  const s = shape.value
  const k = mode.value === 'compact' ? scale.value : 1
  return { width: `${Math.round(s.w * k)}px`, height: `${Math.round(s.h * k)}px`, borderRadius: `${Math.round(s.r * k)}px` }
})

// Expanded content keeps its final size while the surface grows around it, so nothing reflows mid-morph.
const stage = computed(() => ({ width: `${shape.value.w}px`, height: `${shape.value.h}px` }))

// A short squash on every state change, like the real thing.
const bump = ref(false)
watch(
  () => [mode.value, current.value?.id, current.value?.state],
  () => {
    bump.value = false
    requestAnimationFrame(() => (bump.value = true))
  },
)

function onBody() {
  if (track.available && track.title && !current.value) {
    wantFast()
    open('music')
  } else open('panel', 'home')
}
void props
</script>

<template>
  <div
    ref="el"
    class="island"
    :class="[mode, { hidden: !visible && !embedded, bump, embedded, sleeping: mood === 'sleeping' }]"
    :style="style"
    @mouseenter="hovering = true"
    @mouseleave="hovering = false"
    @contextmenu.prevent="open('panel', 'settings')"
  >
    <Transition name="content">
      <Compact v-if="mode === 'compact'" key="compact" @mascot="open('chat')" @body="onBody" />
      <div v-else-if="mode === 'chat'" key="chat" class="stage" :style="stage"><Chat compact /></div>
      <div v-else-if="mode === 'music'" key="music" class="stage" :style="stage"><Music /></div>
      <div v-else key="panel" class="stage" :style="stage"><Panel /></div>
    </Transition>
  </div>
</template>

<style scoped>
.island {
  position: relative;
  overflow: hidden;
  background: var(--island-fill);
  color: var(--ink);
  box-shadow: var(--island-shadow), inset 0 0 0 1px var(--island-edge);
  transition:
    width var(--t-morph) var(--ease),
    height var(--t-morph) var(--ease),
    border-radius var(--t-morph) var(--ease),
    transform var(--t-morph) var(--ease),
    opacity var(--t-mid) var(--ease),
    background var(--t-mid);
  will-change: width, height;
  contain: layout paint;
}
[data-material='glass'] .island {
  backdrop-filter: blur(28px) saturate(1.4);
}
.island.hidden {
  transform: translateY(calc(-100% - 24px)) scale(0.9);
  opacity: 0;
  pointer-events: none;
}
.island.bump {
  animation: bump var(--t-morph) var(--ease);
}
.stage {
  position: absolute;
  top: 0;
  left: 50%;
  transform: translateX(-50%);
}
.content-enter-active {
  transition: opacity 220ms 90ms var(--ease), transform 260ms 60ms var(--ease);
}
.content-leave-active {
  transition: opacity 100ms var(--ease);
}
.content-enter-from {
  opacity: 0;
  transform: scale(0.97);
}
.content-leave-to {
  opacity: 0;
}
@keyframes bump {
  30% {
    transform: scale(1.015, 0.985);
  }
}
[data-motion='reduced'] .island.bump {
  animation: none;
}
</style>
