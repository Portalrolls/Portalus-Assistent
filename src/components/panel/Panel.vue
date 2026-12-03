<script setup lang="ts">
// The expanded island: a rail of icons on the left, one view on the right.
import { computed, markRaw } from 'vue'
import { House, MessageSquare, Activity, Timer, Sparkles, Smartphone, Settings as Cog, Pin, PinOff, X } from '@lucide/vue'
import IconButton from '../ui/IconButton.vue'
import Mascot from '../island/Mascot.vue'
import Home from '../views/Home.vue'
import Chat from '../views/Chat.vue'
import System from '../views/System.vue'
import Tools from '../views/Tools.vue'
import Models from '../views/Models.vue'
import Devices from '../views/Devices.vue'
import Settings from '../views/Settings.vue'
import { tab, pinned, collapse, open, type Tab } from '../../lib/ui'
import { t } from '../../lib/i18n'

const tabs = computed(() =>
  [
    { id: 'home', icon: House, label: t('tabHome') },
    { id: 'chat', icon: MessageSquare, label: t('tabChat') },
    { id: 'system', icon: Activity, label: t('tabSystem') },
    { id: 'tools', icon: Timer, label: t('tabTools') },
    { id: 'models', icon: Sparkles, label: t('tabModels') },
    { id: 'devices', icon: Smartphone, label: t('tabDevices') },
    { id: 'settings', icon: Cog, label: t('tabSettings') },
  ].map((x) => ({ ...x, icon: markRaw(x.icon) })) as { id: Tab; icon: any; label: string }[],
)
const views = { home: Home, chat: Chat, system: System, tools: Tools, models: Models, devices: Devices, settings: Settings }
</script>

<template>
  <div class="panel">
    <nav class="rail">
      <button class="me" :aria-label="t('openChat')" @click="open('chat')"><Mascot :size="28" /></button>
      <IconButton v-for="x in tabs" :key="x.id" :icon="x.icon" :label="x.label" :size="36" :active="tab === x.id" tip="right" @click="tab = x.id" />
      <div class="grow" />
      <IconButton :icon="pinned ? PinOff : Pin" :label="pinned ? t('unpin') : t('pin')" :size="32" tip="right" :active="pinned" @click="pinned = !pinned" />
      <IconButton :icon="X" :label="t('close')" :size="32" tip="right" @click="collapse" />
    </nav>
    <main class="body">
      <div class="head">
        <h2>{{ tabs.find((x) => x.id === tab)?.label }}</h2>
      </div>
      <Transition name="swap" mode="out-in">
        <KeepAlive :include="['Chat']">
          <component :is="views[tab]" :key="tab" class="view" :class="{ fill: tab === 'chat' || tab === 'system' }" />
        </KeepAlive>
      </Transition>
    </main>
  </div>
</template>

<style scoped>
.panel {
  position: absolute;
  inset: 0;
  display: flex;
}
.rail {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  width: 56px;
  padding: 12px 0;
  border-right: 1px solid var(--line);
}
.me {
  margin-bottom: 8px;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
}
.body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  padding: 12px 16px 14px;
}
.head h2 {
  margin: 2px 0 10px;
  font-size: 16px;
  font-weight: 600;
}
.view {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  margin-right: -8px;
  padding-right: 8px;
}
.view.fill {
  overflow: hidden;
}
.swap-enter-active,
.swap-leave-active {
  transition: opacity 140ms var(--ease), transform 140ms var(--ease);
}
.swap-enter-from {
  opacity: 0;
  transform: translateY(6px);
}
.swap-leave-to {
  opacity: 0;
}
</style>
