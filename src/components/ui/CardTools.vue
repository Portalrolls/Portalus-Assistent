<script setup lang="ts">
// The little control bar shown on a card while the page is in customization mode.
import { ArrowUp, ArrowDown, X } from '../../lib/icons'
import { t } from '../../lib/i18n'

defineProps<{ first?: boolean; last?: boolean }>()
defineEmits<{ up: []; down: []; hide: [] }>()
</script>

<template>
  <div class="ct" @click.stop @mousedown.stop>
    <button :disabled="first" :aria-label="t('moveUp')" @click="$emit('up')"><ArrowUp :size="12" /></button>
    <button :disabled="last" :aria-label="t('moveDown')" @click="$emit('down')"><ArrowDown :size="12" /></button>
    <button :aria-label="t('hide')" @click="$emit('hide')"><X :size="12" /></button>
  </div>
</template>

<style scoped>
.ct {
  position: absolute;
  top: 6px;
  right: 6px;
  z-index: 5;
  display: flex;
  gap: 4px;
}
.ct button {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 7px;
  background: var(--raised-2);
  color: var(--ink);
  box-shadow: 0 2px 8px rgb(0 0 0 / 0.3);
}
.ct button:hover:not(:disabled) {
  background: color-mix(in srgb, var(--ink) 18%, transparent);
}
.ct button:disabled {
  opacity: 0.3;
}
</style>
