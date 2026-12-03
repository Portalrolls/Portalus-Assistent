<script setup lang="ts">
// Task manager: CPU, GPU, RAM, network graphs plus processes and windows.
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { X, ArrowUpRight, RefreshCw } from '../../lib/icons'
import Sparkline from '../ui/Sparkline.vue'
import Segmented from '../ui/Segmented.vue'
import IconButton from '../ui/IconButton.vue'
import AppIcon from '../ui/AppIcon.vue'
import { appInfo, loadAppInfo } from '../../lib/appIcons'
import { sys, useStats } from '../../lib/system'
import { call, tryCall } from '../../lib/bridge'
import { t, formatBytes } from '../../lib/i18n'
import { pushActivity } from '../../lib/activity'

interface Proc {
  pid: number
  name: string
  cpu: number
  memory: number
  path?: string
}
interface Win {
  hwnd: number
  title: string
  process: string
  path?: string
}

const list = ref<'proc' | 'win'>('proc')
const procs = ref<Proc[]>([])
const wins = ref<Win[]>([])
const sort = ref<'memory' | 'cpu'>('memory')
let stop = () => {}
let timer = 0

async function refresh() {
  if (list.value === 'proc') procs.value = (await tryCall<Proc[]>('sys_processes')) || []
  else wins.value = (await tryCall<Win[]>('sys_windows')) || []
  loadAppInfo((list.value === 'proc' ? procs.value : wins.value).map((x) => x.path || ''))
}
onMounted(() => {
  stop = useStats()
  refresh()
  timer = window.setInterval(refresh, 3000)
})
onUnmounted(() => {
  stop()
  clearInterval(timer)
})

const sorted = computed(() => [...procs.value].sort((a, b) => (sort.value === 'cpu' ? b.cpu - a.cpu : b.memory - a.memory)).slice(0, 40))
const ramPct = computed(() => (sys.now ? (sys.now.ram_used / sys.now.ram_total) * 100 : 0))

const bare = (n: string) => n.replace(/\.exe$/i, '')
/** "Google Chrome" instead of "chrome" when the exe says so. */
const label = (p: Proc) => (p.path && appInfo.get(p.path)?.name) || bare(p.name)

async function kill(p: Proc) {
  const ok = await call<boolean>('sys_kill', { name: p.name }).catch(() => false)
  pushActivity({ kind: 'info', state: ok ? 'done' : 'fail', title: ok ? t('closedApp') : t('cantClose'), detail: p.name })
  refresh()
}
async function focus(w: Win) {
  await call('sys_focus_window', { hwnd: w.hwnd }).catch(() => {})
}
</script>

<template>
  <div class="system">
    <div class="graphs">
      <div class="tile g">
        <div class="g-head"><span>{{ t('cpu') }}</span><b class="tabular">{{ sys.now ? Math.round(sys.now.cpu) : '–' }}%</b></div>
        <Sparkline :values="sys.cpu" :max="100" :height="40" />
        <div class="g-sub muted">{{ sys.now?.cores || '–' }} {{ t('threads') }}</div>
      </div>
      <div class="tile g">
        <div class="g-head"><span>{{ t('gpu') }}</span><b class="tabular">{{ sys.now?.gpu != null ? Math.round(sys.now.gpu) + '%' : '–' }}</b></div>
        <Sparkline :values="sys.gpu" :max="100" :height="40" />
        <div class="g-sub muted">{{ sys.now?.gpu == null ? t('gpuUnavailable') : t('gpu3d') }}</div>
      </div>
      <div class="tile g">
        <div class="g-head"><span>{{ t('ram') }}</span><b class="tabular">{{ Math.round(ramPct) }}%</b></div>
        <Sparkline :values="sys.ram" :max="100" :height="40" />
        <div class="g-sub muted tabular">{{ sys.now ? `${formatBytes(sys.now.ram_used)} / ${formatBytes(sys.now.ram_total)}` : '–' }}</div>
      </div>
      <div class="tile g">
        <div class="g-head"><span>{{ t('network') }}</span><b class="tabular">{{ sys.now ? formatBytes(sys.now.net_down) + '/s' : '–' }}</b></div>
        <Sparkline :values="sys.net" :height="40" />
        <div class="g-sub muted tabular">↑ {{ sys.now ? formatBytes(sys.now.net_up) + '/s' : '–' }}</div>
      </div>
    </div>
    <div class="list-head">
      <Segmented v-model="list" :options="[{ value: 'proc', label: t('processes') }, { value: 'win', label: t('windows') }]" @update:model-value="refresh" />
      <div class="grow" />
      <Segmented v-if="list === 'proc'" v-model="sort" :options="[{ value: 'memory', label: t('byMemory') }, { value: 'cpu', label: t('byCpu') }]" />
      <IconButton :icon="RefreshCw" :label="t('refresh')" :size="30" @click="refresh" />
    </div>
    <div class="list">
      <template v-if="list === 'proc'">
        <div v-for="p in sorted" :key="p.name" class="item">
          <AppIcon :path="p.path" :name="p.name" />
          <span class="grow col">
            <span class="ellipsis">{{ label(p) }}</span>
            <span v-if="label(p) !== bare(p.name)" class="faint small ellipsis">{{ bare(p.name) }}</span>
          </span>
          <span class="tabular muted num">{{ p.cpu.toFixed(1) }}%</span>
          <span class="tabular num">{{ formatBytes(p.memory) }}</span>
          <IconButton :icon="X" :label="t('endTask')" :size="26" @click="kill(p)" />
        </div>
      </template>
      <template v-else>
        <div v-for="w in wins" :key="w.hwnd" class="item">
          <AppIcon :path="w.path" :name="w.process || w.title" />
          <span class="grow ellipsis">{{ w.title }}</span>
          <span class="muted ellipsis proc">{{ w.process }}</span>
          <IconButton :icon="ArrowUpRight" :label="t('switchTo')" :size="26" @click="focus(w)" />
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.system {
  display: flex;
  flex-direction: column;
  gap: 10px;
  height: 100%;
  min-height: 0;
}
.graphs {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
}
.g {
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.g-head {
  display: flex;
  justify-content: space-between;
  font-size: 12.5px;
}
.g-head b {
  font-weight: 600;
}
.g-sub {
  font-size: 11px;
}
.list-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
}
.item {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 40px;
  padding: 3px 4px 3px 8px;
  border-radius: 10px;
}
.item .col {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.25;
}
.item:hover {
  background: var(--raised);
}
.num {
  width: 64px;
  text-align: right;
  font-size: 12.5px;
}
.proc {
  max-width: 140px;
  font-size: 12px;
}
</style>
