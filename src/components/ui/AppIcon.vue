<script setup lang="ts">
// App icon from the .exe; a coloured letter tile when the app has none (services, UWP, mobile).
import { computed } from 'vue'
import { appInfo, tileColor } from '../../lib/appIcons'

const props = withDefaults(defineProps<{ path?: string; name: string; size?: number }>(), { size: 22 })
const icon = computed(() => (props.path ? appInfo.get(props.path)?.icon : '') || '')
const letter = computed(() => (props.name.replace(/\.exe$/i, '').match(/[\p{L}\p{N}]/u)?.[0] || '?').toUpperCase())
</script>

<template>
  <img v-if="icon" class="app-icon" :src="icon" alt="" :width="props.size" :height="props.size" draggable="false" />
  <span v-else class="app-icon tile" :style="{ width: props.size + 'px', height: props.size + 'px', background: tileColor(props.name), fontSize: Math.round(props.size * 0.5) + 'px' }">{{ letter }}</span>
</template>

<style scoped>
.app-icon {
  flex: none;
  object-fit: contain;
}
.tile {
  display: grid;
  place-items: center;
  border-radius: 28%;
  color: #fff;
  font-weight: 700;
  line-height: 1;
}
</style>
