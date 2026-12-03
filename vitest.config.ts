import { defineConfig } from 'vitest/config'

export default defineConfig({
  define: { __APP_VERSION__: '"test"' },
  test: { environment: 'node', setupFiles: ['src/lib/__tests__/setup.ts'] },
})
