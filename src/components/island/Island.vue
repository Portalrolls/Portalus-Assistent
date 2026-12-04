<script setup lang="ts">
// One surface that morphs between pill, activity, mini chat, player and full panel.
// Attached to the top edge it grows out of the screen like a notch; floating it is a capsule.
import { computed, defineAsyncComponent, ref, watch, onMounted, onUnmounted } from 'vue'
import Compact from './Compact.vue'
import { mode, shape, open, visible, hovering } from '../../lib/ui'
import { track, wantFast } from '../../lib/media'
import { current } from '../../lib/activity'
import { settings } from '../../lib/settings'
import { mood, gaze } from '../../lib/mascot'
import { notch, capsule, lensMap } from '../../lib/shape'
import { frame, glassOn, setRegion, type LensShape } from '../../lib/glass'
import { inTauri, isMobile } from '../../lib/bridge'

const Chat = defineAsyncComponent(() => import('../views/Chat.vue'))
const Music = defineAsyncComponent(() => import('../views/Music.vue'))
const Panel = defineAsyncComponent(() => import('../panel/Panel.vue'))

const props = defineProps<{ embedded?: boolean; attached?: boolean }>()
const el = ref<HTMLElement>()
defineExpose({ el })

const attached = computed(() => props.attached ?? false)
const scale = computed(() => (settings.size === 's' ? 0.9 : settings.size === 'l' ? 1.1 : 1))
const box = computed(() => {
  const s = shape.value
  const compact = mode.value === 'compact'
  const k = compact ? scale.value : 1
  let w = Math.round(s.w * k * (compact ? settings.width : 1))
  let h = Math.round(s.h * k)
  // On a phone the expanded island is a sheet: it must fit the screen, desktop sizes stay untouched.
  if (!compact && isMobile()) {
    w = Math.min(w, Math.max(280, vw.value - 16))
    h = Math.min(h, Math.max(320, vh.value - 72))
  }
  const r = Math.round(s.r * k)
  const e = attached.value ? (compact && h < 50 ? 9 : 15) : 0
  return { w, h, r: attached.value ? Math.min(r, compact ? 15 : 30) : r, e, W: w + e * 2 }
})
const outline = computed(() => (attached.value ? notch(box.value.w, box.value.h, box.value.r, box.value.e) : capsule(box.value.w, box.value.h, box.value.r)))
const fillPath = computed(() => (attached.value ? outline.value + ' Z' : outline.value))
const style = computed(() => ({
  width: `${box.value.W}px`,
  height: `${box.value.h}px`,
  clipPath: `path("${fillPath.value}")`,
}))
const bodyStyle = computed(() => ({ left: `${box.value.e}px`, width: `${box.value.w}px` }))
// Expanded content keeps its final size while the surface grows around it, so nothing reflows mid-morph.
// On phones the final size is the sheet fitted to the screen.
const sheet = computed(() => {
  if (!isMobile() || mode.value === 'compact') return null
  return { w: Math.min(shape.value.w, Math.max(280, vw.value - 16)), h: Math.min(shape.value.h, Math.max(320, vh.value - 72)) }
})
const stage = computed(() => {
  const s = sheet.value ?? shape.value
  return { width: `${s.w}px`, height: `${s.h}px` }
})

// ---------- glass ----------
const M = 24
const vw = ref(window.innerWidth)
const vh = ref(window.innerHeight)
const top = computed(() => (attached.value ? 0 : 8))
const glass = computed(() => glassOn() && !props.embedded)
// Rim band: thin on the small pill so its centre stays clear, wider on big surfaces.
const band = (h: number) => Math.max(7, Math.min(30, h * 0.3))
function syncRegion() {
  vw.value = window.innerWidth
  vh.value = window.innerHeight
  if (!glass.value || !visible.value) return setRegion(null)
  const { W, h, w, r, e } = box.value
  const islandLeft = Math.max(0, vw.value / 2 - W / 2)
  const x = Math.max(0, islandLeft - M)
  const y = Math.max(0, top.value - M)
  const region = { x, y, w: W + M * 2, h: h + M + (top.value ? M : 0) + M }
  // The island body rectangle inside the region: Rust pre-bends the backdrop with this lens.
  const shape: LensShape = { ix: islandLeft - x + e, iy: top.value - y, w, h, r, band: band(h), flatTop: attached.value }
  setRegion(region, hovering.value || mode.value !== 'compact', shape)
}
watch([box, glass, visible, hovering, mode], syncRegion)
onMounted(() => {
  syncRegion()
  window.addEventListener('resize', syncRegion)
})
onUnmounted(() => {
  window.removeEventListener('resize', syncRegion)
  setRegion(null)
})

// Browser preview only: the page wallpaper stands in for the desktop, and the lens is drawn
// with SVG filters. In the app the frames arrive already bent from Rust.
const lensScale = computed(() => Math.round(band(box.value.h) * 2.4))
const lens = computed(() => {
  if (!glass.value || inTauri) return null
  const { W, h, e, w, r } = box.value
  const fw = W + M * 2
  const fh = h + M * 2
  const map = lensMap(fw, fh, { x: M + e, y: attached.value ? -40 + M : M, w, h: attached.value ? h + 40 : h, r, flatTop: attached.value }, band(h))
  return { url: '', left: -fw / 2, y: -M, fw, fh, map, demo: true }
})

// Live backdrop from Rust, painted as a plain image.
const realPane = computed(() => {
  if (!glass.value || !frame.value) return null
  const f = frame.value
  return { url: f.url, left: f.x - vw.value / 2, y: f.y - top.value, fw: f.w, fh: f.h }
})

// ---------- eyes follow the cursor ----------
function onMove(ev: MouseEvent) {
  if (!settings.eyesFollow || !el.value) return
  const rc = el.value.getBoundingClientRect()
  const x = (ev.clientX - (rc.left + 34)) / 140
  const y = (ev.clientY - (rc.top + rc.height / 2)) / 60
  gaze.value = { x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)) }
}
watch(hovering, (h) => !h && (gaze.value = { x: 0, y: 0 }))


function onBody() {
  if (track.available && track.title && !current.value) {
    wantFast()
    open('music')
  } else open('panel')
}
</script>

<template>
  <div class="island-wrap" :class="{ hidden: !visible && !embedded, attached, glass, embedded }" :style="{ top: embedded ? undefined : top + 'px' }">
    <div
      ref="el"
      class="island"
      :class="['m-' + mode, { sleeping: mood === 'sleeping' }]"
      :style="style"
      @mouseenter="hovering = true"
      @mouseleave="hovering = false"
      @mousemove="onMove"
      @contextmenu.prevent="open('panel', 'settings')"
    >
      <template v-if="lens">
        <svg class="defs" width="0" height="0" aria-hidden="true">
          <filter id="portalus-lens" x="0" y="0" :width="lens.fw" :height="lens.fh" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
            <feGaussianBlur in="SourceGraphic" stdDeviation="2.5" edgeMode="duplicate" result="soft" />
            <feImage :href="lens.map" x="0" y="0" :width="lens.fw" :height="lens.fh" preserveAspectRatio="none" result="map" />
            <feDisplacementMap in="soft" in2="map" :scale="lensScale" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </svg>
        <div
          class="pane demo"
          :style="{
            left: `calc(50% + ${lens.left}px)`,
            top: `${lens.y}px`,
            width: `${lens.fw}px`,
            height: `${lens.fh}px`,
            backgroundImage: 'var(--demo-wall)',
            backgroundSize: `${vw}px ${vh}px`,
            backgroundPosition: `${-(vw / 2 + lens.left)}px ${-(top + lens.y)}px`,
          }"
        />
      </template>
      <div
        v-else-if="realPane"
        class="pane real"
        :style="{
          left: `calc(50% + ${realPane.left}px)`,
          top: `${realPane.y}px`,
          width: `${realPane.fw}px`,
          height: `${realPane.fh}px`,
          backgroundImage: `url(${realPane.url})`,
        }"
      />
      <div class="fill" />
      <div class="body" :style="bodyStyle">
        <Transition name="content">
          <Compact v-if="mode === 'compact'" key="compact" @mascot="open('chat')" @body="onBody" />
          <div v-else-if="mode === 'chat'" key="chat" class="stage" :style="stage"><Chat compact /></div>
          <div v-else-if="mode === 'music'" key="music" class="stage" :style="stage"><Music /></div>
          <div v-else key="panel" class="stage" :style="stage"><Panel /></div>
        </Transition>
      </div>
      <svg v-if="settings.outline" class="edge" aria-hidden="true">
        <path :style="{ d: `path('${outline}')` }" />
      </svg>
    </div>
  </div>
</template>

<style scoped>
.island-wrap {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  filter: drop-shadow(0 10px 22px rgb(0 0 0 / 0.3));
  transition:
    transform var(--t-morph) var(--ease),
    opacity var(--t-mid) var(--ease);
}
.island-wrap.embedded {
  position: relative;
  left: auto;
  transform: none;
}
[data-tone='light'] .island-wrap {
  filter: drop-shadow(0 8px 18px rgb(0 0 0 / 0.14));
}
[data-material='neu'] .island-wrap {
  filter: drop-shadow(6px 8px 12px rgb(0 0 0 / 0.42)) drop-shadow(-3px -3px 8px rgb(255 255 255 / 0.04));
}
[data-material='neu'][data-tone='light'] .island-wrap {
  filter: drop-shadow(6px 8px 12px rgb(150 152 165 / 0.45)) drop-shadow(-4px -4px 10px rgb(255 255 255 / 0.9));
}
.island-wrap.hidden {
  transform: translate(-50%, calc(-100% - 24px));
  opacity: 0;
  pointer-events: none;
}
.island {
  position: relative;
  color: var(--ink);
  transition:
    width var(--t-morph) var(--ease),
    height var(--t-morph) var(--ease),
    clip-path var(--t-morph) var(--ease);
  contain: layout paint;
}
.fill {
  position: absolute;
  inset: 0;
  background: var(--island-fill);
  transition: background var(--t-mid);
}
/* Expanded solid surfaces sit a step above pure black, like a system flyout. */
.island:not(.m-compact) .fill {
  background: var(--panel-fill, var(--island-fill));
}
.glass .fill {
  background: rgb(var(--surface-rgb) / 0.26);
  box-shadow:
    inset 1px 1px 0 rgb(255 255 255 / 0.28),
    inset -1px -1px 0 rgb(255 255 255 / 0.1),
    inset 0 0 18px rgb(255 255 255 / 0.05);
}
.glass .island:not(.m-compact) .fill {
  background: rgb(var(--surface-rgb) / 0.6);
}
[data-tone='light'] .glass .fill {
  background: rgb(var(--surface-rgb) / 0.52);
}
[data-tone='light'] .glass .island:not(.m-compact) .fill {
  background: rgb(var(--surface-rgb) / 0.78);
}
.pane {
  position: absolute;
  background-size: 100% 100%;
}
/* Preview lens in the browser: SVG displacement runs only there. */
.pane.demo {
  filter: url(#portalus-lens) saturate(1.4) brightness(0.92);
}
/* Real glass: Rust delivers the frame already bent; blur and colour work stay on the GPU. */
.pane.real {
  filter: blur(2px) saturate(1.4) brightness(0.94);
}
.defs {
  position: absolute;
}
.body {
  position: absolute;
  top: 0;
  bottom: 0;
  transition:
    left var(--t-morph) var(--ease),
    width var(--t-morph) var(--ease);
}
.edge {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
}
.edge path {
  fill: none;
  stroke: var(--island-edge-strong, rgb(255 255 255 / 0.13));
  stroke-width: 2;
  transition: d var(--t-morph) var(--ease);
}
[data-tone='light'] .edge path {
  stroke: rgb(0 0 0 / 0.1);
}
.glass .edge path {
  stroke: rgb(255 255 255 / 0.34);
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
</style>
