<script setup lang="ts">
// Expanded player: cover, seek, controls, synced lyrics and today's listening stats.
import { computed, ref, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { SkipBack, SkipForward, Play, Pause, MicVocal, ChartNoAxesColumn } from '../../lib/icons'
import IconButton from '../ui/IconButton.vue'
import Equalizer from '../ui/Equalizer.vue'
import { track, accent, lyrics, plainLyrics, stats, livePosition, control, loadLyrics, wantFast } from '../../lib/media'
import { lyricsOpen } from '../../lib/ui'
import { t, formatDuration, plural } from '../../lib/i18n'

const pos = ref(0)
const showStats = ref(false)
let raf = 0
const loop = () => {
  pos.value = livePosition()
  wantFast(1500)
  raf = requestAnimationFrame(loop)
}
onMounted(() => (raf = requestAnimationFrame(loop)))
onUnmounted(() => cancelAnimationFrame(raf))

const active = computed(() => {
  const l = lyrics.value
  if (!l?.length) return -1
  let i = -1
  for (let k = 0; k < l.length; k++) if (l[k].time <= pos.value + 0.25) i = k
  return i
})
const box = ref<HTMLElement>()
watch(active, (i) => {
  nextTick(() => {
    const el = box.value?.querySelector(`[data-i="${i}"]`) as HTMLElement | null
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  })
})

function toggleLyrics() {
  lyricsOpen.value = !lyricsOpen.value
  showStats.value = false
  if (lyricsOpen.value) loadLyrics()
}
function seek(e: Event) {
  control('seek', Number((e.target as HTMLInputElement).value))
}
const minutes = computed(() => Math.round(stats.seconds / 60))
</script>

<template>
  <div class="music">
    <div class="top">
      <img v-if="track.art" :src="track.art" class="cover" alt="" />
      <div v-else class="cover empty"><Equalizer :playing="track.playing" :height="22" /></div>
      <div class="grow meta">
        <div class="title ellipsis">{{ track.title || t('nothingPlaying') }}</div>
        <div class="artist ellipsis">{{ track.artist }}<span v-if="track.app" class="muted"> · {{ track.app }}</span></div>
      </div>
      <Equalizer :playing="track.playing" :color="accent || undefined" :height="18" />
    </div>
    <div class="seek">
      <span class="tabular">{{ formatDuration(pos) }}</span>
      <input type="range" min="0" :max="Math.max(1, track.duration)" step="0.5" :value="pos" :disabled="!track.duration" :aria-label="t('seek')" :style="{ '--p': (pos / Math.max(1, track.duration)) * 100 + '%' }" @change="seek" />
      <span class="tabular">{{ formatDuration(track.duration) }}</span>
    </div>
    <div class="controls">
      <IconButton :icon="ChartNoAxesColumn" :label="t('stats')" :size="34" :active="showStats" tip="top" @click="showStats = !showStats; lyricsOpen = showStats" />
      <div class="main">
        <IconButton :icon="SkipBack" :label="t('previous')" :size="40" tip="top" @click="control('previous')" />
        <IconButton :icon="track.playing ? Pause : Play" :label="track.playing ? t('pause') : t('play')" :size="46" filled tip="top" @click="control('toggle')" />
        <IconButton :icon="SkipForward" :label="t('next')" :size="40" tip="top" @click="control('next')" />
      </div>
      <IconButton :icon="MicVocal" :label="t('lyrics')" :size="34" :active="lyricsOpen && !showStats" tip="top" @click="toggleLyrics" />
    </div>
    <div v-if="lyricsOpen" ref="box" class="lyrics">
      <template v-if="showStats">
        <div class="stat"><span class="big tabular">{{ minutes }}</span> {{ plural(minutes, [t('minute1'), t('minute2'), t('minute5')]) }} {{ t('listenedToday') }}</div>
        <div class="stat"><span class="big tabular">{{ stats.tracks.length }}</span> {{ plural(stats.tracks.length, [t('track1'), t('track2'), t('track5')]) }}</div>
        <div class="recent">
          <span v-for="name in stats.tracks.slice(-8).reverse()" :key="name" class="ellipsis">{{ name }}</span>
        </div>
      </template>
      <template v-else-if="lyrics === null">
        <p class="muted">{{ t('loadingLyrics') }}</p>
      </template>
      <template v-else-if="lyrics.length">
        <p v-for="(l, i) in lyrics" :key="i" :data-i="i" :class="{ on: i === active, past: i < active }" @click="control('seek', l.time)">{{ l.text || '·' }}</p>
      </template>
      <p v-else-if="plainLyrics" class="plain">{{ plainLyrics }}</p>
      <p v-else class="muted">{{ t('noLyrics') }}</p>
    </div>
  </div>
</template>

<style scoped>
.music {
  position: absolute;
  inset: 0;
  padding: 16px 18px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.top {
  display: flex;
  align-items: center;
  gap: 12px;
}
.cover {
  width: 52px;
  height: 52px;
  border-radius: 12px;
  object-fit: cover;
  flex: none;
}
.cover.empty {
  display: grid;
  place-items: center;
  background: var(--raised-2);
}
.meta {
  min-width: 0;
}
.title {
  font-weight: 600;
  font-size: 15px;
}
.artist {
  color: var(--muted);
}
.seek {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 11.5px;
  color: var(--muted);
}
.seek input {
  flex: 1;
  appearance: none;
  height: 4px;
  border-radius: 2px;
  background: linear-gradient(to right, var(--ink) var(--p), var(--raised-2) var(--p));
  outline: none;
}
.seek input::-webkit-slider-thumb {
  appearance: none;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--ink);
  opacity: 0;
  transition: opacity var(--t-fast);
}
.seek:hover input::-webkit-slider-thumb {
  opacity: 1;
}
.controls {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.main {
  display: flex;
  align-items: center;
  gap: 10px;
}
.main :deep(.ib.filled) {
  border-radius: 50%;
}
.lyrics {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  margin: 2px -6px 0;
  padding: 0 6px;
  animation: in var(--t-mid) var(--ease);
}
.lyrics p {
  margin: 0;
  padding: 5px 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--faint);
  cursor: pointer;
  transition: color var(--t-mid), transform var(--t-mid) var(--ease);
  transform-origin: left center;
}
.lyrics p.past {
  color: var(--muted);
}
.lyrics p.on {
  color: var(--ink);
  transform: scale(1.03);
}
.lyrics p.plain {
  white-space: pre-wrap;
  font-size: 13px;
  font-weight: 400;
  color: var(--ink);
  cursor: auto;
}
.lyrics p.muted {
  cursor: auto;
  font-weight: 400;
  font-size: 13px;
}
.stat {
  padding: 6px 0;
  color: var(--muted);
}
.big {
  font-size: 22px;
  font-weight: 600;
  color: var(--ink);
  margin-right: 4px;
}
.recent {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 6px;
  font-size: 12.5px;
}
@keyframes in {
  from {
    opacity: 0;
  }
}
</style>
