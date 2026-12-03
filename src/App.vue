<script setup lang="ts">
import DesktopShell from './components/DesktopShell.vue'
import MobileShell from './components/MobileShell.vue'
import { isMobile } from './lib/bridge'
const mobile = isMobile()
</script>

<template>
  <MobileShell v-if="mobile" />
  <DesktopShell v-else />
</template>
