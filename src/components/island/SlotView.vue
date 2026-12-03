<script setup lang="ts">
// One small piece of information in the compact island: clock, date, weather or CPU load.
import { computed, onMounted, onUnmounted, watch } from 'vue'
import { settings, type Slot } from '../../lib/settings'
import { weather, weatherIcon } from '../../lib/weather'
import { sys, useStats } from '../../lib/system'
import { locale } from '../../lib/i18n'

const props = defineProps<{ kind: Slot; now: number; main?: boolean }>()

const time = computed(() =>
  new Date(props.now).toLocaleTimeString(locale(), {
    hour: '2-digit',
    minute: '2-digit',
    second: settings.seconds ? '2-digit' : undefined,
    hour12: !settings.hour24,
  }),
)
const date = computed(() => new Date(props.now).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', ''))
const temp = computed(() => Math.round(settings.fahrenheit ? (weather.temp * 9) / 5 + 32 : weather.temp))

let stop: (() => void) | null = null
const sync = () => {
  if (props.kind === 'cpu' && !stop) stop = useStats()
  if (props.kind !== 'cpu' && stop) (stop(), (stop = null))
}
onMounted(sync)
watch(() => props.kind, sync)
onUnmounted(() => stop?.())
</script>

<template>
  <span class="sv" :class="{ main }">
    <span v-if="kind === 'clock'" class="tabular strong">{{ time }}</span>
    <span v-else-if="kind === 'date'" class="cap">{{ date }}</span>
    <template v-else-if="kind === 'weather'">
      <template v-if="weather.ready">
        <component :is="weatherIcon(weather.code)" :size="14" />
        <span class="tabular">{{ temp }}°</span>
      </template>
    </template>
    <span v-else-if="kind === 'cpu'" class="tabular">{{ sys.now ? Math.round(sys.now.cpu) : 0 }}%</span>
  </span>
</template>

<style scoped>
.sv {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12.5px;
  color: var(--muted);
  white-space: nowrap;
}
.sv.main {
  font-size: 14px;
  color: var(--ink);
}
.strong {
  font-weight: 600;
}
.main .strong {
  letter-spacing: 0.01em;
}
.cap::first-letter {
  text-transform: uppercase;
}
</style>
