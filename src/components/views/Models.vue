<script setup lang="ts">
// AI providers and API keys (stored encrypted by the OS, never in the repo). The model is picked
// from a list per provider, each entry marked Free or paid; a saved name that left the list still shows.
import { ref, onMounted, computed, watch } from 'vue'
import { Check, ExternalLink, Eye, EyeOff, Cloud, Wallpaper } from '../../lib/icons'
import IconButton from '../ui/IconButton.vue'
import Segmented from '../ui/Segmented.vue'
import StatusIcon from '../ui/StatusIcon.vue'
import ProviderIcon from '../ui/ProviderIcon.vue'
import { settings, PROVIDERS, MODEL_CATALOG, provider } from '../../lib/settings'
import { secretGet, secretSet, openUrl } from '../../lib/bridge'
import { forgetKey, chat } from '../../lib/ai/llm'
import { t } from '../../lib/i18n'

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
onMounted(() => loadKey())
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

/** List for the picker; the active model is always present, even when not in the catalog. */
const modelOptions = computed(() => {
  const list = [...(MODEL_CATALOG[settings.provider] || [])]
  if (modelName.value && !list.some((m) => m.id === modelName.value)) list.unshift({ id: modelName.value })
  return list
})
</script>

<template>
  <div class="models">
    <section class="tile block">
      <h3 class="section-title"><span class="sq" style="--c: #0a84ff"><Cloud :size="13" weight="fill" /></span>{{ t('provider') }}</h3>
      <div class="providers">
        <button v-for="p in PROVIDERS" :key="p.id" class="prov" :class="{ on: settings.provider === p.id }" @click="settings.provider = p.id">
          <span class="name"><ProviderIcon :id="p.id" :size="14" /><span class="ellipsis">{{ p.name }}</span></span>
          <span class="tag">{{ !p.needsKey ? t('noKey') : t('apiKey') }}</span>
        </button>
      </div>

      <div class="form">
        <label v-if="settings.provider === 'custom'" class="lbl">
          <span>{{ t('baseUrl') }}</span>
          <input v-model.trim="settings.customUrl" class="field" placeholder="https://api.example.com/v1" spellcheck="false" />
        </label>
        <div class="lbl">
          <span>{{ t('model') }}</span>
          <input v-if="settings.provider === 'custom'" v-model="modelName" class="field" spellcheck="false" />
          <div v-else class="model-list">
            <button v-for="m in modelOptions" :key="m.id" class="model-chip" :class="{ on: modelName === m.id }" @click="modelName = m.id">
              <Check v-if="modelName === m.id" :size="13" class="ok" />
              <span class="ellipsis">{{ m.id }}</span>
              <span class="mtag" :class="{ free: m.free }">{{ m.free ? 'Free' : t('paid') }}</span>
            </button>
          </div>
        </div>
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
  grid-template-columns: repeat(4, 1fr);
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
.ok {
  color: var(--ok);
  flex: none;
}
.note {
  margin: 0;
}
.model-list {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 5px;
}
.model-chip {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  min-height: 34px;
  padding: 5px 9px;
  border-radius: 10px;
  border: 1px solid var(--line);
  font-size: 12px;
  text-align: left;
  transition: border-color var(--t-fast), background var(--t-fast);
}
.model-chip:hover {
  background: var(--raised);
}
.model-chip.on {
  border-color: var(--ink);
  background: var(--raised-2);
}
.model-chip > span:first-of-type {
  flex: 1;
  min-width: 0;
}
.mtag {
  flex: none;
  padding: 1.5px 6px;
  border-radius: 6px;
  background: var(--raised-2);
  font-size: 10px;
  color: var(--muted);
}
.mtag.free {
  background: var(--ok);
  color: #04150b;
  font-weight: 600;
}
.row {
  display: flex;
  align-items: center;
  gap: 6px;
}
</style>
