<script setup lang="ts">
// Phone app: the exact island experience as on Windows. The pill floats at the top and morphs
// into the panel, chat and player; below it an ambient stage - clock, weather and, on Android,
// a permission sheet. Nothing else: no tab bar, no duplicate views.
import { ref, computed, onMounted, onUnmounted, markRaw } from 'vue'
import { ShieldCheck, ChevronDown, Layers, Accessibility, Bell, Mic, Check } from '../lib/icons'
import Island from './island/Island.vue'
import Toggle from './ui/Toggle.vue'
import { platform, native } from '../lib/bridge'
import { settings } from '../lib/settings'
import { t, locale } from '../lib/i18n'
import { mode, collapse } from '../lib/ui'
import { weather, weatherIcon, weatherText, refreshWeather } from '../lib/weather'

const PERMS = ['overlay', 'accessibility', 'notifications', 'microphone'] as const
const perms = ref<Record<string, any>>({})
const sheetOpen = ref(false)
const allOk = computed(() => PERMS.every((k) => !!perms.value[k]))
const missing = computed(() => PERMS.filter((k) => !perms.value[k]).length)

async function refresh() {
  if (platform() !== 'android') return
  perms.value = await native<Record<string, any>>('status').catch(() => ({}))
  settings.overlay = !!perms.value.overlayEnabled
  // Unfold the sheet by itself while something is still denied.
  sheetOpen.value = !allOk.value
}
function onVisible() {
  if (document.visibilityState === 'visible') refresh()
}
onMounted(() => {
  refresh()
  native('askPermissions').catch(() => {})
  document.addEventListener('visibilitychange', onVisible)
})
onUnmounted(() => document.removeEventListener('visibilitychange', onVisible))

async function setOverlay(v: boolean) {
  const r = await native<{ ok: boolean; needsPermission?: boolean }>('setOverlay', { enabled: v }).catch(() => ({ ok: false }) as { ok: boolean; needsPermission?: boolean })
  if (r.needsPermission) await native('openSettings', { kind: 'overlay' })
  refresh()
}
async function setStartup(v: boolean) {
  settings.autostart = v
  await native('setStartup', { enabled: v }).catch(() => {})
  refresh()
}
const steps = computed(() => [
  { kind: 'overlay', icon: markRaw(Layers), label: t('permOverlay'), ok: !!perms.value.overlay },
  { kind: 'accessibility', icon: markRaw(Accessibility), label: t('permAccessibility'), ok: !!perms.value.accessibility },
  { kind: 'notifications', icon: markRaw(Bell), label: t('permNotifications'), ok: !!perms.value.notifications },
  { kind: 'app', icon: markRaw(Mic), label: t('permMicrophone'), ok: !!perms.value.microphone },
])

// Tapping the backdrop folds the island back, like clicking the desktop on Windows.
function stage() {
  if (mode.value !== 'compact') collapse()
}

// Ambient clock under the island.
const now = ref(new Date())
let tick = 0
onMounted(() => {
  tick = window.setInterval(() => (now.value = new Date()), 1000)
  refreshWeather()
})
onUnmounted(() => clearInterval(tick))
const hm = computed(() => now.value.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }))
const date = computed(() => now.value.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' }))
</script>

<template>
  <div class="mobile">
    <header class="top">
      <Island embedded @click.self="stage" />
    </header>

    <main class="stage" @click.self="stage">
      <section class="ambient" @click.self="stage">
        <div class="big tabular">{{ hm }}</div>
        <div class="date">{{ date }}</div>
        <div v-if="weather.ready" class="wrow">
          <component :is="weatherIcon(weather.code)" :size="26" weight="fill" />
          <span class="temp tabular">{{ weather.temp }}°</span>
          <span class="muted small ellipsis">{{ weatherText(weather.code, settings.lang) }}<template v-if="weather.place"> · {{ weather.place }}</template></span>
        </div>
        <p class="hint muted small">{{ t('tapIsland') }}</p>
      </section>

      <section v-if="platform() === 'android'" class="sheet" :class="{ open: sheetOpen }">
        <button class="head" @click="sheetOpen = !sheetOpen">
          <span class="badge" :class="{ ok: allOk }"><ShieldCheck :size="14" weight="fill" /></span>
          <span class="grow strong">{{ allOk ? t('allGranted') : t('permTitle') }}</span>
          <span v-if="missing" class="muted small tabular">{{ missing }}</span>
          <ChevronDown class="chev" :size="15" />
        </button>
        <div v-if="sheetOpen" class="in">
          <Toggle :model-value="settings.overlay" :label="t('overlay')" :hint="t('overlayHint')" @update:model-value="setOverlay" />
          <Toggle :model-value="settings.autostart" :label="t('autostart')" :hint="t('autostartHintPhone')" @update:model-value="setStartup" />
          <div class="perms">
            <button v-for="s in steps" :key="s.kind" class="perm" :class="{ ok: s.ok }" @click="native('openSettings', { kind: s.kind }).then(refresh)">
              <component :is="s.icon" :size="16" />
              <span class="grow">{{ s.label }}</span>
              <Check v-if="s.ok" :size="15" />
              <span v-else class="muted small">{{ t('allow') }}</span>
            </button>
          </div>
        </div>
      </section>

      <p v-else class="sheet ios muted small">{{ t('iosLimits') }}</p>
    </main>
  </div>
</template>

<style scoped>
.mobile {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  background: var(--page);
  padding-top: env(safe-area-inset-top);
}
.top {
  position: relative;
  height: 56px;
  flex: none;
}
/* The island lives here out of the flow: the pill sits in the header, the expanded sheet
   grows over the stage instead of pushing it around. */
.top :deep(.island-wrap) {
  position: absolute;
  top: 9px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 5;
}
/* Views inside the morphing island: single column on a narrow phone. */
.mobile :deep(.home) {
  grid-template-columns: 1fr;
}
.mobile :deep(.home .actions),
.mobile :deep(.home .cal) {
  grid-column: auto;
  grid-row: auto;
}
.mobile :deep(.tools) {
  grid-template-columns: 1fr;
}
.mobile :deep(.providers) {
  grid-template-columns: repeat(2, 1fr);
}
.stage {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 0 16px calc(env(safe-area-inset-bottom) + 16px);
}
.ambient {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  animation: rise 480ms var(--ease);
}
.big {
  font-family: var(--font-display);
  font-size: 62px;
  font-weight: 600;
  line-height: 1.05;
  letter-spacing: -0.02em;
}
.date {
  color: var(--muted);
  font-size: 15px;
  text-transform: capitalize;
}
.wrow {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 14px;
  max-width: 100%;
}
.temp {
  font-size: 20px;
  font-weight: 600;
}
.small {
  font-size: 12.5px;
}
.hint {
  margin: 18px 0 0;
  font-size: 12px;
  color: var(--faint);
}
.sheet {
  flex: none;
  border-radius: 18px;
  background: var(--raised);
  box-shadow: var(--control-shadow);
  overflow: hidden;
  animation: rise 480ms var(--ease);
}
.sheet.ios {
  padding: 12px 14px;
}
.head {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 12px 14px;
  text-align: left;
}
.badge {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: var(--warn);
  color: #1c1200;
  flex: none;
}
.badge.ok {
  background: var(--ok);
  color: #04150b;
}
.strong {
  font-weight: 600;
}
.chev {
  color: var(--muted);
  transition: transform var(--t-mid) var(--ease);
}
.sheet.open .chev {
  transform: rotate(180deg);
}
.in {
  display: flex;
  flex-direction: column;
  padding: 2px 14px 10px;
}
.perms {
  display: flex;
  flex-direction: column;
  margin-top: 4px;
}
.perm {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 42px;
  border-top: 1px solid var(--line);
  text-align: left;
}
.perm.ok {
  color: var(--muted);
}
.perm.ok svg:last-child {
  color: var(--ok);
}
@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
}
[data-motion='reduced'] .ambient,
[data-motion='reduced'] .sheet {
  animation: none;
}
</style>
