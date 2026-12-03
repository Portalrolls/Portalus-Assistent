<script setup lang="ts">
// Generated images. While loading, a field of dots ripples; when ready the picture resolves in.
import { computed, ref } from 'vue'
import { Wallpaper, Download, Maximize2, RotateCw } from '../../lib/icons'
import IconButton from '../ui/IconButton.vue'
import type { ImageSet } from '../../lib/ai/images'
import { picker, render } from '../../lib/ai/images'
import { call, isWindows } from '../../lib/bridge'
import { pushActivity } from '../../lib/activity'
import { t } from '../../lib/i18n'

const props = defineProps<{ set: ImageSet; large?: boolean }>()
const cols = computed(() => (props.set.images.length === 1 ? 1 : 2))
const ratio = computed(() => `${props.set.width} / ${props.set.height}`)
const busy = ref<number | null>(null)

async function wallpaper(i: number) {
  const img = props.set.images[i]
  if (!img.url) return
  busy.value = i
  props.set.chosen = i
  try {
    await call('set_wallpaper', { base64Data: img.url, ext: img.url.includes('image/png') ? 'png' : 'jpg' })
    pushActivity({ kind: 'info', state: 'done', title: t('wallpaperSet') })
  } catch (e) {
    pushActivity({ kind: 'info', state: 'fail', title: t('wallpaperFailed'), detail: String(e) })
  } finally {
    busy.value = null
  }
}

async function save(i: number) {
  const img = props.set.images[i]
  if (!img.url) return
  if (isWindows()) {
    try {
      const path = await call<string>('save_image', { base64Data: img.url, ext: img.url.includes('image/png') ? 'png' : 'jpg' })
      pushActivity({ kind: 'file', state: 'done', title: t('imageSaved'), detail: path.split(/[\\/]/).pop(), data: { path } })
    } catch (e) {
      pushActivity({ kind: 'file', state: 'fail', title: t('imageFailed'), detail: String(e) })
    }
  } else {
    const a = document.createElement('a')
    a.href = img.url
    a.download = `portalus-${img.seed}.jpg`
    a.click()
  }
}

function retry(i: number) {
  const img = props.set.images[i]
  img.state = 'loading'
  img.seed += 1
  render({ ...props.set, images: [img] })
}
</script>

<template>
  <div class="grid" :class="{ large }" :style="{ gridTemplateColumns: `repeat(${cols}, 1fr)` }">
    <div v-for="(img, i) in set.images" :key="img.seed" class="cell" :class="{ chosen: set.chosen === i }" :style="{ aspectRatio: ratio }">
      <div v-if="img.state === 'loading'" class="dots" aria-label="…">
        <i v-for="n in 64" :key="n" :style="{ animationDelay: `${((n - 1) % 8) * 70 + Math.floor((n - 1) / 8) * 70}ms` }" />
      </div>
      <button v-else-if="img.state === 'fail'" class="failed" @click="retry(i)"><RotateCw :size="16" />{{ t('retry') }}</button>
      <template v-else>
        <img :src="img.url" alt="" class="pic" />
        <div class="actions">
          <IconButton v-if="isWindows()" :icon="Wallpaper" :label="t('setWallpaper')" :size="30" tip="top" :disabled="busy === i" @click="wallpaper(i)" />
          <IconButton :icon="Download" :label="t('save')" :size="30" tip="top" @click="save(i)" />
          <IconButton v-if="!large && isWindows()" :icon="Maximize2" :label="t('showLarge')" :size="30" tip="top" @click="picker.set = set" />
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.grid {
  display: grid;
  gap: 6px;
  margin-top: 6px;
  max-width: 340px;
}
.grid.large {
  max-width: none;
  gap: 10px;
}
.cell {
  position: relative;
  border-radius: 12px;
  overflow: hidden;
  background: var(--raised);
}
.cell.chosen {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.dots {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template-columns: repeat(8, 1fr);
  place-items: center;
  padding: 10%;
}
.dots i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--ink);
  opacity: 0.12;
  animation: ripple 1.6s var(--ease) infinite;
}
.pic {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  animation: resolve 700ms var(--ease) both;
}
.failed {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: var(--muted);
  font-size: 12px;
}
.actions {
  position: absolute;
  right: 6px;
  bottom: 6px;
  display: flex;
  gap: 4px;
  padding: 3px;
  border-radius: 12px;
  background: rgb(var(--surface-rgb) / 0.82);
  opacity: 0;
  transform: translateY(4px);
  transition: opacity var(--t-fast) var(--ease), transform var(--t-fast) var(--ease);
}
.cell:hover .actions,
.cell:focus-within .actions {
  opacity: 1;
  transform: none;
}
@keyframes ripple {
  0%,
  100% {
    opacity: 0.12;
    transform: scale(1);
  }
  30% {
    opacity: 0.7;
    transform: scale(1.5);
  }
}
@keyframes resolve {
  from {
    opacity: 0;
    filter: blur(14px);
    transform: scale(1.04);
  }
}
</style>
