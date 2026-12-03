<script setup lang="ts">
// Phone link. Desktop shows the QR code; the phone scans it. Either side can disconnect.
import { onMounted, ref } from 'vue'
import { Smartphone, Monitor, LinkOff, Upload, FolderOpen, ScanLine, ArrowDownLeft, ArrowUpRight, Folder } from '../../lib/icons'
import StatusIcon from '../ui/StatusIcon.vue'
import { link, showPairing, unpairDesktop, sendFilesToPhone, scanAndPair, unpairMobile, sendFileFromPhone } from '../../lib/phone'
import { isWindows, isMobile, call } from '../../lib/bridge'
import { t, formatBytes } from '../../lib/i18n'

const fileInput = ref<HTMLInputElement>()
onMounted(() => {
  if (isWindows() && !link.paired && !link.qr) showPairing()
})

async function onPick(e: Event) {
  for (const f of [...((e.target as HTMLInputElement).files || [])]) await sendFileFromPhone(f)
  ;(e.target as HTMLInputElement).value = ''
}
function openFolder() {
  call('open_path', { path: '%DOWNLOADS%\\Portalus', reveal: false }).catch(() => {})
}
</script>

<template>
  <div class="devices">
    <section class="tile pair">
      <template v-if="link.paired">
        <div class="linked">
          <component :is="isMobile() ? Monitor : Smartphone" :size="30" weight="light" />
          <div class="grow">
            <div class="strong">{{ link.device }}</div>
            <div class="muted small"><span class="dot" />{{ t('connected') }}</div>
          </div>
          <button class="btn danger" @click="isMobile() ? unpairMobile() : unpairDesktop()"><LinkOff :size="14" />{{ t('disconnect') }}</button>
        </div>
        <div class="row actions">
          <button v-if="isWindows()" class="btn primary" @click="sendFilesToPhone()"><Upload :size="14" />{{ t('sendToPhone') }}</button>
          <button v-if="isMobile()" class="btn primary" @click="fileInput?.click()"><Upload :size="14" />{{ t('sendToPc') }}</button>
          <button v-if="isWindows()" class="btn" @click="openFolder"><FolderOpen :size="14" />{{ t('receivedFolder') }}</button>
          <input ref="fileInput" type="file" multiple hidden @change="onPick" />
        </div>
        <p class="muted small">{{ isWindows() ? t('linkedHintPc') : t('linkedHintPhone') }}</p>
      </template>

      <template v-else-if="isWindows()">
        <div class="qr-wrap">
          <div v-if="link.qr" class="qr" v-html="link.qr" />
          <div v-else class="qr placeholder"><StatusIcon :state="link.error ? 'fail' : 'progress'" /></div>
          <div class="steps">
            <div class="strong">{{ t('pairTitle') }}</div>
            <ol>
              <li>{{ t('pairStep1') }}</li>
              <li>{{ t('pairStep2') }}</li>
              <li>{{ t('pairStep3') }}</li>
            </ol>
            <div class="muted small tabular">{{ link.host }}:47821</div>
            <div v-if="link.error" class="bad small">{{ link.error }}</div>
          </div>
        </div>
      </template>

      <template v-else>
        <div class="scan">
          <ScanLine :size="40" weight="light" />
          <div class="strong">{{ t('scanTitle') }}</div>
          <p class="muted small">{{ t('scanHint') }}</p>
          <button class="btn primary" :disabled="link.busy" @click="scanAndPair"><ScanLine :size="15" />{{ t('scanQr') }}</button>
          <div v-if="link.error" class="bad small">{{ link.error }}</div>
        </div>
      </template>
    </section>

    <section v-if="link.files.length" class="tile files">
      <h3 class="section-title"><span class="sq" style="--c: #0a84ff"><Folder :size="13" weight="fill" /></span>{{ t('files') }}</h3>
      <div v-for="(f, i) in link.files.slice(0, 12)" :key="i" class="file">
        <component :is="f.dir === 'in' ? ArrowDownLeft : ArrowUpRight" :size="15" class="muted" />
        <span class="grow ellipsis">{{ f.name }}</span>
        <span v-if="f.size" class="muted small tabular">{{ formatBytes(f.size) }}</span>
        <StatusIcon :state="f.state" :size="16" />
      </div>
    </section>
  </div>
</template>

<style scoped>
.devices {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.pair {
  padding: 16px;
}
.linked {
  display: flex;
  align-items: center;
  gap: 12px;
}
.strong {
  font-weight: 600;
}
.small {
  font-size: 12px;
}
.bad {
  color: var(--bad);
}
.dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--ok);
  margin-right: 6px;
}
.actions {
  margin-top: 14px;
  flex-wrap: wrap;
}
.qr-wrap {
  display: flex;
  gap: 18px;
  align-items: center;
}
.qr {
  width: 168px;
  height: 168px;
  padding: 12px;
  border-radius: 14px;
  background: #fff;
  flex: none;
  animation: in var(--t-mid) var(--ease);
}
.qr :deep(svg) {
  display: block;
  width: 100%;
  height: 100%;
}
.qr.placeholder {
  display: grid;
  place-items: center;
  background: var(--raised);
}
.steps ol {
  margin: 8px 0;
  padding-left: 18px;
  color: var(--muted);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.scan {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  text-align: center;
  padding: 12px 0;
}
.scan p {
  margin: 0;
  max-width: 280px;
}
.files {
  padding: 14px;
}
.file {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 30px;
  animation: in var(--t-mid) var(--ease);
}
@keyframes in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
}
</style>
