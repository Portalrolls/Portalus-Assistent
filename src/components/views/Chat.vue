<script setup lang="ts">
// Conversation with Portalus: plan, tool steps, streamed text, images, composer with "+" menu.
import { ref, computed, nextTick, watch, onMounted, onUnmounted, onActivated } from 'vue'
import { Plus, ArrowUp, Square, Mic, Paperclip, Monitor, Bell, AudioLines, X, Trash2, Maximize2, Minimize2, Check, Copy, ChevronDown, Terminal, FileCode, Folder } from '../../lib/icons'
import IconButton from '../ui/IconButton.vue'
import StatusIcon from '../ui/StatusIcon.vue'
import Mascot from '../island/Mascot.vue'
import ImageGrid from './ImageGrid.vue'
import { conversation, busy, ask, introduce, stop, clearConversation, voiceReplies, type Item } from '../../lib/ai/agent'
import { md } from '../../lib/markdown'
import { t } from '../../lib/i18n'
import { provider, settings } from '../../lib/settings'
import { activities } from '../../lib/activity'
import { listenOnce, listening, startCall, callActive } from '../../lib/voice'
import { call, isWindows, openUrl } from '../../lib/bridge'
import { typing, open, mode, collapse } from '../../lib/ui'
import { react } from '../../lib/mascot'
import { codeAvailable, pickProject } from '../../lib/ai/code'
import { favicon } from '../../lib/ai/more'

const copiedHex = ref('')
async function copyHex(hex: string) {
  try {
    await navigator.clipboard.writeText(hex)
  } catch {
    await call('clip_set', { text: hex }).catch(() => {})
  }
  copiedHex.value = hex
  setTimeout(() => copiedHex.value === hex && (copiedHex.value = ''), 1200)
}

const props = defineProps<{ compact?: boolean }>()
const text = ref('')
const menu = ref(false)
const attachments = ref<NonNullable<Item['attachments']>>([])
const list = ref<HTMLElement>()
const input = ref<HTMLTextAreaElement>()
const fileInput = ref<HTMLInputElement>()
const copied = ref<string | null>(null)
const atBottom = ref(true)
const openSteps = ref(new Set<string>())
function toggle(id: string) {
  const n = new Set(openSteps.value)
  n.has(id) ? n.delete(id) : n.add(id)
  openSteps.value = n
}
const projectName = computed(() => settings.workspace.split(/[\\/]/).filter(Boolean).pop() || settings.workspace)
async function chooseProject() {
  const dir = await pickProject()
  if (dir) settings.workspace = dir
}

const items = computed(() => (props.compact ? conversation.slice(-12) : conversation))
const p = computed(() => provider())
const needName = computed(() => !settings.userName && !conversation.length)

function scrollDown(force = false) {
  nextTick(() => {
    const el = list.value
    if (el && (force || atBottom.value)) el.scrollTop = el.scrollHeight
  })
}
watch(() => conversation.map((i) => i.text.length + (i.approval ? 1 : 0) + (i.steps?.length || 0) + (i.images?.length || 0) + (i.plan?.length || 0)).join(), () => scrollDown(true))
// Reopening the chat (mini window, panel tab, island) always lands on the newest message.
watch(mode, (m) => {
  if (m === 'chat' || m === 'panel') scrollDown(true)
})
onActivated(() => scrollDown(true))
const plusWrap = ref<HTMLElement>()
function outside(e: PointerEvent) {
  if (menu.value && plusWrap.value && !plusWrap.value.contains(e.target as Node)) menu.value = false
}
onMounted(() => {
  scrollDown(true)
  input.value?.focus()
  document.addEventListener('pointerdown', outside)
})
onUnmounted(() => document.removeEventListener('pointerdown', outside))

function onScroll() {
  const el = list.value!
  atBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < 40
}

async function send() {
  const value = text.value.trim()
  if ((!value && !attachments.value.length) || busy.value) return
  const att = attachments.value.length ? [...attachments.value] : undefined
  text.value = ''
  attachments.value = []
  autosize()
  scrollDown(true)
  if (needName.value && !att) await introduce(value)
  else await ask(value, { attachments: att, voice: false })
}

function autosize() {
  nextTick(() => {
    const el = input.value
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 120) + 'px'
  })
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    send()
  }
  if (e.key === 'Escape') {
    if (busy.value) stop()
    else collapse()
  }
}

async function dictate() {
  menu.value = false
  const heard = await listenOnce()
  if (heard) {
    text.value = (text.value ? text.value + ' ' : '') + heard
    autosize()
    input.value?.focus()
  }
}

function voiceCall() {
  menu.value = false
  voiceReplies.value = true
  collapse()
  startCall(async (said) => {
    await ask(said, { voice: true })
  }).finally(() => (voiceReplies.value = false))
}

function pickFile() {
  menu.value = false
  fileInput.value?.click()
}

const TEXT_EXT = /\.(txt|md|json|csv|log|js|ts|vue|py|rs|kt|java|c|cpp|h|cs|go|html|css|xml|yml|yaml|toml|ini|sql|sh|bat|ps1)$/i
async function onFiles(e: Event) {
  const files = [...((e.target as HTMLInputElement).files || [])]
  for (const f of files.slice(0, 4)) await addFile(f)
  ;(e.target as HTMLInputElement).value = ''
}
async function addFile(f: File) {
  if (f.type.startsWith('image/')) {
    const dataUrl = await new Promise<string>((res) => {
      const fr = new FileReader()
      fr.onload = () => res(String(fr.result))
      fr.readAsDataURL(f)
    })
    attachments.value.push({ name: f.name, dataUrl, kind: 'image' })
  } else if (TEXT_EXT.test(f.name) || f.type.startsWith('text/')) {
    attachments.value.push({ name: f.name, dataUrl: (await f.text()).slice(0, 40000), kind: 'text' })
  } else {
    attachments.value.push({ name: f.name, dataUrl: `(binary file, ${f.size} bytes, type ${f.type || 'unknown'})`, kind: 'text' })
  }
  react('surprised', 700)
}
function onDrop(e: DragEvent) {
  const files = [...(e.dataTransfer?.files || [])]
  files.slice(0, 4).forEach(addFile)
}
function onPaste(e: ClipboardEvent) {
  const files = [...(e.clipboardData?.files || [])]
  if (files.length) {
    e.preventDefault()
    files.slice(0, 4).forEach(addFile)
  }
}

async function attachScreen() {
  menu.value = false
  const s = await call<{ preview: string }>('screenshot', { save: false, hide: true }).catch(() => null)
  if (s) attachments.value.push({ name: t('screen'), dataUrl: s.preview, kind: 'image' })
}

function attachNotifications() {
  menu.value = false
  const recent = activities.filter((a) => a.kind === 'message' || a.kind === 'info' || a.kind === 'call')
  const body = recent.length ? recent.map((a) => `- ${a.title}: ${a.detail || ''}`).join('\n') : t('noNotifications')
  attachments.value.push({ name: t('notifications'), dataUrl: body, kind: 'text' })
}

async function copy(item: Item) {
  await navigator.clipboard.writeText(item.text).catch(() => {})
  copied.value = item.id
  setTimeout(() => copied.value === item.id && (copied.value = null), 1400)
}

function onLink(e: MouseEvent) {
  const pre = (e.target as HTMLElement).closest('.code-copy')?.parentElement
  if (pre) {
    navigator.clipboard?.writeText(pre.querySelector('code')?.textContent || '')
    pre.classList.add('copied')
    setTimeout(() => pre.classList.remove('copied'), 1200)
    return
  }
  const a = (e.target as HTMLElement).closest('a[data-ext]') as HTMLAnchorElement | null
  if (a) {
    e.preventDefault()
    openUrl(a.href)
  }
}

function focusIn() {
  typing.value = true
}
function focusOut() {
  typing.value = false
}
defineExpose({ focus: () => input.value?.focus() })
</script>

<template>
  <div class="chat" :class="{ compact }" @dragover.prevent @drop.prevent="onDrop">
    <header v-if="compact" class="head">
      <Mascot :size="26" />
      <div class="grow">
        <div class="name">Portalus</div>
        <div class="model ellipsis">{{ p.name }} · {{ p.model }}</div>
      </div>
      <IconButton :icon="Trash2" :label="t('newChat')" :size="30" :disabled="!conversation.length" @click="clearConversation" />
      <IconButton :icon="Maximize2" :label="t('openFull')" :size="30" @click="open('panel', 'chat')" />
      <IconButton :icon="X" :label="t('close')" :size="30" @click="collapse" />
    </header>
    <header v-else class="head full">
      <div class="grow">
        <div class="model ellipsis">{{ p.name }} · {{ p.model }}</div>
      </div>
      <button v-if="codeAvailable()" class="project" :title="settings.workspace || t('chooseFolder')" @click="chooseProject">
        <Folder :size="14" weight="fill" />
        <span class="ellipsis">{{ settings.workspace ? projectName : t('noProject') }}</span>
      </button>
      <IconButton :icon="Trash2" :label="t('newChat')" :size="30" :disabled="!conversation.length" @click="clearConversation" />
      <IconButton v-if="isWindows() && mode === 'panel'" :icon="Minimize2" :label="t('miniChat')" :size="30" @click="open('chat')" />
    </header>

    <div ref="list" class="list" @scroll="onScroll" @click="onLink">
      <div v-if="!conversation.length" class="empty">
        <Mascot :size="48" />
        <template v-if="!settings.userName">
          <p class="hello">{{ t('meetTitle') }}</p>
          <p>{{ t('meetAsk') }}</p>
        </template>
        <template v-else>
          <p class="hello">{{ t('helloName', { name: settings.userName }) }}</p>
          <p>{{ t('chatHello') }}</p>
        </template>
        <div v-if="settings.userName" class="chips">
          <button v-for="s in [t('ex1'), t('ex2'), t('ex3'), t('ex4')]" :key="s" class="chip" @click="text = s; send()">{{ s }}</button>
        </div>
      </div>
      <template v-for="item in items" :key="item.id">
        <div v-if="item.role === 'user'" class="msg user">
          <div v-if="item.attachments?.length" class="atts">
            <template v-for="a in item.attachments" :key="a.name">
              <img v-if="a.kind === 'image' && a.dataUrl" :src="a.dataUrl" class="thumb" alt="" />
              <span v-else class="att"><Paperclip :size="12" />{{ a.name }}</span>
            </template>
          </div>
          <div v-if="item.text" class="bubble">{{ item.text }}</div>
        </div>
        <div v-else class="msg bot">
          <div v-if="item.plan?.length" class="plan">
            <div class="plan-title">{{ t('plan') }}</div>
            <div v-for="(s, i) in item.plan" :key="i" class="plan-step" :class="{ done: s.done }">
              <span class="box"><Check v-if="s.done" :size="11" weight="bold" /></span>
              <span>{{ s.text }}</span>
            </div>
          </div>
          <div v-if="item.steps?.length" class="steps">
            <div v-for="s in item.steps" :key="s.id" class="step-wrap">
              <button class="step" :class="{ more: !!(s.output || s.diff) }" :disabled="!(s.output || s.diff)" @click="toggle(s.id)">
                <StatusIcon :state="s.state" :size="15" />
                <span class="ellipsis">{{ s.label }}</span>
                <span v-if="s.state === 'stopped'" class="faint">{{ t('stepStopped') }}</span>
                <ChevronDown v-if="s.output || s.diff" :size="12" class="chev" :class="{ up: openSteps.has(s.id) }" />
              </button>
              <div v-if="openSteps.has(s.id)" class="out">
                <template v-if="s.diff">
                  <pre v-if="s.diff.removed" class="del">{{ s.diff.removed }}</pre>
                  <pre v-if="s.diff.added" class="add">{{ s.diff.added }}</pre>
                </template>
                <pre v-if="s.output">{{ s.output }}</pre>
              </div>
            </div>
          </div>
          <div v-if="item.approval" class="approve">
            <div class="approve-head">
              <component :is="item.approval.kind === 'run' ? Terminal : FileCode" :size="16" weight="fill" />
              <span>{{ item.approval.kind === 'run' ? t('approveRun') : t('approveWrite') }}</span>
            </div>
            <code class="approve-title">{{ item.approval.title }}</code>
            <div v-if="item.approval.detail" class="faint small ellipsis">{{ item.approval.detail }}</div>
            <div v-if="item.approval.diff" class="out">
              <pre v-if="item.approval.diff.removed" class="del">{{ item.approval.diff.removed }}</pre>
              <pre v-if="item.approval.diff.added" class="add">{{ item.approval.diff.added }}</pre>
            </div>
            <div class="approve-actions">
              <button class="btn primary" @click="item.approval.answer?.(true)">{{ t('approveYes') }}</button>
              <button class="btn" @click="item.approval.answer?.(true, true)">{{ t('approveAlways') }}</button>
              <button class="btn" @click="item.approval.answer?.(false)">{{ t('approveNo') }}</button>
            </div>
          </div>
          <ImageGrid v-for="set in item.images" :key="set.id" :set="set" />
          <div v-for="(p, pi) in item.palettes" :key="'p' + pi" class="palette">
            <div class="palette-title">{{ p.title }}</div>
            <div class="swatches">
              <button v-for="c in p.colors" :key="c.hex + c.name" class="swatch" :title="c.hex" @click="copyHex(c.hex)">
                <span class="chip-color" :style="{ background: c.hex }" />
                <span class="sw-name ellipsis">{{ c.name || c.hex }}</span>
                <span class="sw-hex">{{ copiedHex === c.hex ? t('copied') : c.hex }}</span>
              </button>
            </div>
          </div>
          <details v-if="item.reasoning && !compact" class="reasoning">
            <summary>{{ t('reasoning') }} <ChevronDown :size="12" /></summary>
            <p>{{ item.reasoning }}</p>
          </details>
          <div v-if="item.state === 'thinking' && !item.text" class="thinking">
            <span class="shimmer">{{ t('thinking') }}</span>
          </div>
          <div v-if="item.text" class="text" :class="{ streaming: item.state === 'streaming' }" v-html="md(item.text)" />
          <div v-if="item.sources?.length" class="sources">
            <button v-for="src in item.sources" :key="src.url" class="source" :title="src.title" @click="openUrl(src.url)">
              <img :src="favicon(src.host)" alt="" width="14" height="14" loading="lazy" @error="($event.target as HTMLImageElement).style.visibility = 'hidden'" />
              <span class="ellipsis">{{ src.host.replace(/^www\./, '') }}</span>
            </button>
          </div>
          <div v-if="item.state === 'error'" class="error">{{ item.error }} <button v-if="item.error?.includes('API')" class="link" @click="open('panel', 'models')">{{ t('openModels') }}</button></div>
          <div v-if="item.state === 'stopped'" class="muted small">{{ t('stopped') }}</div>
          <div v-if="item.state === 'done' && item.text" class="tools">
            <IconButton :icon="copied === item.id ? Check : Copy" :label="t('copy')" :size="24" tip="top" @click="copy(item)" />
          </div>
        </div>
      </template>
    </div>

    <div v-if="attachments.length" class="pending">
      <span v-for="(a, i) in attachments" :key="i" class="att">
        <img v-if="a.kind === 'image'" :src="a.dataUrl" alt="" />
        <Paperclip v-else :size="12" />
        <span class="ellipsis">{{ a.name }}</span>
        <button :aria-label="t('remove')" @click="attachments.splice(i, 1)"><X :size="12" /></button>
      </span>
    </div>

    <form class="composer" @submit.prevent="send">
      <div ref="plusWrap" class="plus-wrap">
        <IconButton :icon="Plus" :label="t('add')" :size="32" :active="menu" tip="top" @click="menu = !menu" />
        <Transition name="pop">
          <div v-if="menu" class="menu">
            <button @click="pickFile"><Paperclip :size="15" />{{ t('attachFile') }}</button>
            <button v-if="isWindows()" @click="attachScreen"><Monitor :size="15" />{{ t('attachScreen') }}</button>
            <button @click="attachNotifications"><Bell :size="15" />{{ t('attachNotifications') }}</button>
            <button @click="voiceCall"><AudioLines :size="15" />{{ t('voiceMode') }}</button>
          </div>
        </Transition>
      </div>
      <textarea
        ref="input"
        v-model="text"
        rows="1"
        :placeholder="listening ? t('listening') : needName ? t('namePlaceholder') : t('askPlaceholder')"
        @input="autosize"
        @keydown="onKey"
        @focus="focusIn"
        @blur="focusOut"
        @paste="onPaste"
      />
      <span v-if="busy && isWindows()" class="esc faint">{{ t('escToStop') }}</span>
      <IconButton v-if="busy" :icon="Square" :label="t('stop')" :size="32" filled tip="top" @click="stop" />
      <IconButton v-else-if="!text.trim() && !attachments.length" :icon="Mic" :label="t('dictate')" :size="32" :active="listening" :disabled="callActive" tip="top" @click="dictate" />
      <IconButton v-else :icon="ArrowUp" :label="t('send')" :size="32" filled tip="top" @click="send" />
      <input ref="fileInput" type="file" multiple hidden @change="onFiles" />
    </form>
  </div>
</template>

<style scoped>
.steps { align-self: stretch; }
.sources { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.source {
  display: inline-flex; align-items: center; gap: 6px; max-width: 170px;
  height: 26px; padding: 0 10px 0 7px; border-radius: 13px;
  background: var(--raised); color: var(--muted);
  font-size: 12px; transition: background 0.15s, color 0.15s;
}
.source:hover { background: var(--raised-2); color: var(--ink); }
.source img { width: 14px; height: 14px; border-radius: 3px; flex: none; }
.palette { margin: 6px 0; width: 100%; align-self: stretch; }
.palette-title { font-size: 12px; color: var(--faint); margin-bottom: 6px; }
.swatches { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 6px; }
.swatch {
  display: flex; flex-direction: column; align-items: stretch; gap: 3px; padding: 4px 4px 6px;
  border-radius: 10px; background: var(--raised); text-align: left; min-width: 0;
  transition: background 0.15s;
}
.swatch:hover { background: var(--raised-2); }
.chip-color { height: 34px; border-radius: 7px; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08); }
.sw-name { font-size: 12px; padding: 0 3px; }
.sw-hex { font-size: 11px; padding: 0 3px; color: var(--faint); font-family: ui-monospace, monospace; }
.chat {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
.head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 10px 6px 14px;
}
.head.full {
  padding: 2px 0 10px;
}
.name {
  font-weight: 600;
  font-size: 14px;
}
.model {
  font-size: 11.5px;
  color: var(--muted);
}
.list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 6px 14px 8px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  user-select: text;
}
.chat:not(.compact) .list {
  padding: 4px 4px 8px 0;
}
.empty {
  margin: auto 0;
  padding: 0 18px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  text-align: center;
  color: var(--muted);
  user-select: none;
}
.empty p {
  margin: 0;
  max-width: 360px;
  text-wrap: balance;
}
.empty .hello {
  color: var(--ink);
  font-size: 17px;
  font-weight: 600;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
  max-width: 400px;
}
.chip {
  padding: 6px 11px;
  border-radius: 14px;
  background: var(--raised);
  border: 1px solid var(--line);
  color: var(--ink);
  font-size: 12.5px;
  transition: background var(--t-fast);
}
.chip:hover {
  background: var(--raised-2);
}
.msg {
  display: flex;
  flex-direction: column;
}
.user {
  align-items: flex-end;
}
.bubble {
  max-width: 82%;
  padding: 8px 12px;
  border-radius: 16px 16px 5px 16px;
  background: var(--raised-2);
  white-space: pre-wrap;
  word-break: break-word;
}
.atts {
  display: flex;
  gap: 4px;
  margin-bottom: 4px;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.thumb {
  width: 64px;
  height: 64px;
  object-fit: cover;
  border-radius: 10px;
}
.att {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 180px;
  padding: 4px 8px;
  border-radius: 9px;
  background: var(--raised);
  font-size: 12px;
}
.bot {
  align-items: flex-start;
  gap: 4px;
}
.text {
  max-width: 100%;
  word-break: break-word;
  line-height: 1.5;
}
.text :deep(p) {
  margin: 0 0 6px;
}
.text :deep(p:last-child) {
  margin-bottom: 0;
}
.text :deep(.h) {
  font-weight: 600;
}
.text :deep(ul),
.text :deep(ol) {
  margin: 2px 0 6px;
  padding-left: 20px;
}
.text :deep(code) {
  padding: 1px 5px;
  border-radius: 5px;
  background: var(--raised-2);
  font-family: 'Cascadia Mono', Consolas, monospace;
  font-size: 12px;
}
.text :deep(pre) {
  margin: 4px 0 6px;
  padding: 10px;
  border-radius: 10px;
  background: var(--raised);
  white-space: pre-wrap;
  word-break: break-word;
}
.text :deep(pre code) {
  padding: 0;
  background: none;
}
.text :deep(a) {
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 2px;
  text-decoration-color: var(--muted);
}
.thinking {
  font-weight: 500;
}
.shimmer {
  color: var(--muted);
  animation: breathe 1.6s var(--ease) infinite;
}
.plan {
  width: 100%;
  max-width: 360px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--line);
  margin-bottom: 2px;
}
.plan-title {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--muted);
  margin-bottom: 6px;
}
.plan-step {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 2px 0;
  font-size: 12.5px;
  transition: color var(--t-mid);
}
.plan-step.done {
  color: var(--muted);
  text-decoration: line-through;
  text-decoration-color: var(--faint);
}
.box {
  width: 14px;
  height: 14px;
  margin-top: 2px;
  border-radius: 4px;
  border: 1.5px solid var(--faint);
  display: grid;
  place-items: center;
  flex: none;
  transition: background var(--t-mid) var(--ease), border-color var(--t-mid);
}
.done .box {
  background: var(--ok);
  border-color: var(--ok);
  color: #fff;
}
.steps {
  display: flex;
  flex-direction: column;
  gap: 3px;
  max-width: 100%;
}
.step {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12.5px;
  color: var(--muted);
  min-width: 0;
}
.step-wrap {
  min-width: 0;
}
button.step {
  width: 100%;
  text-align: left;
  border-radius: 6px;
  padding: 1px 4px;
  margin-left: -4px;
}
button.step.more:hover {
  background: var(--raised);
  color: var(--ink);
}
button.step:disabled {
  cursor: default;
}
.chev {
  flex: none;
  transition: transform var(--t-fast);
}
.chev.up {
  transform: rotate(180deg);
}
.faint {
  color: var(--faint);
}
.out {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 4px 0 6px;
  border: 1px solid var(--line);
  border-radius: 8px;
  overflow: hidden;
}
.out pre {
  margin: 0;
  padding: 6px 8px;
  max-height: 180px;
  overflow: hidden auto;
  font: 11.5px/1.45 'Cascadia Mono', Consolas, ui-monospace, monospace;
  white-space: pre-wrap;
  word-break: break-word;
  background: var(--raised);
}
.out pre.del {
  background: rgb(255 93 93 / 0.1);
  color: color-mix(in srgb, var(--bad) 70%, var(--ink));
}
.out pre.add {
  background: rgb(60 207 122 / 0.1);
  color: color-mix(in srgb, var(--ok) 70%, var(--ink));
}
.approve {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--raised);
}
.approve-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--warn);
}
.approve-title {
  font: 12px/1.4 'Cascadia Mono', Consolas, ui-monospace, monospace;
  word-break: break-all;
}
.approve-actions {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.btn {
  padding: 6px 12px;
  border-radius: 8px;
  background: var(--raised-2);
  font-size: 12.5px;
}
.btn:hover {
  background: var(--line);
}
.btn.primary {
  background: var(--accent);
  color: var(--on-accent);
}
.project {
  display: flex;
  align-items: center;
  gap: 5px;
  max-width: 170px;
  padding: 4px 9px;
  border-radius: 8px;
  background: var(--raised);
  color: var(--muted);
  font-size: 12px;
}
.project:hover {
  background: var(--raised-2);
  color: var(--ink);
}
.esc {
  align-self: center;
  font-size: 11px;
  white-space: nowrap;
  padding: 0 4px;
}
.text :deep(pre) {
  position: relative;
}
.text :deep(.code-copy) {
  position: absolute;
  top: 5px;
  right: 5px;
  padding: 2px 7px;
  border-radius: 6px;
  background: var(--raised-2);
  font-size: 11px;
  color: var(--muted);
  opacity: 0;
  transition: opacity var(--t-fast);
}
.text :deep(pre:hover .code-copy) {
  opacity: 1;
}
.text :deep(pre.copied .code-copy) {
  color: var(--ok);
  opacity: 1;
}
.reasoning {
  font-size: 12px;
  color: var(--muted);
}
.reasoning summary {
  cursor: pointer;
  list-style: none;
  display: inline-flex;
  align-items: center;
  gap: 3px;
}
.reasoning p {
  margin: 4px 0;
  white-space: pre-wrap;
  max-height: 140px;
  overflow: hidden auto;
}
.error {
  color: var(--bad);
  font-size: 12.5px;
}
.link {
  text-decoration: underline;
  color: var(--ink);
  margin-left: 4px;
}
.small {
  font-size: 12px;
}
.tools {
  opacity: 0;
  transition: opacity var(--t-fast);
}
.bot:hover .tools {
  opacity: 1;
}
.pending {
  display: flex;
  gap: 6px;
  padding: 0 14px 6px;
  flex-wrap: wrap;
}
.chat:not(.compact) .pending {
  padding: 0 0 6px;
}
.pending .att img {
  width: 18px;
  height: 18px;
  border-radius: 4px;
  object-fit: cover;
}
.pending .att button {
  display: grid;
  place-items: center;
  color: var(--muted);
}
.composer {
  display: flex;
  align-items: flex-end;
  gap: 4px;
  margin: 0 10px 10px;
  padding: 4px;
  border-radius: 20px;
  background: var(--raised);
  border: 1px solid var(--line);
  box-shadow: var(--control-inset);
}
.chat:not(.compact) .composer {
  margin: 0;
}
textarea {
  flex: 1;
  min-height: 32px;
  max-height: 120px;
  padding: 7px 4px;
  border: 0;
  outline: none;
  background: none;
  resize: none;
  line-height: 18px;
  user-select: text;
}
textarea::placeholder {
  color: var(--faint);
}
.plus-wrap {
  position: relative;
}
.menu {
  position: absolute;
  bottom: calc(100% + 8px);
  left: 0;
  z-index: 20;
  min-width: 210px;
  padding: 5px;
  border-radius: 14px;
  background: var(--surface);
  border: 1px solid var(--line);
  box-shadow: 0 12px 30px rgb(0 0 0 / 0.3);
}
.menu button {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  height: 34px;
  padding: 0 10px;
  border-radius: 9px;
  text-align: left;
}
.menu button:hover {
  background: var(--raised-2);
}
.pop-enter-active,
.pop-leave-active {
  transition: opacity var(--t-fast) var(--ease), transform var(--t-fast) var(--ease);
  transform-origin: bottom left;
}
.pop-enter-from,
.pop-leave-to {
  opacity: 0;
  transform: scale(0.94) translateY(4px);
}
@keyframes breathe {
  50% {
    opacity: 0.45;
  }
}
</style>
