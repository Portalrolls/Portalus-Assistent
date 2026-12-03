<script setup lang="ts">
// Windows: a transparent always-on-top layer. Only the island (and the image picker) take the mouse.
import { ref, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { X } from '@lucide/vue'
import Island from './island/Island.vue'
import ImageGrid from './views/ImageGrid.vue'
import IconButton from './ui/IconButton.vue'
import { mode, visible, hovering, collapse, open, typing, setAutoCollapse, type Tab } from '../lib/ui'
import { picker } from '../lib/ai/images'
import { settings } from '../lib/settings'
import { on, tryCall } from '../lib/bridge'
import { pushActivity } from '../lib/activity'
import { t } from '../lib/i18n'
import { startGlass } from '../lib/glass'
import { fullscreenNow } from '../lib/fx'

const island = ref<InstanceType<typeof Island>>()
const pickerEl = ref<HTMLElement>()
const fullscreen = ref(false)
setAutoCollapse(() => settings.autoCollapse)

// Report clickable rectangles to Rust. During morphs we follow every frame, otherwise only on change.
let last = ''
let raf = 0
let until = 0
function report() {
  const rects: { x: number; y: number; w: number; h: number }[] = []
  for (const el of [island.value?.el, pickerEl.value]) {
    if (!el) continue
    const r = el.getBoundingClientRect()
    if (r.width > 1 && r.height > 1) rects.push({ x: r.left, y: r.top, w: r.width, h: r.height })
  }
  const key = JSON.stringify(rects.map((r) => [r.x, r.y, r.w, r.h].map(Math.round)))
  if (key !== last) {
    last = key
    tryCall('set_hit_regions', { rects: visible.value ? rects : [] })
  }
}
function follow(ms = 700) {
  until = Math.max(until, performance.now() + ms)
  if (raf) return
  const step = () => {
    report()
    raf = performance.now() < until ? requestAnimationFrame(step) : 0
  }
  raf = requestAnimationFrame(step)
}

let ro: ResizeObserver | null = null
const unlisten: (() => void)[] = []
onMounted(async () => {
  startGlass()
  await nextTick()
  ro = new ResizeObserver(() => follow(200))
  if (island.value?.el) ro.observe(island.value.el)
  follow(1000)
  unlisten.push(
    await on<boolean>('island-hover', (inside) => {
      hovering.value = inside
    }),
    await on<string>('island-toggle', (kind) => {
      if (kind === 'show') visible.value = true
      else if (visible.value && mode.value !== 'compact') collapse()
      else visible.value = !visible.value
    }),
    await on<Tab>('island-open', (tab) => open('panel', tab)),
    await on<boolean>('fullscreen', (full) => (fullscreen.value = fullscreenNow.value = full)),
    await on<{ state: string; name: string; path?: string }>('download', (d) => {
      pushActivity({
        id: 'dl-' + d.name,
        kind: 'download',
        state: d.state === 'start' ? 'progress' : d.state === 'done' ? 'done' : 'fail',
        title: d.state === 'start' ? t('downloading') : d.state === 'done' ? t('downloaded') : t('downloadFailed'),
        detail: d.name,
        data: { path: d.path },
        ttl: d.state === 'start' ? 0 : 5000,
      })
    }),
  )
})
onUnmounted(() => {
  ro?.disconnect()
  unlisten.forEach((u) => u())
})

watch([mode, visible, () => picker.set], () => nextTick(() => follow(800)))
watch(
  () => picker.set,
  async (s) => {
    await nextTick()
    if (pickerEl.value) ro?.observe(pickerEl.value)
    if (s) {
      visible.value = true
      if (mode.value !== 'compact') collapse()
    }
  },
)

// Inputs need real keyboard focus; the window is otherwise non-activating.
watch(typing, (v) => tryCall(v ? 'focus_island' : 'blur_island'))
watch(mode, (m) => {
  if (m === 'chat' || m === 'panel') tryCall('focus_island')
  else if (!typing.value) tryCall('blur_island')
})

watch([fullscreen, () => settings.hideFullscreen], ([full, hide]) => {
  if (hide && full && mode.value === 'compact') visible.value = false
  else if (!full) visible.value = true
})

// When the island sits idle, ask WebView2 to drop caches and lower its priority; restore on use.
let lowTimer = 0
let low = false
watch(
  [mode, hovering, visible],
  ([m, h]) => {
    clearTimeout(lowTimer)
    if (m === 'compact' && !h) {
      lowTimer = window.setTimeout(() => {
        low = true
        tryCall('webview_memory', { low: true })
      }, 60_000)
    } else if (low) {
      low = false
      tryCall('webview_memory', { low: false })
    }
  },
  { immediate: true },
)

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && !typing.value) {
    if (picker.set) picker.set = null
    else collapse()
  }
}
onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="desktop">
    <Island ref="island" :attached="settings.attach" />
    <Transition name="picker">
      <div v-if="picker.set" ref="pickerEl" class="picker" @mouseenter="hovering = true">
        <div class="p-head">
          <div class="grow">
            <div class="strong">{{ t('pickImage') }}</div>
            <div class="muted small ellipsis">{{ picker.set.prompt }}</div>
          </div>
          <IconButton :icon="X" :label="t('close')" :size="32" @click="picker.set = null" />
        </div>
        <ImageGrid :set="picker.set" large />
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.desktop {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-top: 60px;
  pointer-events: none;
}
.desktop > * {
  pointer-events: auto;
}
.picker {
  width: 720px;
  max-height: calc(100vh - 80px);
  overflow-y: auto;
  padding: 14px;
  border-radius: 26px;
  background: var(--island-fill);
  box-shadow: var(--island-shadow), inset 0 0 0 1px var(--island-edge);
}
.p-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 4px;
}
.strong {
  font-weight: 600;
}
.small {
  font-size: 12px;
}
.picker-enter-active,
.picker-leave-active {
  transition: opacity var(--t-mid) var(--ease), transform var(--t-morph) var(--ease);
}
.picker-enter-from,
.picker-leave-to {
  opacity: 0;
  transform: translateY(-16px) scale(0.96);
}
</style>
