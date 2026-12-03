<script setup lang="ts">
// Phone app: live island preview on top, four tabs below. On Android the real island is a native overlay.
import { ref, onMounted, onUnmounted, computed, markRaw } from 'vue'
import { House, MessageSquare, Smartphone, Settings as Cog, Layers, Accessibility, Bell, Mic, Check } from '../lib/icons'
import Island from './island/Island.vue'
import Home from './views/Home.vue'
import Chat from './views/Chat.vue'
import Devices from './views/Devices.vue'
import Settings from './views/Settings.vue'
import Models from './views/Models.vue'
import Toggle from './ui/Toggle.vue'
import Segmented from './ui/Segmented.vue'
import { platform, native } from '../lib/bridge'
import { settings } from '../lib/settings'
import { t } from '../lib/i18n'
import { mode, collapse } from '../lib/ui'

type MTab = 'home' | 'chat' | 'devices' | 'settings'
const tab = ref<MTab>('home')
const settingsPage = ref<'app' | 'models'>('app')
const tabs = computed(() =>
  [
    { id: 'home', icon: House, label: t('tabHome') },
    { id: 'chat', icon: MessageSquare, label: t('tabChat') },
    { id: 'devices', icon: Smartphone, label: t('tabDevices') },
    { id: 'settings', icon: Cog, label: t('tabSettings') },
  ].map((x) => ({ ...x, icon: markRaw(x.icon) })) as { id: MTab; icon: any; label: string }[],
)

const perms = ref<Record<string, any>>({})
async function refresh() {
  if (platform() !== 'android') return
  perms.value = await native<Record<string, any>>('status').catch(() => ({}))
  settings.overlay = !!perms.value.overlayEnabled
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
function preview() {
  if (mode.value !== 'compact') collapse()
}
</script>

<template>
  <div class="mobile">
    <header class="top">
      <Island embedded @click.self="preview" />
    </header>

    <main class="page">
      <template v-if="tab === 'home'">
        <section v-if="platform() === 'android'" class="tile overlay">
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
        </section>
        <section v-else class="tile overlay">
          <p class="muted small">{{ t('iosLimits') }}</p>
        </section>
        <Home class="home" />
      </template>
      <Chat v-else-if="tab === 'chat'" class="chat" />
      <Devices v-else-if="tab === 'devices'" />
      <template v-else>
        <Segmented v-model="settingsPage" class="sp" :options="[{ value: 'app', label: t('tabSettings') }, { value: 'models', label: t('tabModels') }]" />
        <Settings v-if="settingsPage === 'app'" />
        <Models v-else />
      </template>
    </main>

    <nav class="tabs">
      <button v-for="x in tabs" :key="x.id" :class="{ on: tab === x.id }" @click="tab = x.id">
        <component :is="x.icon" :size="21" :weight="tab === x.id ? 'fill' : 'regular'" />
        <span>{{ x.label }}</span>
      </button>
    </nav>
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
  display: flex;
  justify-content: center;
  padding: 10px 0 12px;
  min-height: 64px;
}
.top :deep(.island.m-panel) {
  display: none;
}
.page {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 0 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.page :deep(.home),
.page :deep(.tools) {
  grid-template-columns: 1fr;
}
.page :deep(.home .actions),
.page :deep(.home .cal) {
  grid-column: auto;
  grid-row: auto;
}
.page :deep(.providers) {
  grid-template-columns: repeat(2, 1fr);
}
.chat {
  flex: 1;
  min-height: 0;
}
.overlay {
  padding: 8px 14px 12px;
}
.perms {
  display: flex;
  flex-direction: column;
  margin-top: 6px;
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
.small {
  font-size: 12px;
}
.sp {
  flex: none;
}
.tabs {
  display: flex;
  border-top: 1px solid var(--line);
  padding-bottom: env(safe-area-inset-bottom);
  background: var(--page);
}
.tabs button {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 8px 0 6px;
  font-size: 11px;
  color: var(--faint);
  transition: color var(--t-fast);
}
.tabs button.on {
  color: var(--ink);
}
</style>
