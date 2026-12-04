<script setup lang="ts">
// Home: time, weather, calendar with reminders, player and quick actions.
// The set and order of cards is up to the user: the sliders button on the page switches to
// customization mode, moves are saved to settings.homeCards.
import { computed, ref, onMounted, onUnmounted } from 'vue'
import { Shot, Video, Timer, AudioLines, ChevronLeft, ChevronRight, Play, Pause, SkipForward, Plus, X, Wind, CloudSun, MusicNote } from '../../lib/icons'
import IconButton from '../ui/IconButton.vue'
import Equalizer from '../ui/Equalizer.vue'
import CardTools from '../ui/CardTools.vue'
import { weather, weatherIcon, weatherText, refreshWeather } from '../../lib/weather'
import { track, control } from '../../lib/media'
import { settings, type HomeCard } from '../../lib/settings'
import { t, locale } from '../../lib/i18n'
import { addTimer, clock, addReminder, removeReminder } from '../../lib/timers'
import { takeScreenshot, startRecording, stopRecording, recording } from '../../lib/record'
import { open, collapse, customizing } from '../../lib/ui'
import { isWindows } from '../../lib/bridge'
import { startCall } from '../../lib/voice'
import { ask, voiceReplies } from '../../lib/ai/agent'

const now = ref(new Date())
let tick = 0
onMounted(() => {
  tick = window.setInterval(() => (now.value = new Date()), 1000)
  refreshWeather()
})
onUnmounted(() => clearInterval(tick))

const hm = computed(() => now.value.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }))
const date = computed(() => now.value.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' }))

const view = ref(new Date(now.value.getFullYear(), now.value.getMonth(), 1))
const selected = ref(isoDate(now.value))
function isoDate(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const monthName = computed(() => view.value.toLocaleDateString(locale(), { month: 'long', year: 'numeric' }))
const weekdays = computed(() => Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale(), { weekday: 'narrow' })))
const cells = computed(() => {
  const first = view.value
  const offset = (first.getDay() + 6) % 7
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  const out: { day: number; iso: string }[] = []
  for (let i = 0; i < offset; i++) out.push({ day: 0, iso: '' })
  for (let d = 1; d <= days; d++) out.push({ day: d, iso: isoDate(new Date(first.getFullYear(), first.getMonth(), d)) })
  return out
})
const today = computed(() => isoDate(now.value))
const marked = computed(() => new Set(clock.reminders.map((r) => r.date)))
const dayReminders = computed(() => clock.reminders.filter((r) => r.date === selected.value))
function shift(n: number) {
  view.value = new Date(view.value.getFullYear(), view.value.getMonth() + n, 1)
}
const newText = ref('')
const newTime = ref('09:00')
function add() {
  if (!newText.value.trim()) return
  addReminder(selected.value, newTime.value, newText.value.trim())
  newText.value = ''
}

function voice() {
  voiceReplies.value = true
  collapse()
  startCall(async (said) => {
    await ask(said, { voice: true })
  }).finally(() => (voiceReplies.value = false))
}

// ---------- cards: order and visibility, edited right on the page ----------
const ALL: HomeCard[] = ['clock', 'calendar', 'player', 'actions']
const cardNames: Record<HomeCard, () => string> = {
  clock: () => t('cardClock'),
  calendar: () => t('cardCalendar'),
  player: () => t('cardPlayer'),
  actions: () => t('cardActions'),
}
const shown = computed(() => ALL.filter((c) => settings.homeCards.includes(c)).sort((a, b) => settings.homeCards.indexOf(a) - settings.homeCards.indexOf(b)))
const hidden = computed(() => ALL.filter((c) => !settings.homeCards.includes(c)))
function move(card: HomeCard, dir: 1 | -1) {
  const arr = settings.homeCards.filter((c) => ALL.includes(c))
  const i = arr.indexOf(card)
  const j = i + dir
  if (i < 0 || j < 0 || j >= arr.length) return
  ;[arr[i], arr[j]] = [arr[j], arr[i]]
  settings.homeCards = arr
}
const hideCard = (c: HomeCard) => (settings.homeCards = settings.homeCards.filter((x) => x !== c))
const showCard = (c: HomeCard) => (settings.homeCards = [...settings.homeCards, c])
</script>

<template>
  <div class="home" :class="{ customizing }">
    <p v-if="customizing" class="hint muted small">{{ t('customizeHint') }}</p>
    <template v-for="card in shown" :key="card">
      <!-- time and weather -->
      <section v-if="card === 'clock'" class="tile clock">
        <CardTools v-if="customizing" :first="card === shown[0]" :last="card === shown[shown.length - 1]" @up="move(card, -1)" @down="move(card, 1)" @hide="hideCard(card)" />
        <div class="time tabular">{{ hm }}</div>
        <div class="date">{{ date }}</div>
        <div v-if="weather.ready" class="weather">
          <component :is="weatherIcon(weather.code)" :size="28" weight="fill" />
          <div>
            <div class="temp tabular">{{ weather.temp }}° <span class="muted">{{ weatherText(weather.code, settings.lang) }}</span></div>
            <div class="muted small">{{ weather.place }} · {{ weather.high }}° / {{ weather.low }}° · <Wind :size="11" /> {{ weather.wind }} {{ t('kmh') }}</div>
          </div>
        </div>
        <div v-if="weather.ready" class="hours">
          <div v-for="h in weather.hourly" :key="h.hour" class="hour">
            <span class="muted">{{ h.hour < 0 ? t('now') : h.hour }}</span>
            <component :is="weatherIcon(h.code)" :size="15" />
            <span class="tabular">{{ h.temp }}°</span>
          </div>
        </div>
        <div v-else-if="weather.failed" class="empty-row">
          <CloudSun :size="22" class="muted" />
          <span class="muted small grow">{{ t('weatherFailed') }}</span>
          <button class="chip" @click="refreshWeather(true)">{{ t('retry') }}</button>
        </div>
        <div v-else class="empty-row"><CloudSun :size="22" class="muted" /><span class="muted small">{{ t('weatherLoading') }}</span></div>
      </section>

      <!-- calendar with reminders -->
      <section v-else-if="card === 'calendar'" class="tile cal">
        <CardTools v-if="customizing" :first="card === shown[0]" :last="card === shown[shown.length - 1]" @up="move(card, -1)" @down="move(card, 1)" @hide="hideCard(card)" />
        <div class="cal-head">
          <span class="month">{{ monthName }}</span>
          <IconButton :icon="ChevronLeft" :label="t('prevMonth')" :size="24" @click="shift(-1)" />
          <IconButton :icon="ChevronRight" :label="t('nextMonth')" :size="24" @click="shift(1)" />
        </div>
        <div class="days">
          <span v-for="w in weekdays" :key="w" class="wd">{{ w }}</span>
          <button
            v-for="(c, i) in cells"
            :key="i"
            class="day tabular"
            :class="{ blank: !c.day, today: c.iso === today, sel: c.iso === selected, mark: marked.has(c.iso) }"
            :disabled="!c.day"
            @click="selected = c.iso"
          >
            {{ c.day || '' }}
          </button>
        </div>
        <div class="rem">
          <div v-for="r in dayReminders" :key="r.id" class="rem-item">
            <span class="tabular muted">{{ r.time }}</span>
            <span class="grow ellipsis">{{ r.text }}</span>
            <button :aria-label="t('remove')" @click="removeReminder(r.id)"><X :size="12" /></button>
          </div>
          <form class="rem-add" @submit.prevent="add">
            <input v-model="newTime" type="time" class="field time-in" :aria-label="t('time')" />
            <input v-model="newText" class="field" :placeholder="t('reminderPlaceholder')" />
            <IconButton :icon="Plus" :label="t('addReminder')" :size="30" :disabled="!newText.trim()" @click="add" />
          </form>
        </div>
      </section>

      <!-- player -->
      <section v-else-if="card === 'player'" class="tile player" @click.self="open('music')">
        <CardTools v-if="customizing" :first="card === shown[0]" :last="card === shown[shown.length - 1]" @up="move(card, -1)" @down="move(card, 1)" @hide="hideCard(card)" />
        <template v-if="track.available && track.title">
          <img v-if="track.art" :src="track.art" class="art" alt="" @click="open('music')" />
          <div class="grow meta" @click="open('music')">
            <div class="ellipsis strong">{{ track.title }}</div>
            <div class="ellipsis muted small">{{ track.artist }}</div>
          </div>
          <Equalizer :playing="track.playing" :height="14" />
          <IconButton :icon="track.playing ? Pause : Play" :label="track.playing ? t('pause') : t('play')" :size="32" @click="control('toggle')" />
          <IconButton :icon="SkipForward" :label="t('next')" :size="32" @click="control('next')" />
        </template>
        <div v-else class="empty-player">
          <span class="note"><MusicNote :size="20" weight="fill" /></span>
          <div>
            <div class="strong">{{ t('nothingPlaying') }}</div>
            <div class="muted small">{{ t('nothingPlayingHint') }}</div>
          </div>
        </div>
      </section>

      <!-- quick actions -->
      <section v-else-if="card === 'actions'" class="actions">
        <CardTools v-if="customizing" :first="card === shown[0]" :last="card === shown[shown.length - 1]" @up="move(card, -1)" @down="move(card, 1)" @hide="hideCard(card)" />
        <button v-if="isWindows()" class="action" @click="takeScreenshot">
          <span class="ico" style="--c: #0a84ff"><Shot :size="17" weight="fill" /></span><span class="ellipsis">{{ t('screenshot') }}</span>
        </button>
        <button v-if="isWindows()" class="action" :class="{ on: recording.active }" @click="recording.active ? stopRecording() : startRecording()">
          <span class="ico" style="--c: #ff453a"><Video :size="17" weight="fill" /></span><span class="ellipsis">{{ recording.active ? t('stopRecording') : t('recordScreen') }}</span>
        </button>
        <button class="action" @click="addTimer(300, t('timer5'))">
          <span class="ico" style="--c: #ff9f0a"><Timer :size="17" weight="fill" /></span><span class="ellipsis">{{ t('timer5') }}</span>
        </button>
        <button class="action" @click="voice">
          <span class="ico" style="--c: #30d158"><AudioLines :size="17" weight="fill" /></span><span class="ellipsis">{{ t('voiceMode') }}</span>
        </button>
      </section>
    </template>

    <!-- hidden cards come back from here -->
    <div v-if="customizing && hidden.length" class="bring-back">
      <button v-for="c in hidden" :key="c" class="chip" @click="showCard(c)"><Plus :size="12" /> {{ cardNames[c]() }}</button>
    </div>
  </div>
</template>

<style scoped>
.home {
  display: grid;
  grid-template-columns: 1fr 1fr;
  grid-auto-rows: min-content;
  grid-auto-flow: dense;
  gap: 10px;
}
.home.customizing .tile,
.home.customizing .actions {
  outline: 1px dashed var(--line);
  outline-offset: 2px;
}
.home.customizing .actions {
  position: relative;
}
.home.customizing .clock,
.home.customizing .cal,
.home.customizing .player {
  position: relative;
}
.hint {
  grid-column: span 2;
  margin: 0;
}
.bring-back {
  grid-column: span 2;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.bring-back .chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.tile {
  padding: 14px;
}
.clock {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.time {
  font-family: var(--font-display);
  font-size: 44px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: -0.02em;
}
.date {
  color: var(--muted);
  text-transform: capitalize;
  margin-bottom: 10px;
}
.weather {
  display: flex;
  align-items: center;
  gap: 10px;
}
.temp {
  font-weight: 600;
}
.small {
  font-size: 12px;
}
.small :deep(svg) {
  vertical-align: -1px;
}
.hours {
  display: flex;
  justify-content: space-between;
  margin-top: 12px;
}
.hour {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  font-size: 11.5px;
}
.cal {
  position: relative;
  grid-row: span 2;
  display: flex;
  flex-direction: column;
}
.cal-head {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-bottom: 6px;
}
.month {
  flex: 1;
  font-weight: 600;
  text-transform: capitalize;
}
.days {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 2px;
}
.wd {
  text-align: center;
  font-size: 11px;
  color: var(--faint);
  padding-bottom: 2px;
  text-transform: uppercase;
}
.day {
  position: relative;
  height: 26px;
  border-radius: 8px;
  font-size: 12px;
  transition: background var(--t-fast);
}
.day:hover:not(.blank) {
  background: var(--raised-2);
}
.day.today {
  font-weight: 700;
  color: var(--accent);
}
.day.sel {
  background: var(--ink);
  color: var(--surface);
}
.day.mark::after {
  content: '';
  position: absolute;
  bottom: 3px;
  left: 50%;
  width: 3px;
  height: 3px;
  margin-left: -1.5px;
  border-radius: 50%;
  background: currentColor;
}
.rem {
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
  justify-content: flex-end;
}
.rem-item {
  display: flex;
  gap: 8px;
  align-items: center;
  font-size: 12.5px;
  animation: rise var(--t-mid) var(--ease);
}
.rem-item button {
  color: var(--muted);
  display: grid;
}
.rem-add {
  display: flex;
  gap: 4px;
  align-items: center;
}
.rem-add .field {
  height: 30px;
  font-size: 12.5px;
}
.time-in {
  width: 78px !important;
  padding: 0 6px !important;
}
.player {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 60px;
}
.art {
  width: 36px;
  height: 36px;
  border-radius: 9px;
  object-fit: cover;
  cursor: pointer;
}
.meta {
  cursor: pointer;
}
.strong {
  font-weight: 600;
}
.actions {
  position: relative;
  grid-column: span 2;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 8px;
}
.action {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  height: 44px;
  padding: 0 12px 0 7px;
  border-radius: 13px;
  background: var(--raised);
  box-shadow: var(--control-shadow);
  font-weight: 500;
  transition: background var(--t-fast), transform var(--t-fast) var(--ease);
}
.action:hover {
  background: var(--raised-2);
}
.action:active {
  transform: scale(0.97);
}
.action.on {
  color: var(--bad);
}
.ico {
  display: grid;
  place-items: center;
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: var(--c);
  color: #fff;
}
.action.on .ico {
  animation: rec 1.6s ease-in-out infinite;
}
@keyframes rec {
  50% {
    opacity: 0.55;
  }
}
[data-motion='reduced'] .action.on .ico {
  animation: none;
}
@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
}
.empty-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 14px;
}
.chip {
  padding: 5px 10px;
  border-radius: 8px;
  background: var(--raised-2);
  font-size: 12px;
}
.chip:hover {
  background: var(--line);
}
.empty-player {
  display: flex;
  align-items: center;
  gap: 12px;
}
.note {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 10px;
  background: var(--raised-2);
  color: var(--muted);
}
</style>
