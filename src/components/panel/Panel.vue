<script setup lang="ts">
// The expanded island: a rail of icons on the left, one view on the right.
import { computed, markRaw, watch } from 'vue'
import { House, MessageSquare, Activity, Timer, Sparkles, Smartphone, Settings as Cog, Pin, PinOff, Sliders, X } from '../../lib/icons'
import IconButton from '../ui/IconButton.vue'
import Mascot from '../island/Mascot.vue'
import Home from '../views/Home.vue'
import Chat from '../views/Chat.vue'
import System from '../views/System.vue'
import Tools from '../views/Tools.vue'
import Models from '../views/Models.vue'
import Devices from '../views/Devices.vue'
import Settings from '../views/Settings.vue'
import { tab, pinned, collapse, open, customizing, type Tab } from '../../lib/ui'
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
// Only pages made of cards can be rearranged; leaving the page drops the mode.
watch(tab, () => (customizing.value = false))
</script>

<template>
  <div class="panel">
    <nav class="rail">
      <button class="me" :aria-label="t('openChat')" @click="open('chat')"><Mascot :size="28" /></button>
      <button v-for="x in tabs" :key="x.id" class="tab" :class="{ on: tab === x.id }" :aria-label="x.label" :aria-current="tab === x.id ? 'page' : undefined" @click="tab = x.id">
        <span class="tab-ico"><component :is="x.icon" :size="20" :weight="tab === x.id ? 'fill' : 'regular'" /></span>
        <span class="tab-cap">{{ x.label }}</span>
      </button>
    </nav>
    <main class="body">
      <div class="head">
        <h2>{{ tabs.find((x) => x.id === tab)?.label }}</h2>
        <IconButton
          v-if="tab === 'home' || tab === 'system'"
          :icon="Sliders"
          :label="t('customize')"
          :size="30"
          :active="customizing"
          @click="customizing = !customizing"
        />
        <IconButton :icon="pinned ? PinOff : Pin" :label="pinned ? t('unpin') : t('pin')" :size="30" :active="pinned" @click="pinned = !pinned" />
        <IconButton :icon="X" :label="t('close')" :size="30" @click="collapse" />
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
  gap: 2px;
  width: 68px;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-width: none;
  padding: 12px 0;
  border-right: 1px solid var(--line);
}
.tab {
  display: flex;
  flex-direction: column;
  align-items: center;
  flex: none;
  gap: 2px;
  width: 60px;
  padding: 4px 0 3px;
  border-radius: 10px;
  color: var(--muted);
  transition: color var(--t-fast), background var(--t-fast);
}
.tab-ico {
  display: grid;
  place-items: center;
  width: 40px;
  height: 24px;
  border-radius: 12px;
  transition: background var(--t-fast);
}
.tab-cap {
  max-width: 58px;
  overflow: hidden;
  font-size: 10px;
  line-height: 12px;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.tab:hover {
  color: var(--ink);
}
.tab:hover .tab-ico {
  background: var(--raised);
}
.tab.on {
  color: var(--ink);
}
.tab.on .tab-ico {
  background: var(--raised-2);
  color: var(--accent);
}
.tab:active .tab-ico {
  transform: scale(0.94);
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
.head {
  display: flex;
  align-items: center;
  gap: 2px;
  margin: -2px -6px 8px 0;
}
.head h2 {
  flex: 1;
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}
.view {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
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
/* Phone: the panel body is narrow, so the rail folds down to bare icons. The desktop window is
   always wider than this, so Windows keeps the full rail with captions. */
@media (max-width: 560px) {
  .rail {
    width: 52px;
    padding: 10px 0;
  }
  .tab {
    width: 44px;
  }
  .tab-cap {
    display: none;
  }
  .me {
    margin-bottom: 6px;
    width: 32px;
    height: 32px;
  }
  .body {
    padding: 10px 12px 12px;
  }
  .head h2 {
    font-size: 15px;
  }
}
</style>
