<script setup lang="ts">
// Everything configurable, grouped. Changes apply instantly and persist locally.
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { Keyboard, Code, Power, X, Play, Plus, Check, Bell, Mic, Palette, Robot, Settings, Stack, Terminal } from '../../lib/icons'
import Toggle from '../ui/Toggle.vue'
import Segmented from '../ui/Segmented.vue'
import IconButton from '../ui/IconButton.vue'
import { settings, PROVIDERS } from '../../lib/settings'
import { t } from '../../lib/i18n'
import { isWindows, isMobile, platform, openUrl, tryCall, native } from '../../lib/bridge'
import { searchCities, refreshWeather, type CityOption } from '../../lib/weather'
import { keyName, applyShortcut } from '../../lib/shortcut'
import { memory, forget } from '../../lib/ai/memory'
import { clearConversation } from '../../lib/ai/agent'
import { systemVoices, speak, offlineSttReady, installOfflineStt, sttProgress, wakeFailed } from '../../lib/voice'
import type { ActivityKey, Slot } from '../../lib/settings'
import type { Key } from '../../lib/i18n'
import { typing } from '../../lib/ui'
import { codeAvailable, pickProject } from '../../lib/ai/code'

async function chooseProject() {
  const dir = await pickProject()
  if (dir) settings.workspace = dir
}

// City field with region suggestions, like weather apps show. Debounced lookup; picking a row
// stores its exact coordinates so same-named places cannot mix up the forecast.
const cityQuery = ref(settings.city)
const cityOptions = ref<CityOption[]>([])
const cityState = ref<'idle' | 'search' | 'none'>('idle')
const cityOpen = ref(false)
let cityTimer = 0
watch(
  () => settings.city,
  (v) => {
    if (v !== cityQuery.value.trim()) cityQuery.value = v
  },
)
function onCityInput() {
  clearTimeout(cityTimer)
  settings.cityLat = null
  settings.cityLon = null
  settings.city = cityQuery.value.trim()
  const q = settings.city
  if (!q) {
    cityOpen.value = false
    cityOptions.value = []
    cityState.value = 'idle'
    refreshWeather(true).catch(() => {})
    return
  }
  cityTimer = window.setTimeout(async () => {
    cityState.value = 'search'
    cityOpen.value = true
    try {
      const list = await searchCities(q)
      if (settings.city === q) {
        cityOptions.value = list
        cityState.value = list.length ? 'idle' : 'none'
      }
    } catch {
      if (settings.city === q) cityState.value = 'idle'
    }
  }, 350)
}
function pickCity(o: CityOption) {
  settings.city = o.name
  settings.cityRegion = o.admin || ''
  settings.cityLat = o.lat
  settings.cityLon = o.lon
  cityQuery.value = o.name
  cityOpen.value = false
  typing.value = false
  refreshWeather(true).catch(() => {})
}
function clearCity() {
  clearTimeout(cityTimer)
  cityQuery.value = ''
  settings.city = ''
  settings.cityRegion = ''
  settings.cityLat = null
  settings.cityLon = null
  cityOptions.value = []
  cityOpen.value = false
  cityState.value = 'idle'
  refreshWeather(true).catch(() => {})
}

const SURFACES = ['#1c2a44', '#2b4c7e', '#1f4d3a', '#4a2c5e', '#5e2a2a', '#5a4632', '#2f3a3f', '#e8e2d4']
const ACCENTS = ['#f2f2f2', '#ffd60a', '#30d158', '#64d2ff', '#0a84ff', '#bf5af2', '#ff375f', '#ff9f0a']

/** A colour picked with the eyedropper becomes a swatch of its own (up to 6 are kept). */
function addCustom(kind: 'surface' | 'accent', c: string) {
  const presets = kind === 'surface' ? SURFACES : ACCENTS
  const list = kind === 'surface' ? settings.customSurfaces : settings.customAccents
  if (presets.includes(c) || list.includes(c)) return
  list.push(c)
  if (list.length > 6) list.shift()
}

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
function onCityBlur() {
  typing.value = false
  setTimeout(() => (cityOpen.value = false), 120)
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

const offline = ref(false)
const sttError = ref('')
onMounted(async () => (offline.value = await offlineSttReady()))
async function getOffline() {
  sttError.value = ''
  try {
    await installOfflineStt()
    offline.value = await offlineSttReady()
  } catch (e: any) {
    sttError.value = String(e?.message || e)
  }
}

const slotRows = computed(() => [
  { key: 'leftSlot' as const, label: t('slotLeft') },
  { key: 'centerSlot' as const, label: t('slotCenter') },
  { key: 'rightSlot' as const, label: t('slotRight') },
])
const slotOptions = computed<{ value: Slot; label: string }[]>(() => [
  { value: 'none', label: t('slotNone') },
  { value: 'clock', label: t('slotClock') },
  { value: 'date', label: t('slotDate') },
  { value: 'weather', label: t('slotWeather') },
  ...(isWindows() || platform() === 'web' ? [{ value: 'cpu' as Slot, label: t('slotCpu') }] : []),
])
const ACTS: [ActivityKey, Key][] = [
  ['caps', 'actCaps'],
  ['numlock', 'actNum'],
  ['layout', 'actLayout'],
  ['clipboard', 'actClipboard'],
  ['power', 'actPower'],
  ['battery', 'actBattery'],
  ['headphones', 'actHeadphones'],
  ['privacy', 'actPrivacy'],
  ['downloads', 'actDownloads'],
  ['screenshots', 'actScreenshots'],
  ['phone', 'actPhone'],
  ['calls', 'actCalls'],
  ['timers', 'actTimers'],
  ['music', 'actMusic'],
]
const activityRows = computed(() => ACTS.filter(([k]) => isWindows() || platform() === 'web' || !['caps', 'numlock', 'layout', 'clipboard', 'power', 'battery', 'privacy', 'downloads'].includes(k)).map(([key, l]) => ({ key, label: t(l) })))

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
      <h3 class="section-title"><span class="sq" style="--c: #8e8e93"><Settings :size="13" weight="fill" /></span>{{ t('general') }}</h3>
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
      <label class="lbl city-lbl">
        <span>{{ t('city') }}</span>
        <div class="city-box" @focusout="onCityBlur">
          <div class="city-row">
            <input
              v-model="cityQuery"
              class="field"
              :placeholder="t('cityPlaceholder')"
              autocomplete="off"
              @focus="((typing = true), (cityOpen = !!cityQuery.trim()))"
              @input="onCityInput"
              @keydown.esc="cityOpen = false"
            />
            <button v-if="cityQuery" class="city-x" :aria-label="t('remove')" @click="clearCity"><X :size="12" /></button>
          </div>
          <div v-if="cityOpen && cityQuery.trim()" class="city-drop">
            <button v-for="(o, i) in cityOptions" :key="i" class="city-opt" @mousedown.prevent="pickCity(o)">
              <span class="city-name">{{ o.name }}</span>
              <span class="muted small ellipsis">{{ [o.admin, o.country].filter(Boolean).join(', ') }}</span>
            </button>
            <div v-if="cityState === 'search'" class="muted small city-msg">{{ t('citySearching') }}</div>
            <div v-else-if="cityState === 'none'" class="muted small city-msg">{{ t('cityNoResults') }}</div>
          </div>
          <span v-else class="hint">{{ t('cityHint') }}</span>
        </div>
      </label>
    </section>

    <section class="tile group">
      <h3 class="section-title"><span class="sq" style="--c: #bf5af2"><Palette :size="13" weight="fill" /></span>{{ t('appearance') }}</h3>
      <div class="row line">
        <span class="grow">{{ t('theme') }}</span>
        <Segmented v-model="settings.theme" :options="[{ value: 'black', label: t('black') }, { value: 'white', label: t('white') }, { value: 'color', label: t('colored') }]" />
      </div>
      <div v-if="settings.theme === 'color'" class="row line">
        <span class="grow">{{ t('islandColor') }}</span>
        <div class="swatches">
          <button v-for="c in SURFACES" :key="c" class="sw" :class="{ on: settings.surface === c }" :style="{ background: c }" :aria-label="c" @click="settings.surface = c" />
          <button
            v-for="c in settings.customSurfaces"
            :key="'cu' + c"
            class="sw"
            :class="{ on: settings.surface === c }"
            :style="{ background: c }"
            :aria-label="c"
            @click="settings.surface = c"
          />
          <label class="sw pick" :title="t('anyColor')"><Plus :size="12" /><input v-model="settings.surface" type="color" @change="addCustom('surface', settings.surface)" /></label>
        </div>
      </div>
      <div class="row line">
        <span class="grow">{{ t('accent') }}</span>
        <div class="swatches">
          <button v-for="c in ACCENTS" :key="c" class="sw" :class="{ on: settings.accent === c }" :style="{ background: c }" :aria-label="c" @click="settings.accent = c" />
          <button
            v-for="c in settings.customAccents"
            :key="'ca' + c"
            class="sw"
            :class="{ on: settings.accent === c }"
            :style="{ background: c }"
            :aria-label="c"
            @click="settings.accent = c"
          />
          <label class="sw pick" :title="t('anyColor')"><Plus :size="12" /><input v-model="settings.accent" type="color" @change="addCustom('accent', settings.accent)" /></label>
        </div>
      </div>
      <div class="row line">
        <span class="grow">{{ t('material') }}</span>
        <Segmented v-model="settings.material" :options="[{ value: 'matte', label: t('matte') }, { value: 'glass', label: t('glass') }]" />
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
    </section>

    <section class="tile group">
      <h3 class="section-title"><span class="sq" style="--c: #0a84ff"><Stack :size="13" weight="fill" /></span>{{ t('islandSection') }}</h3>
      <Toggle v-if="!isMobile()" v-model="settings.attach" :label="t('attachTop')" :hint="t('attachTopHint')" />
      <Toggle v-model="settings.outline" :label="t('outline')" />
      <div class="row line">
        <span class="grow">{{ t('islandWidth') }}</span>
        <input v-model.number="settings.width" type="range" min="0.85" max="1.3" step="0.05" class="range" :aria-label="t('islandWidth')" />
        <span class="tabular small rate">{{ Math.round(settings.width * 100) }}%</span>
      </div>
      <div class="row line">
        <span class="grow">{{ t('railPos') }}</span>
        <Segmented
          v-model="settings.railPos"
          :options="[
            { value: 'bottom', label: t('railBottom') },
            { value: 'top', label: t('railTop') },
            { value: 'left', label: t('railLeft') },
            { value: 'right', label: t('railRight') },
          ]"
        />
      </div>
      <div class="row line">
        <span class="grow">{{ t('panelScale') }}</span>
        <input v-model.number="settings.panelScale" type="range" min="0.75" max="1.3" step="0.05" class="range" :aria-label="t('panelScale')" />
        <span class="tabular small rate">{{ Math.round(settings.panelScale * 100) }}%</span>
      </div>
      <div class="preview">
        <div class="pv-panel" :class="'rail-' + settings.railPos" :style="{ width: 248 * settings.panelScale + 'px', height: 168 * settings.panelScale + 'px' }">
          <div class="pv-rail">
            <span class="pv-me" /><span /><span class="on" /><span /><span /><span />
          </div>
          <div class="pv-body">
            <div class="pv-head"><span class="pv-title" /><span class="pv-btn" /><span class="pv-btn" /></div>
            <div class="pv-cards"><span /><span /><span /><span /></div>
          </div>
        </div>
      </div>
      <p class="muted small">{{ t('panelScaleHint') }}</p>
      <div v-for="slot in slotRows" :key="slot.key" class="row line">
        <span class="grow">{{ slot.label }}</span>
        <select v-model="settings[slot.key]" class="field sel">
          <option v-for="o in slotOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
        </select>
      </div>
      <Toggle v-model="settings.seconds" :label="t('showSeconds')" />
      <Toggle v-model="settings.hour24" :label="t('hour24')" />
      <Toggle v-model="settings.fahrenheit" :label="t('fahrenheit')" />
      <Toggle v-if="!isMobile()" v-model="settings.hoverExpand" :label="t('hoverExpand')" :hint="t('hoverExpandHint')" />
      <div class="row line">
        <span class="grow">{{ t('collapseDelay') }}</span>
        <input v-model.number="settings.collapseDelay" type="range" min="1" max="10" step="0.5" class="range" :aria-label="t('collapseDelay')" />
        <span class="tabular small rate">{{ settings.collapseDelay }} {{ t('secShort') }}</span>
      </div>
    </section>

    <section class="tile group">
      <h3 class="section-title"><span class="sq" style="--c: #ff453a"><Bell :size="13" weight="fill" /></span>{{ t('activitiesSection') }}</h3>
      <p class="muted small sub">{{ t('activitiesHint') }}</p>
      <div class="acts">
        <Toggle v-for="a in activityRows" :key="a.key" v-model="settings.activities[a.key]" :label="a.label" />
      </div>
    </section>

    <section class="tile group">
      <h3 class="section-title"><span class="sq" style="--c: #30d158"><Mic :size="13" weight="fill" /></span>{{ t('voice') }}</h3>
      <div class="row line">
        <span class="grow col">
          {{ t('voiceEngine') }}
          <small v-if="settings.voice === 'neural'" class="muted">{{ t('neuralNeedsKey') }}</small>
        </span>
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
      <div v-if="isWindows()" class="row line">
        <span class="grow">{{ t('offlineStt') }}<span class="hint">{{ offline ? t('offlineSttReady') : t('offlineSttHint') }}</span></span>
        <span v-if="sttProgress" class="tabular small">{{ sttProgress.total ? Math.round((sttProgress.received / sttProgress.total) * 100) : 0 }}%</span>
        <button v-else-if="!offline" class="btn" @click="getOffline">{{ t('download') }}</button>
        <Check v-else :size="16" class="ok" />
      </div>
      <p v-if="sttError" class="error small">{{ sttError }}</p>
      <Toggle v-model="settings.speakReplies" :label="t('speakReplies')" :hint="t('speakRepliesHint')" />
      <Toggle v-if="isWindows()" v-model="settings.wakeWord" :label="t('wakeWord')" :hint="t('wakeWordHint')" />
      <p v-if="isWindows() && wakeFailed && settings.wakeWord" class="error small">{{ t('wakeFailed') }}</p>
    </section>

    <section class="tile group">
      <h3 class="section-title"><span class="sq" style="--c: #5e5ce6"><Robot :size="13" weight="fill" /></span>{{ t('agent') }}</h3>
      <div class="row line">
        <span class="grow">{{ t('address') }}</span>
        <Segmented v-model="settings.address" :options="[{ value: 'ty', label: t('addressTy') }, { value: 'vy', label: t('addressVy') }]" />
      </div>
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

    <section v-if="codeAvailable()" class="tile group">
      <h3 class="section-title"><span class="sq" style="--c: #636366"><Terminal :size="13" weight="fill" /></span>{{ t('codeSection') }}</h3>
      <div class="row line">
        <div class="grow ws">
          <div>{{ t('project') }}</div>
          <div class="muted small ellipsis" :title="settings.workspace">{{ settings.workspace || t('noProject') }}</div>
        </div>
        <button v-if="settings.workspace" class="btn" @click="settings.workspace = ''">{{ t('remove') }}</button>
        <button class="btn" @click="chooseProject">{{ t('chooseFolder') }}</button>
      </div>
      <p class="muted small">{{ t('codeHint') }}</p>
      <Toggle v-model="settings.autoApprove" :label="t('autoApprove')" :hint="t('autoApproveHint')" />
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
.col {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.col small {
  font-size: 11px;
}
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
.sub {
  margin: -2px 0 6px;
}
.acts {
  display: grid;
  grid-template-columns: 1fr 1fr;
  column-gap: 18px;
}
.ok {
  color: var(--ok);
}
.error {
  color: var(--bad);
  margin: 0;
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
.city-lbl {
  position: relative;
}
.city-row {
  position: relative;
}
.city-row .field {
  padding-right: 26px;
}
.city-x {
  position: absolute;
  right: 7px;
  top: 50%;
  transform: translateY(-50%);
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--raised-2);
  color: var(--muted);
}
.city-x:hover {
  color: var(--ink);
}
.city-drop {
  position: absolute;
  z-index: 20;
  left: 0;
  right: 0;
  top: calc(100% + 4px);
  padding: 4px;
  border-radius: 12px;
  background: var(--island-fill);
  border: 1px solid var(--line);
  box-shadow: 0 14px 34px rgb(0 0 0 / 0.4);
  display: flex;
  flex-direction: column;
}
.city-opt {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  padding: 7px 10px;
  border-radius: 8px;
  text-align: left;
  min-height: 32px;
}
.city-opt:hover {
  background: var(--raised);
}
.city-name {
  font-weight: 500;
  flex: none;
}
.city-opt .small {
  font-size: 11.5px;
  min-width: 0;
}
.city-msg {
  padding: 8px 10px;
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
/* Live preview of the expanded panel: same rail placement and scale the real panel will use. */
.preview {
  display: flex;
  justify-content: center;
  padding: 6px 0 2px;
}
.pv-panel {
  display: flex;
  flex-direction: column;
  background: var(--island-fill);
  border: 1px solid var(--line);
  border-radius: 14px;
  overflow: hidden;
  transition: width var(--t-mid) var(--ease), height var(--t-mid) var(--ease);
}
.pv-panel.rail-left,
.pv-panel.rail-right {
  flex-direction: row;
}
.pv-rail {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  order: 2;
  padding: 0 10px;
  height: 20px;
  border-top: 1px solid var(--line);
}
.pv-panel.rail-top .pv-rail {
  order: 0;
  border-top: 0;
  border-bottom: 1px solid var(--line);
}
.pv-panel.rail-left .pv-rail,
.pv-panel.rail-right .pv-rail {
  order: 0;
  flex-direction: column;
  justify-content: flex-start;
  width: 20px;
  height: auto;
  padding: 10px 0;
  border-top: 0;
}
.pv-panel.rail-left .pv-rail {
  border-right: 1px solid var(--line);
}
.pv-panel.rail-right .pv-rail {
  order: 2;
  border-right: 0;
  border-left: 1px solid var(--line);
}
.pv-rail span {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 4px;
  background: var(--raised-2);
}
.pv-rail .pv-me {
  border-radius: 50%;
}
.pv-rail .on {
  background: var(--accent);
}
.pv-body {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 9px;
}
.pv-head {
  display: flex;
  align-items: center;
  gap: 5px;
}
.pv-title {
  flex: none;
  width: 48px;
  height: 9px;
  border-radius: 5px;
  background: var(--raised-2);
}
.pv-btn {
  flex: none;
  width: 11px;
  height: 11px;
  border-radius: 5px;
  background: var(--raised-2);
}
.pv-head .pv-btn:first-of-type {
  margin-left: auto;
}
.pv-cards {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 7px;
}
.pv-cards span {
  border-radius: 7px;
  background: var(--raised);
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
.ws {
  min-width: 0;
}
</style>
