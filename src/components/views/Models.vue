<script setup lang="ts">
// AI providers, API keys (stored encrypted by the OS, never in the repo), local models via Ollama.
import { ref, onMounted, computed, watch } from 'vue'
import { Check, ExternalLink, Download, Trash2, X, Eye, EyeOff, RefreshCw, Cloud, Wallpaper } from '../../lib/icons'
import IconButton from '../ui/IconButton.vue'
import Segmented from '../ui/Segmented.vue'
import StatusIcon from '../ui/StatusIcon.vue'
import ProviderIcon from '../ui/ProviderIcon.vue'
import { settings, PROVIDERS, provider } from '../../lib/settings'
import { secretGet, secretSet, openUrl } from '../../lib/bridge'
import { forgetKey, chat } from '../../lib/ai/llm'
import { ollama, CATALOG, checkOllama, pull, cancelPull, remove } from '../../lib/ollama'
import { t, formatBytes } from '../../lib/i18n'

const current = computed(() => provider())
const key = ref('')
const reveal = ref(false)
const savedKey = ref(false)
const test = ref<'idle' | 'progress' | 'done' | 'fail'>('idle')
const testMsg = ref('')

async function loadKey() {
  key.value = await secretGet('key-' + settings.provider)
  savedKey.value = !!key.value
  test.value = 'idle'
  testMsg.value = ''
}
onMounted(() => {
  loadKey()
  checkOllama()
})
watch(() => settings.provider, loadKey)

async function saveKey() {
  await secretSet('key-' + settings.provider, key.value.trim())
  forgetKey(settings.provider)
  savedKey.value = !!key.value.trim()
  runTest()
}

async function runTest() {
  test.value = 'progress'
  testMsg.value = ''
  try {
    const r = await chat({ messages: [{ role: 'user', content: 'Reply with the single word: ok' }], temperature: 0 })
    test.value = 'done'
    testMsg.value = r.content.trim().slice(0, 40) || 'ok'
  } catch (e: any) {
    test.value = 'fail'
    const m = String(e?.message || e)
    testMsg.value = m === 'provider-key' ? t('needKey') : m === 'provider-url' ? t('errNoUrl') : m.slice(0, 160)
  }
}

const modelName = computed({
  get: () => settings.models[settings.provider] || current.value.model,
  set: (v: string) => (settings.models[settings.provider] = v.trim()),
})

function useLocal(name: string) {
  settings.provider = 'ollama'
  settings.models.ollama = name
}
const installedNames = computed(() => new Set(ollama.installed.map((m) => m.name)))
</script>

<template>
  <div class="models">
    <section class="tile block">
      <h3 class="section-title"><span class="sq" style="--c: #0a84ff"><Cloud :size="13" weight="fill" /></span>{{ t('provider') }}</h3>
      <div class="providers">
        <button v-for="p in PROVIDERS" :key="p.id" class="prov" :class="{ on: settings.provider === p.id }" @click="settings.provider = p.id">
          <span class="name"><ProviderIcon :id="p.id" :size="14" /><span class="ellipsis">{{ p.name }}</span></span>
          <span class="tag">{{ !p.needsKey ? (p.id === 'ollama' ? t('local') : t('noKey')) : t('apiKey') }}</span>
        </button>
      </div>

      <div class="form">
        <label v-if="settings.provider === 'custom'" class="lbl">
          <span>{{ t('baseUrl') }}</span>
          <input v-model.trim="settings.customUrl" class="field" placeholder="https://api.example.com/v1" spellcheck="false" />
        </label>
        <label class="lbl">
          <span>{{ t('model') }}</span>
          <input v-model="modelName" class="field" spellcheck="false" />
        </label>
        <label v-if="current.needsKey || settings.provider === 'pollinations'" class="lbl">
          <span>{{ t('apiKey') }}<span v-if="!current.needsKey" class="muted"> · {{ t('optional') }}</span></span>
          <div class="row">
            <input v-model="key" class="field grow" :type="reveal ? 'text' : 'password'" spellcheck="false" autocomplete="off" :placeholder="savedKey ? '••••••••' : t('pasteKey')" @keydown.enter="saveKey" />
            <IconButton :icon="reveal ? EyeOff : Eye" :label="reveal ? t('hide') : t('show')" :size="32" @click="reveal = !reveal" />
            <button class="btn primary" @click="saveKey">{{ t('save') }}</button>
          </div>
        </label>
        <div class="row foot">
          <button v-if="current.keyUrl" class="btn" @click="openUrl(current.keyUrl!)"><ExternalLink :size="14" />{{ t('getKey') }}</button>
          <button class="btn" :disabled="test === 'progress'" @click="runTest">{{ t('testConnection') }}</button>
          <StatusIcon v-if="test !== 'idle'" :state="test" :size="18" />
          <span class="grow ellipsis small" :class="test === 'fail' ? 'bad' : 'muted'">{{ testMsg }}</span>
        </div>
        <p class="muted small note">{{ t('keysNote') }}</p>
      </div>
    </section>

    <section class="tile block">
      <div class="row">
        <h3 class="section-title grow">{{ t('localModels') }}</h3>
        <IconButton :icon="RefreshCw" :label="t('refresh')" :size="28" @click="checkOllama" />
      </div>
      <div v-if="ollama.checked && !ollama.running" class="row warn">
        <span class="grow small">{{ t('ollamaMissing') }}</span>
        <button class="btn" @click="openUrl('https://ollama.com/download')"><Download :size="14" />Ollama</button>
      </div>
      <div class="catalog">
        <div v-for="m in CATALOG" :key="m.name" class="model">
          <div class="grow">
            <div class="strong row"><ProviderIcon id="ollama" :size="14" /><span class="ellipsis">{{ m.name }}</span></div>
            <div class="muted small">{{ formatBytes(m.size) }} · {{ t('note_' + m.note as any) }}</div>
            <div v-if="ollama.pulls[m.name]" class="bar">
              <i :style="{ width: (ollama.pulls[m.name].total ? (ollama.pulls[m.name].done / ollama.pulls[m.name].total) * 100 : 2) + '%' }" />
            </div>
          </div>
          <template v-if="ollama.pulls[m.name]">
            <span class="tabular small muted">{{ ollama.pulls[m.name].total ? Math.round((ollama.pulls[m.name].done / ollama.pulls[m.name].total) * 100) + '%' : '…' }}</span>
            <IconButton :icon="X" :label="t('cancel')" :size="28" @click="cancelPull(m.name)" />
          </template>
          <template v-else-if="installedNames.has(m.name)">
            <button class="btn" :class="{ primary: settings.provider === 'ollama' && settings.models.ollama === m.name }" @click="useLocal(m.name)">
              <Check v-if="settings.provider === 'ollama' && settings.models.ollama === m.name" :size="14" />{{ t('use') }}
            </button>
            <IconButton :icon="Trash2" :label="t('remove')" :size="28" @click="remove(m.name)" />
          </template>
          <button v-else class="btn" :disabled="!ollama.running" @click="pull(m.name)"><Download :size="14" />{{ t('download') }}</button>
        </div>
        <div v-for="m in ollama.installed.filter((x) => !CATALOG.some((c) => c.name === x.name))" :key="m.name" class="model">
          <div class="grow">
            <div class="strong row"><ProviderIcon id="ollama" :size="14" /><span class="ellipsis">{{ m.name }}</span></div>
            <div class="muted small">{{ formatBytes(m.size) }}</div>
          </div>
          <button class="btn" @click="useLocal(m.name)">{{ t('use') }}</button>
          <IconButton :icon="Trash2" :label="t('remove')" :size="28" @click="remove(m.name)" />
        </div>
      </div>
    </section>

    <section class="tile block">
      <h3 class="section-title"><span class="sq" style="--c: #ff375f"><Wallpaper :size="13" weight="fill" /></span>{{ t('images') }}</h3>
      <div class="row">
        <span class="grow">{{ t('imageModel') }}</span>
        <Segmented v-model="settings.imageModel" :options="[{ value: 'flux', label: 'Flux' }, { value: 'turbo', label: 'Turbo' }]" />
      </div>
      <div class="row">
        <span class="grow">{{ t('imageCount') }}</span>
        <Segmented
          :model-value="String(settings.imageCount) as '1' | '2' | '4'"
          :options="[{ value: '1', label: '1' }, { value: '2', label: '2' }, { value: '4', label: '4' }]"
          @update:model-value="(v) => (settings.imageCount = Number(v))"
        />
      </div>
    </section>
  </div>
</template>

<style scoped>
.models {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.block {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.providers {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 6px;
}
.prov {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 8px 10px;
  border-radius: 11px;
  border: 1px solid var(--line);
  text-align: left;
  min-width: 0;
  transition: border-color var(--t-fast), background var(--t-fast);
}
.prov:hover {
  background: var(--raised);
}
.prov.on {
  border-color: var(--ink);
  background: var(--raised-2);
}
.prov .name {
  display: flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  font-weight: 500;
  font-size: 12.5px;
}
.prov .name svg {
  flex: none;
  opacity: 0.85;
}
.tag {
  font-size: 10.5px;
  color: var(--muted);
}
.form {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.lbl {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--muted);
}
.lbl .field {
  color: var(--ink);
  font-size: 13px;
}
.small {
  font-size: 12px;
}
.bad {
  color: var(--bad);
}
.note {
  margin: 0;
}
.warn {
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid var(--line);
}
.catalog {
  display: flex;
  flex-direction: column;
}
.model {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 0;
  border-top: 1px solid var(--line);
}
.model:first-child {
  border-top: 0;
}
.strong {
  font-weight: 500;
}
.row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.bar {
  height: 4px;
  margin-top: 6px;
  border-radius: 2px;
  background: var(--raised-2);
  overflow: hidden;
}
.bar i {
  display: block;
  height: 100%;
  background: var(--ink);
  border-radius: 2px;
  transition: width 400ms var(--ease);
}
</style>
