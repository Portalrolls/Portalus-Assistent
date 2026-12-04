<script setup lang="ts">
// The pill itself: mascot on the left, the most important thing in the middle, a small status on the right.
import { computed, ref, nextTick, onMounted, onUnmounted, watch } from 'vue'
import { Phone, PhoneOff, Reply, X, Send, Square, AlarmClockOff, FolderOpen, Mic, Pause, Play, Video } from '../../lib/icons'
import Mascot from './Mascot.vue'
import Equalizer from '../ui/Equalizer.vue'
import StatusIcon from '../ui/StatusIcon.vue'
import Ring from '../ui/Ring.vue'
import SlotView from './SlotView.vue'
import { current, dismissActivity } from '../../lib/activity'
import { track, accent } from '../../lib/media'
import { clock, cancelTimer, togglePause, stopRinging, addTimer } from '../../lib/timers'
import { settings } from '../../lib/settings'
import { replyingTo, typing, open } from '../../lib/ui'
import { replyToPhone, callAction, dismissOnPhone } from '../../lib/phone'
import { answerSelfCall, declineSelfCall } from '../../lib/ai/more'
import { appInfo, loadAppInfo } from '../../lib/appIcons'
import { callActive, endCall, heard, listening, speaking } from '../../lib/voice'
import { level } from '../../lib/mascot'
import { t, formatDuration } from '../../lib/i18n'
import { call, isWindows } from '../../lib/bridge'
import { recording, stopRecording } from '../../lib/record'
import { devices } from '../../lib/devices'

const emit = defineEmits<{ mascot: []; body: [] }>()
const now = ref(Date.now())
let tick = 0
onMounted(() => (tick = window.setInterval(() => (now.value = Date.now()), 1000)))
onUnmounted(() => clearInterval(tick))

const a = computed(() => current.value)
const timer = computed(() => {
  if (a.value?.kind !== 'timer') return null
  return clock.timers.find((x) => x.id === a.value!.data?.timerId) || null
})
const timerLeft = computed(() => (timer.value ? (timer.value.paused ?? Math.max(0, timer.value.endsAt - now.value)) / 1000 : 0))
const callTime = computed(() => (a.value?.data?.startedAt ? formatDuration((now.value - a.value.data.startedAt) / 1000) : ''))

const reply = ref('')
const replyInput = ref<HTMLInputElement>()
async function startReply() {
  replyingTo.value = a.value!.data!.notice.id
  await nextTick()
  replyInput.value?.focus()
}
async function sendReply() {
  const id = replyingTo.value
  if (!id || !reply.value.trim()) return
  await replyToPhone(id, reply.value.trim()).catch(() => {})
  reply.value = ''
  replyingTo.value = null
  if (a.value) dismissActivity(a.value.id)
}
function cancelReply() {
  replyingTo.value = null
  reply.value = ''
}

async function openPath() {
  const p = a.value?.data?.path
  if (p && isWindows()) await call('open_path', { path: p, reveal: true }).catch(() => {})
}

// Icon of the app holding the mic or camera, read from its .exe (Windows desktop apps only).
watch(() => [devices.micPath, devices.cameraPath], (paths) => loadAppInfo(paths.filter(Boolean)), { immediate: true })
const iconOf = (p: string) => (p && appInfo.get(p)?.icon) || ''
const privacyIcon = computed(() => (devices.camera ? iconOf(devices.cameraPath) : devices.mic && !devices.call ? iconOf(devices.micPath) : ''))
const callIcon = computed(() => iconOf(devices.micPath))
const pcCallTime = computed(() => (devices.callSince ? formatDuration(Math.max(0, now.value - devices.callSince) / 1000) : ''))
const playing = computed(() => settings.activities.music && track.available && !!track.title)
</script>

<template>
  <div class="compact" :class="{ tall: (a && ['message', 'call', 'alarm'].includes(a.kind) && a.state !== 'live') || callActive }">
    <!-- voice call with the assistant -->
    <template v-if="callActive">
      <button class="mascot-hit" :aria-label="t('openChat')" @click="emit('mascot')"><Mascot :size="34" /></button>
      <div class="grow col" @click="emit('body')">
        <span class="title">{{ speaking ? t('speaking') : listening ? t('listening') : t('thinking') }}</span>
        <span class="sub ellipsis">{{ heard || t('sayCommand') }}</span>
      </div>
      <span class="wave" aria-hidden="true">
        <i v-for="n in 5" :key="n" :style="{ transform: `scaleY(${0.25 + level * (0.4 + ((n * 37) % 10) / 16)})` }" />
      </span>
      <button class="round bad" :aria-label="t('endVoice')" @click="endCall"><PhoneOff :size="17" /></button>
    </template>

    <!-- incoming / live phone call -->
    <template v-else-if="a?.kind === 'call'">
      <button class="mascot-hit" :aria-label="t('openChat')" @click="emit('mascot')"><Mascot :size="a.state === 'ringing' ? 30 : 22" /></button>
      <div class="grow col">
        <span class="title ellipsis">{{ a.title }}</span>
        <span v-if="a.state === 'ringing'" class="sub ellipsis">{{ a.data?.self ? t('selfCallFrom') : t('incomingCall') }}{{ a.detail ? ' · ' + a.detail : '' }}</span>
      </div>
      <template v-if="a.state === 'ringing'">
        <button class="round bad" :aria-label="t('decline')" @click="a.data?.self ? declineSelfCall() : callAction(a.data!.notice.id, 'end')"><PhoneOff :size="17" weight="fill" /></button>
        <button class="round good ring-anim" :aria-label="t('answer')" @click="a.data?.self ? answerSelfCall(a.data.opening) : callAction(a.data!.notice.id, 'answer')"><Phone :size="17" weight="fill" /></button>
      </template>
      <template v-else>
        <span class="live-dot" />
        <span class="tabular value">{{ callTime }}</span>
        <button class="mini bad" :aria-label="t('endCall')" @click="callAction(a.data!.notice.id, 'end')"><PhoneOff :size="14" /></button>
      </template>
    </template>

    <!-- message with reply -->
    <template v-else-if="a?.kind === 'message'">
      <div class="msg">
        <div class="row">
          <button class="mascot-hit" :aria-label="t('openChat')" @click="emit('mascot')"><Mascot :size="30" /></button>
          <div class="grow col">
            <span class="title ellipsis">{{ a.title }} <span class="app">{{ a.data?.app }}</span></span>
            <span class="sub ellipsis">{{ a.detail }}</span>
          </div>
          <template v-if="!replyingTo">
            <button v-if="a.data?.notice.canReply" class="mini" :aria-label="t('reply')" @click="startReply"><Reply :size="15" /></button>
            <button class="mini" :aria-label="t('dismiss')" @click="dismissOnPhone(a.data!.notice.id); dismissActivity(a.id)"><X :size="15" /></button>
          </template>
        </div>
        <form v-if="replyingTo" class="reply" @submit.prevent="sendReply">
          <input ref="replyInput" v-model="reply" class="field" :placeholder="t('replyPlaceholder')" @focus="typing = true" @blur="typing = false" @keydown.esc="cancelReply" />
          <button type="button" class="mini" :aria-label="t('cancel')" @click="cancelReply"><X :size="15" /></button>
          <button type="submit" class="mini filled" :aria-label="t('send')" :disabled="!reply.trim()"><Send :size="14" /></button>
        </form>
      </div>
    </template>

    <!-- ringing timer or alarm -->
    <template v-else-if="a?.kind === 'alarm' && a.state === 'ringing'">
      <Mascot :size="30" class="shake" />
      <div class="grow col">
        <span class="title ellipsis">{{ a.title }}</span>
        <span class="sub">{{ a.detail }}</span>
      </div>
      <button class="pill-btn" @click="stopRinging(a.id); addTimer(300, a.title)">{{ t('snooze') }}</button>
      <button class="round bad" :aria-label="t('stop')" @click="stopRinging(a.id)"><AlarmClockOff :size="17" /></button>
    </template>

    <!-- running timer -->
    <template v-else-if="a?.kind === 'timer' && timer">
      <button class="mascot-hit" :aria-label="t('openChat')" @click="emit('mascot')"><Mascot :size="22" /></button>
      <span class="grow ellipsis label" @click="open('panel', 'tools')">{{ timer.label }}</span>
      <span class="tabular value">{{ formatDuration(timerLeft) }}</span>
      <button class="mini" :aria-label="timer.paused ? t('resume') : t('pause')" @click="togglePause(timer.id)">
        <Play v-if="timer.paused" :size="13" /><Pause v-else :size="13" />
      </button>
      <Ring :value="timerLeft / (timer.total / 1000)" :size="22" :stroke="4.5" />
      <button class="mini" :aria-label="t('cancel')" @click="cancelTimer(timer.id)"><X :size="14" /></button>
    </template>

    <!-- screen recording -->
    <template v-else-if="a?.kind === 'record'">
      <span class="rec-dot" />
      <span class="grow label">{{ t('recording') }}</span>
      <span class="tabular value">{{ formatDuration(recording.seconds) }}</span>
      <button class="mini bad" :aria-label="t('stopRecording')" @click="stopRecording"><Square :size="12" fill="currentColor" /></button>
    </template>

    <!-- short system events: caps, layout, copied, power -->
    <template v-else-if="a && a.data?.icon">
      <button class="mascot-hit" :aria-label="t('openChat')" @click="emit('mascot')"><Mascot :size="22" /></button>
      <span class="grow label ellipsis">{{ a.title }}<span v-if="a.detail" class="muted"> · {{ a.detail }}</span></span>
      <span :key="a.createdAt" class="sys-ic" :class="a.state"><component :is="a.data.icon" :size="15" weight="fill" /></span>
    </template>

    <!-- everything else: downloads, files, screenshots, agent, model pulls, greeting -->
    <template v-else-if="a">
      <button class="mascot-hit" :aria-label="t('openChat')" @click="emit('mascot')"><Mascot :size="22" /></button>
      <div class="grow col one" @click="a.kind === 'agent' ? emit('mascot') : emit('body')">
        <span class="label ellipsis">{{ a.title }}<span v-if="a.detail" class="muted"> · {{ a.detail }}</span></span>
      </div>
      <button v-if="a.data?.path && a.state === 'done'" class="mini" :aria-label="t('showInFolder')" @click="openPath"><FolderOpen :size="14" /></button>
      <StatusIcon v-if="a.state !== 'idle' && a.state !== 'live'" :state="a.state === 'progress' ? 'progress' : a.state === 'fail' ? 'fail' : 'done'" :progress="a.progress" :size="20" />
    </template>

    <!-- idle: mascot, then the slots the user picked -->
    <template v-else>
      <button v-if="settings.mascot" class="mascot-hit" :aria-label="t('openChat')" @click="emit('mascot')"><Mascot :size="24" /></button>
      <span v-if="settings.leftSlot !== 'none' && !playing" class="slot hit" @click="emit('body')">
        <SlotView :kind="settings.leftSlot" :now="now" />
      </span>
      <div class="grow idle" @click="emit('body')">
        <template v-if="playing">
          <img v-if="track.art" :src="track.art" class="art" alt="" draggable="false" />
          <span class="ellipsis label">{{ track.title }}</span>
        </template>
        <SlotView v-else-if="settings.centerSlot !== 'none'" :kind="settings.centerSlot" :now="now" main />
      </div>
      <span v-if="devices.call && settings.activities.calls" class="edge-call hit" :title="devices.call" @click="emit('body')">
        <img v-if="callIcon" :src="callIcon" class="call-app" alt="" draggable="false" /><Phone v-else :size="13" weight="fill" /><span class="tabular">{{ pcCallTime }}</span>
      </span>
      <template v-if="settings.activities.privacy">
        <img v-if="privacyIcon" :src="privacyIcon" class="privacy-app hit" alt="" draggable="false" @click="emit('body')" />
        <span v-if="devices.camera" class="privacy cam hit" :title="t('cameraInUse') + (devices.cameraApp ? ' · ' + devices.cameraApp : '')" @click="emit('body')"><Video :size="11" weight="fill" /></span>
        <span v-else-if="devices.mic && !devices.call" class="privacy mic hit" :title="t('micInUse') + (devices.micApp ? ' · ' + devices.micApp : '')" @click="emit('body')"><Mic :size="11" weight="fill" /></span>
      </template>
      <span v-if="playing" class="hit" @click="emit('body')"><Equalizer :playing="track.playing" :color="accent || undefined" :height="14" /></span>
      <span v-else-if="settings.rightSlot !== 'none'" class="slot hit" @click="emit('body')">
        <SlotView :kind="settings.rightSlot" :now="now" />
      </span>
    </template>
  </div>
</template>

<style scoped>
.compact {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 12px 0 8px;
  color: var(--ink);
}
.compact.tall {
  padding: 0 14px 0 12px;
}
.mascot-hit {
  display: grid;
  place-items: center;
  border-radius: 50%;
  flex: none;
}
.col {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 0;
  cursor: default;
}
.title {
  font-weight: 600;
  font-size: 13.5px;
}
.app {
  font-weight: 400;
  color: var(--muted);
  font-size: 12px;
  margin-left: 4px;
}
.sub {
  color: var(--muted);
  font-size: 12.5px;
}
.label {
  font-size: 13px;
  font-weight: 500;
}
.value {
  font-size: 13.5px;
  font-weight: 600;
}
.small {
  font-size: 12.5px;
  color: var(--muted);
}
.weather {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.idle {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  height: 100%;
  cursor: default;
}
.clock {
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.01em;
}
.art {
  width: 22px;
  height: 22px;
  border-radius: 6px;
  object-fit: cover;
  flex: none;
  animation: in var(--t-mid) var(--ease);
}
.round {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  flex: none;
  color: #fff;
  transition: transform var(--t-fast) var(--ease);
}
.round:active {
  transform: scale(0.9);
}
.round.good {
  background: var(--ok);
}
.round.bad {
  background: var(--bad);
}
.ring-anim {
  animation: nudge 1.4s var(--ease) infinite;
}
.mini {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  flex: none;
  background: var(--raised-2);
  transition: background var(--t-fast), transform var(--t-fast) var(--ease);
}
.mini:hover:not(:disabled) {
  background: color-mix(in srgb, var(--ink) 18%, transparent);
}
.mini:active {
  transform: scale(0.9);
}
.mini.bad {
  background: var(--bad);
  color: #fff;
}
.mini.filled {
  background: var(--accent);
  color: var(--on-accent);
}
.pill-btn {
  height: 30px;
  padding: 0 12px;
  border-radius: 15px;
  background: var(--raised-2);
  font-weight: 500;
}
.msg {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
}
.reply {
  display: flex;
  gap: 6px;
  align-items: center;
  animation: in var(--t-mid) var(--ease);
}
.reply .field {
  height: 30px;
  border-radius: 15px;
}
.live-dot,
.rec-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--ok);
  flex: none;
  animation: pulse 1.6s infinite;
}
.rec-dot {
  background: var(--bad);
  margin-left: 6px;
}
.privacy {
  display: grid;
  place-items: center;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--warn);
  color: #000;
  flex: none;
}
.privacy.cam {
  background: var(--ok);
}
.privacy-app {
  width: 16px;
  height: 16px;
  margin-right: -4px;
  flex: none;
}
.call-app {
  width: 14px;
  height: 14px;
  flex: none;
}
.edge-call {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 20px;
  padding: 0 8px 0 6px;
  border-radius: 10px;
  background: var(--ok);
  color: #04150b;
  font-size: 11.5px;
  font-weight: 600;
  flex: none;
}
.wave {
  display: flex;
  align-items: center;
  gap: 3px;
  height: 26px;
}
.wave i {
  width: 3px;
  height: 100%;
  border-radius: 2px;
  background: var(--ink);
  transition: transform 90ms linear;
}
.slot {
  display: inline-flex;
  align-items: center;
  flex: none;
}
.hit {
  cursor: pointer;
}
.sys-ic {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--raised-2);
  flex: none;
  animation: pop 420ms var(--ease);
}
.sys-ic.done {
  background: var(--ok);
  color: #04140a;
}
@keyframes pop {
  0% {
    transform: scale(0.4);
    opacity: 0;
  }
  60% {
    transform: scale(1.12);
    opacity: 1;
  }
}
.shake {
  animation: shake 0.5s var(--ease) infinite;
}
@keyframes in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
}
@keyframes pulse {
  50% {
    opacity: 0.35;
  }
}
@keyframes nudge {
  0%,
  60%,
  100% {
    transform: rotate(0);
  }
  70% {
    transform: rotate(-14deg);
  }
  80% {
    transform: rotate(12deg);
  }
  90% {
    transform: rotate(-8deg);
  }
}
@keyframes shake {
  25% {
    transform: rotate(-6deg);
  }
  75% {
    transform: rotate(6deg);
  }
}
</style>
