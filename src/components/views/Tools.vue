<script setup lang="ts">
// Timers, stopwatch, alarms, screenshot and screen recording.
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { Play, Pause, X, RotateCcw, Flag, Camera, Video, Plus, Trash2, AlarmClockOff, Gauge, Timer } from '../../lib/icons'
import IconButton from '../ui/IconButton.vue'
import Ring from '../ui/Ring.vue'
import { clock, addTimer, cancelTimer, togglePause, addAlarm, removeAlarm, saveAlarms } from '../../lib/timers'
import { takeScreenshot, startRecording, stopRecording, recording } from '../../lib/record'
import { t, formatDuration, locale } from '../../lib/i18n'
import { isWindows } from '../../lib/bridge'

const now = ref(Date.now())
let raf = 0
const loop = () => {
  now.value = Date.now()
  raf = window.setTimeout(loop, clock.stopwatch.running ? 50 : 500)
}
onMounted(loop)
onUnmounted(() => clearTimeout(raf))

const presets = [60, 300, 600, 900, 1500, 3600]
const custom = ref('')
function startCustom() {
  const m = custom.value.match(/^(\d+)(?::(\d{1,2}))?$/)
  if (!m) return
  const sec = m[2] != null ? +m[1] * 60 + +m[2] : +m[1] * 60
  if (sec > 0) addTimer(sec)
  custom.value = ''
}
function left(id: string) {
  const tm = clock.timers.find((x) => x.id === id)!
  return (tm.paused ?? Math.max(0, tm.endsAt - now.value)) / 1000
}

const sw = clock.stopwatch
const laps = ref<number[]>([])
const swTime = computed(() => sw.elapsed + (sw.running ? now.value - sw.start : 0))
function swToggle() {
  if (sw.running) {
    sw.elapsed += Date.now() - sw.start
    sw.running = false
  } else {
    sw.start = Date.now()
    sw.running = true
  }
}
function swReset() {
  sw.running = false
  sw.elapsed = 0
  laps.value = []
}
function fmtSw(ms: number) {
  return `${formatDuration(ms / 1000 - (ms % 1000) / 1000)}.${String(Math.floor((ms % 1000) / 10)).padStart(2, '0')}`
}

const alarmTime = ref('07:30')
const alarmLabel = ref('')
const days = computed(() => Array.from({ length: 7 }, (_, i) => ({ i: (i + 1) % 7, name: new Date(2024, 0, 1 + i).toLocaleDateString(locale(), { weekday: 'short' }) })))
function toggleDay(a: (typeof clock.alarms)[number], d: number) {
  a.days = a.days.includes(d) ? a.days.filter((x) => x !== d) : [...a.days, d]
  saveAlarms()
}
</script>

<template>
  <div class="tools">
    <section class="tile col">
      <h3 class="section-title"><span class="sq" style="--c: #ff9f0a"><Timer :size="13" weight="fill" /></span>{{ t('timers') }}</h3>
      <div class="presets">
        <button v-for="p in presets" :key="p" class="chip" @click="addTimer(p)">{{ p < 3600 ? p / 60 + ' ' + t('minShort') : '1 ' + t('hourShort') }}</button>
      </div>
      <form class="row" @submit.prevent="startCustom">
        <input v-model="custom" class="field" :placeholder="t('timerPlaceholder')" inputmode="numeric" />
        <IconButton :icon="Plus" :label="t('startTimer')" :size="32" :disabled="!custom" @click="startCustom" />
      </form>
      <div class="timers">
        <div v-for="tm in clock.timers" :key="tm.id" class="timer">
          <Ring :value="left(tm.id) / (tm.total / 1000)" :size="34" :stroke="3.5" />
          <div class="grow">
            <div class="tabular big">{{ formatDuration(left(tm.id)) }}</div>
            <div class="muted small ellipsis">{{ tm.label }}</div>
          </div>
          <IconButton :icon="tm.paused ? Play : Pause" :label="tm.paused ? t('resume') : t('pause')" :size="30" @click="togglePause(tm.id)" />
          <IconButton :icon="X" :label="t('cancel')" :size="30" @click="cancelTimer(tm.id)" />
        </div>
        <p v-if="!clock.timers.length" class="muted small">{{ t('noTimers') }}</p>
      </div>
    </section>

    <section class="tile col">
      <h3 class="section-title"><span class="sq" style="--c: #64d2ff"><Gauge :size="13" weight="fill" /></span>{{ t('stopwatch') }}</h3>
      <div class="sw tabular">{{ fmtSw(swTime) }}</div>
      <div class="row center">
        <IconButton :icon="RotateCcw" :label="t('reset')" :size="34" :disabled="!swTime" @click="swReset" />
        <IconButton :icon="sw.running ? Pause : Play" :label="sw.running ? t('pause') : t('start')" :size="42" filled @click="swToggle" />
        <IconButton :icon="Flag" :label="t('lap')" :size="34" :disabled="!sw.running" @click="laps.unshift(swTime)" />
      </div>
      <div class="laps">
        <div v-for="(l, i) in laps" :key="i" class="lap tabular"><span class="muted">{{ laps.length - i }}</span><span>{{ fmtSw(l) }}</span></div>
      </div>
      <div v-if="isWindows()" class="capture">
        <button class="btn" @click="takeScreenshot"><Camera :size="15" />{{ t('screenshot') }}</button>
        <button class="btn" :class="{ danger: recording.active }" @click="recording.active ? stopRecording() : startRecording()">
          <Video :size="15" />{{ recording.active ? formatDuration(recording.seconds) : t('recordScreen') }}
        </button>
      </div>
    </section>

    <section class="tile col alarms">
      <h3 class="section-title"><span class="sq" style="--c: #ff453a"><AlarmClockOff :size="13" weight="fill" /></span>{{ t('alarms') }}</h3>
      <form class="row" @submit.prevent="addAlarm(alarmTime, alarmLabel); alarmLabel = ''">
        <input v-model="alarmTime" type="time" class="field time" :aria-label="t('time')" />
        <input v-model="alarmLabel" class="field" :placeholder="t('alarmLabel')" />
        <IconButton :icon="Plus" :label="t('addAlarm')" :size="32" @click="addAlarm(alarmTime, alarmLabel); alarmLabel = ''" />
      </form>
      <div v-for="a in clock.alarms" :key="a.id" class="alarm" :class="{ off: !a.enabled }">
        <button class="a-time tabular" @click="a.enabled = !a.enabled; saveAlarms()">{{ a.time }}</button>
        <div class="grow">
          <div class="small ellipsis">{{ a.label || t('alarm') }}</div>
          <div class="wd">
            <button v-for="d in days" :key="d.i" :class="{ on: a.days.includes(d.i) }" @click="toggleDay(a, d.i)">{{ d.name }}</button>
          </div>
        </div>
        <button role="switch" class="sw-btn" :aria-checked="a.enabled" :aria-label="t('enabled')" @click="a.enabled = !a.enabled; saveAlarms()"><span /></button>
        <IconButton :icon="Trash2" :label="t('remove')" :size="28" @click="removeAlarm(a.id)" />
      </div>
      <p v-if="!clock.alarms.length" class="muted small">{{ t('noAlarms') }}</p>
    </section>
  </div>
</template>

<style scoped>
.tools {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.col {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.alarms {
  grid-column: span 2;
}
.presets {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.chip {
  padding: 5px 11px;
  border-radius: 13px;
  background: var(--raised-2);
  font-size: 12.5px;
  font-weight: 500;
}
.chip:active {
  transform: scale(0.95);
}
.timers {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.timer {
  display: flex;
  align-items: center;
  gap: 10px;
  animation: rise var(--t-mid) var(--ease);
}
.big {
  font-size: 17px;
  font-weight: 600;
}
.small {
  font-size: 12px;
}
.sw {
  font-family: var(--font-display);
  font-size: 34px;
  font-weight: 600;
  text-align: center;
}
.center {
  justify-content: center;
}
.center :deep(.ib.filled) {
  border-radius: 50%;
}
.laps {
  max-height: 70px;
  overflow-y: auto;
  overflow-x: hidden;
}
.lap {
  display: flex;
  justify-content: space-between;
  font-size: 12.5px;
  padding: 2px 4px;
}
.capture {
  display: flex;
  gap: 6px;
  margin-top: auto;
}
.capture .btn {
  flex: 1;
}
.time {
  width: 96px !important;
}
.alarm {
  display: flex;
  align-items: center;
  gap: 12px;
  transition: opacity var(--t-mid);
}
.alarm.off {
  opacity: 0.5;
}
.a-time {
  font-size: 24px;
  font-weight: 600;
  font-family: var(--font-display);
}
.wd {
  display: flex;
  gap: 2px;
  margin-top: 2px;
}
.wd button {
  font-size: 10.5px;
  padding: 1px 5px;
  border-radius: 6px;
  color: var(--faint);
  text-transform: capitalize;
}
.wd button.on {
  background: var(--raised-2);
  color: var(--ink);
}
.sw-btn {
  position: relative;
  width: 34px;
  height: 20px;
  border-radius: 10px;
  background: var(--raised-2);
  transition: background var(--t-mid) var(--ease);
}
.sw-btn span {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--ink);
  transition: transform var(--t-mid) var(--ease);
}
.sw-btn[aria-checked='true'] {
  background: var(--accent);
}
.sw-btn[aria-checked='true'] span {
  transform: translateX(14px);
  background: var(--on-accent);
}
@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
}
</style>
