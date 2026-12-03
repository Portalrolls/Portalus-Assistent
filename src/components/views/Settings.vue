<script setup lang="ts">
// Everything configurable, grouped. Changes apply instantly and persist locally.
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { Keyboard, Code, Power, X, Play, Plus } from '@lucide/vue'
import Toggle from '../ui/Toggle.vue'
import Segmented from '../ui/Segmented.vue'
import IconButton from '../ui/IconButton.vue'
import { settings, PROVIDERS } from '../../lib/settings'
import { t } from '../../lib/i18n'
import { isWindows, isMobile, platform, openUrl, tryCall, native } from '../../lib/bridge'
import { keyName, applyShortcut } from '../../lib/shortcut'
import { memory, forget } from '../../lib/ai/memory'
import { clearConversation } from '../../lib/ai/agent'
import { systemVoices, speak } from '../../lib/voice'
import { typing } from '../../lib/ui'

const SURFACES = ['#1c2a44', '#2b4c7e', '#1f4d3a', '#4a2c5e', '#5e2a2a', '#5a4632', '#2f3a3f', '#e8e2d4']
const ACCENTS = ['#f2f2f2', '#ffd60a', '#30d158', '#64d2ff', '#0a84ff', '#bf5af2', '#ff375f', '#ff9f0a']

const recordingKeys = ref(false)
const held = ref<string[]>([])
function onKeyDown(e: KeyboardEvent) {
  if (!recordingKeys.value) return
  e.preventDefault()
  e.stopPropagation()
  if (e.key === 'Escape' && !held.value.length) {
    recordingKeys.value = false
    return
  }
  const n = keyName(e)
  if (n && !held.value.includes(n) && held.value.length < 3) held.value.push(n)
}
function onKeyUp(e: KeyboardEvent) {
  if (!recordingKeys.value || !held.value.length) return
  e.preventDefault()
  settings.shortcut = [...held.value]
  held.value = []
  recordingKeys.value = false
  typing.value = false
  applyShortcut()
}
function recordShortcut() {
  recordingKeys.value = true
  held.value = []
  typing.value = true
  tryCall('focus_island')
}
onMounted(() => {
  window.addEventListener('keydown', onKeyDown, true)
  window.addEventListener('keyup', onKeyUp, true)
})
onUnmounted(() => {
  window.removeEventListener('keydown', onKeyDown, true)
  window.removeEventListener('keyup', onKeyUp, true)
})

const voices = ref<SpeechSynthesisVoice[]>(systemVoices())
onMounted(() => {
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.onvoiceschanged = () => (voices.value = systemVoices())
})
const voiceList = computed(() => (settings.voice === 'neural' ? ['nova', 'alloy', 'echo', 'fable', 'onyx', 'shimmer'] : voices.value.filter((v) => /^(ru|en)/i.test(v.lang)).map((v) => v.name)))

const sttOptions = computed(() => [{ id: 'auto', name: t('auto') }, ...PROVIDERS.filter((p) => p.sttModel)])
const version = __APP_VERSION__

// Android mirrors appearance into the native overlay.
watch(
  () => [settings.theme, settings.surface, settings.accent, settings.material],
  () => {
    if (platform() === 'android')
      native('setAppearance', { theme: settings.theme === 'white' ? 'light' : settings.theme === 'color' ? 'color' : 'dark', color: settings.theme === 'color' ? settings.surface : settings.accent, style: settings.material === 'neu' ? 'soft' : settings.material }).catch(() => {})
  },
)
</script>

<template>
  <div class="settings">
    <section class="tile group">
      <h3 class="section-title">{{ t('general') }}</h3>
      <div class="row line">
        <span class="grow">{{ t('language') }}</span>
        <Segmented v-model="settings.lang" :options="[{ value: 'ru', label: 'Русский' }, { value: 'en', label: 'English' }]" />
      </div>
      <Toggle v-model="settings.autostart" :label="t('autostart')" :hint="t('autostartHint')" />
      <Toggle v-model="settings.background" :label="t('background')" :hint="t('backgroundHint')" />
      <Toggle v-model="settings.greeting" :label="t('greeting')" :hint="t('greetingHint')" />
      <template v-if="isWindows()">
        <Toggle v-model="settings.hideFullscreen" :label="t('hideFullscreen')" :hint="t('hideFullscreenHint')" />
        <Toggle v-model="settings.autoCollapse" :label="t('autoCollapse')" />
        <div class="row line">
          <span class="grow">{{ t('shortcut') }}<span class="hint">{{ t('shortcutHint') }}</span></span>
          <button class="btn keys" :class="{ rec: recordingKeys }" @click="recordShortcut">
            <Keyboard :size="14" />
            <span v-if="recordingKeys">{{ held.length ? held.join(' + ') : t('pressKeys') }}</span>
            <span v-else>{{ settings.shortcut.join(' + ') }}</span>
          </button>
        </div>
      </template>
      <p v-if="platform() === 'android'" class="muted small">{{ t('androidShortcut') }}</p>
      <p v-if="platform() === 'ios'" class="muted small">{{ t('iosLimits') }}</p>
      <label class="lbl">
        <span>{{ t('yourName') }}</span>
        <input v-model.trim="settings.userName" class="field" :placeholder="t('yourNamePlaceholder')" @focus="typing = true" @blur="typing = false" />
      </label>
      <label class="lbl">
        <span>{{ t('city') }}</span>
        <input v-model.trim="settings.city" class="field" :placeholder="t('cityPlaceholder')" @focus="typing = true" @blur="typing = false" />
      </label>
    </section>

    <section class="tile group">
      <h3 class="section-title">{{ t('appearance') }}</h3>
      <div class="row line">
        <span class="grow">{{ t('theme') }}</span>
        <Segmented v-model="settings.theme" :options="[{ value: 'black', label: t('black') }, { value: 'white', label: t('white') }, { value: 'color', label: t('colored') }]" />
      </div>
      <div v-if="settings.theme === 'color'" class="row line">
        <span class="grow">{{ t('islandColor') }}</span>
        <div class="swatches">
          <button v-for="c in SURFACES" :key="c" class="sw" :class="{ on: settings.surface === c }" :style="{ background: c }" :aria-label="c" @click="settings.surface = c" />
          <label class="sw pick" :title="t('anyColor')"><Plus :size="12" /><input v-model="settings.surface" type="color" /></label>
        </div>
      </div>
      <div class="row line">
        <span class="grow">{{ t('accent') }}</span>
        <div class="swatches">
          <button v-for="c in ACCENTS" :key="c" class="sw" :class="{ on: settings.accent === c }" :style="{ background: c }" :aria-label="c" @click="settings.accent = c" />
          <label class="sw pick" :title="t('anyColor')"><Plus :size="12" /><input v-model="settings.accent" type="color" /></label>
        </div>
      </div>
      <div class="row line">
        <span class="grow">{{ t('material') }}</span>
        <Segmented v-model="settings.material" :options="[{ value: 'matte', label: t('matte') }, { value: 'glass', label: t('glass') }, { value: 'neu', label: t('neu') }]" />
      </div>
      <div class="row line">
        <span class="grow">{{ t('size') }}</span>
        <Segmented v-model="settings.size" :options="[{ value: 's', label: 'S' }, { value: 'm', label: 'M' }, { value: 'l', label: 'L' }]" />
      </div>
      <div class="row line">
        <span class="grow">{{ t('motion') }}</span>
        <Segmented v-model="settings.motion" :options="[{ value: 'full', label: t('motionFull') }, { value: 'reduced', label: t('motionReduced') }]" />
      </div>
      <Toggle v-model="settings.mascot" :label="t('showMascot')" />
      <Toggle v-if="isWindows()" v-model="settings.showLoad" :label="t('showLoad')" :hint="t('showLoadHint')" />
    </section>

    <section class="tile group">
      <h3 class="section-title">{{ t('voice') }}</h3>
      <div class="row line">
        <span class="grow">{{ t('voiceEngine') }}</span>
        <Segmented v-model="settings.voice" :options="[{ value: 'system', label: t('systemVoice') }, { value: 'neural', label: t('neuralVoice') }]" @update:model-value="settings.voiceName = ''" />
      </div>
      <div class="row line">
        <span class="grow">{{ t('voiceName') }}</span>
        <select v-model="settings.voiceName" class="field sel">
          <option value="">{{ t('auto') }}</option>
          <option v-for="v in voiceList" :key="v" :value="v">{{ v }}</option>
        </select>
        <IconButton :icon="Play" :label="t('testVoice')" :size="32" @click="speak(t('voiceSample'))" />
      </div>
      <div class="row line">
        <span class="grow">{{ t('voiceRate') }}</span>
        <input v-model.number="settings.voiceRate" type="range" min="0.7" max="1.5" step="0.05" class="range" :aria-label="t('voiceRate')" />
        <span class="tabular small rate">{{ settings.voiceRate.toFixed(2) }}×</span>
      </div>
      <div class="row line">
        <span class="grow">{{ t('recognition') }}</span>
        <select v-model="settings.sttProvider" class="field sel">
          <option v-for="o in sttOptions" :key="o.id" :value="o.id">{{ o.name }}</option>
        </select>
      </div>
      <Toggle v-model="settings.speakReplies" :label="t('speakReplies')" :hint="t('speakRepliesHint')" />
      <Toggle v-if="isWindows()" v-model="settings.wakeWord" :label="t('wakeWord')" :hint="t('wakeWordHint')" />
    </section>

    <section class="tile group">
      <h3 class="section-title">{{ t('agent') }}</h3>
      <Toggle v-if="isWindows()" v-model="settings.agentControl" :label="t('agentControl')" :hint="t('agentControlHint')" />
      <div class="lbl">
        <span>{{ t('memory') }}</span>
        <div v-if="memory.length" class="memory">
          <div v-for="(m, i) in memory" :key="i" class="mem">
            <span class="grow">{{ m }}</span>
            <IconButton :icon="X" :label="t('forget')" :size="24" @click="forget(i)" />
          </div>
        </div>
        <span v-else class="muted small">{{ t('memoryEmpty') }}</span>
      </div>
      <div class="row">
        <button class="btn" @click="clearConversation">{{ t('clearChat') }}</button>
      </div>
    </section>

    <section class="tile group about">
      <div class="row">
        <div class="grow">
          <div class="strong">Portalus {{ version }}</div>
          <div class="muted small">{{ t('aboutText') }}</div>
        </div>
        <IconButton :icon="Code" label="GitHub" :size="32" @click="openUrl('https://github.com/Portalrolls/Portalus-Assistent')" />
        <IconButton v-if="isWindows()" :icon="Power" :label="t('quit')" :size="32" danger @click="tryCall('quit_app')" />
      </div>
      <p v-if="isMobile()" class="muted small">{{ t('mobilePrivacy') }}</p>
    </section>
  </div>
</template>

<style scoped>
.settings {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.group {
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.line {
  min-height: 42px;
}
.hint {
  display: block;
  font-size: 12px;
  color: var(--muted);
}
.small {
  font-size: 12px;
}
.strong {
  font-weight: 600;
}
.lbl {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--muted);
  padding: 6px 0;
}
.lbl .field {
  color: var(--ink);
  font-size: 13px;
}
.keys {
  min-width: 110px;
}
.keys.rec {
  box-shadow: 0 0 0 2px var(--accent);
}
.swatches {
  display: flex;
  gap: 6px;
}
.sw {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 1px solid var(--line);
  transition: transform var(--t-fast) var(--ease);
}
.sw.on {
  box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px var(--ink);
}
.sw:hover {
  transform: scale(1.1);
}
.pick {
  position: relative;
  overflow: hidden;
  cursor: pointer;
  background: var(--raised-2);
  display: grid;
  place-items: center;
}
.pick input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}
.sel {
  width: 200px;
  height: 32px;
  padding: 0 8px;
}
.sel option {
  background: var(--surface);
  color: var(--ink);
}
.range {
  width: 150px;
  accent-color: var(--accent);
}
.rate {
  width: 44px;
  text-align: right;
}
.memory {
  display: flex;
  flex-direction: column;
  gap: 2px;
  color: var(--ink);
  font-size: 12.5px;
}
.mem {
  display: flex;
  align-items: center;
  gap: 6px;
}
</style>
