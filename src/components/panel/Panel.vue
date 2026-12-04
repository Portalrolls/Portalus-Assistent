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
import { settings } from '../../lib/settings'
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
  <div class="panel" :class="'rail-' + settings.railPos">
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
  flex-direction: column;
}
/* The tab bar follows the railPos setting: bottom (default), top, or a vertical side rail. */
.rail {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: 2px;
  height: 54px;
  flex: none;
  order: 2;
  overflow-y: hidden;
  overflow-x: auto;
  scrollbar-width: none;
  padding: 0 10px;
  border-top: 1px solid var(--line);
}
.rail-top .rail {
  order: 0;
  border-top: 0;
  border-bottom: 1px solid var(--line);
}
.rail-left,
.rail-right {
  flex-direction: row;
}
.rail-left .rail,
.rail-right .rail {
  flex-direction: column;
  justify-content: flex-start;
  width: 54px;
  height: auto;
  padding: 8px 0;
  overflow-x: hidden;
  overflow-y: auto;
}
.rail-left .rail {
  order: 0;
  border-top: 0;
  border-right: 1px solid var(--line);
}
.rail-right .rail {
  order: 2;
  border-top: 0;
  border-left: 1px solid var(--line);
}
.rail-left .tab,
.rail-right .tab {
  flex-direction: column;
  gap: 3px;
  height: auto;
  padding: 6px 0;
  width: 100%;
}
/* A narrow side rail has no room for captions; the active tab reads by its accent icon. */
.rail-left .tab-cap,
.rail-right .tab-cap {
  display: none;
}
.rail-left .me,
.rail-right .me {
  margin: 0 0 8px;
}
.tab {
  display: flex;
  flex-direction: row;
  align-items: center;
  flex: none;
  gap: 7px;
  height: 100%;
  padding: 0 11px;
  border-radius: 10px;
  color: var(--muted);
  transition: color var(--t-fast), background var(--t-fast);
}
.tab-ico {
  display: grid;
  place-items: center;
  width: 34px;
  height: 26px;
  border-radius: 13px;
  transition: background var(--t-fast);
}
.tab-cap {
  max-width: 0;
  overflow: hidden;
  opacity: 0;
  font-size: 11.5px;
  white-space: nowrap;
  transition: max-width var(--t-mid) var(--ease), opacity var(--t-mid) var(--ease);
}
/* Caption on the active tab only: seven labelled tabs do not fit the 700px island. */
.tab.on .tab-cap {
  max-width: 110px;
  opacity: 1;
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
  margin-right: 10px;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  flex: none;
}
.body {
  flex: 1;
  min-width: 0;
  min-height: 0;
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
/* Phone: the panel body is narrow, so the bottom bar folds down to bare icons. The desktop
   window is wider, so Windows keeps the captions. */
@media (max-width: 560px) {
  .rail {
    height: 50px;
    padding: 0 8px;
  }
  .rail-left .rail,
  .rail-right .rail {
    width: 50px;
    padding: 6px 0;
  }
  .tab {
    padding: 0 8px;
  }
  .tab-cap {
    display: none;
  }
  .me {
    margin-right: 4px;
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
