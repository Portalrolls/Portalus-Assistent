<script setup lang="ts">
const model = defineModel<boolean>({ required: true })
defineProps<{ label: string; hint?: string; disabled?: boolean }>()
</script>

<template>
  <label class="toggle-row" :class="{ disabled }">
    <span class="grow">
      <span class="label">{{ label }}</span>
      <span v-if="hint" class="hint">{{ hint }}</span>
    </span>
    <button type="button" role="switch" class="switch" :aria-checked="model" :aria-label="label" :disabled="disabled" @click="model = !model">
      <span class="knob" />
    </button>
  </label>
</template>

<style scoped>
.toggle-row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 40px;
  cursor: pointer;
}
.toggle-row.disabled {
  opacity: 0.45;
  pointer-events: none;
}
.label {
  display: block;
}
.hint {
  display: block;
  font-size: 12px;
  color: var(--muted);
  margin-top: 1px;
}
.switch {
  position: relative;
  width: 38px;
  height: 22px;
  border-radius: 11px;
  background: var(--raised-2);
  box-shadow: var(--control-inset);
  flex: none;
  transition: background var(--t-mid) var(--ease);
}
.switch[aria-checked='true'] {
  background: var(--accent);
}
.knob {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--ink);
  transition: transform var(--t-mid) var(--ease), background var(--t-mid);
}
.switch[aria-checked='true'] .knob {
  transform: translateX(16px);
  background: var(--on-accent);
}
</style>
