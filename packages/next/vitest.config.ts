import path from 'node:path'

import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@iconcat/adapter-utils/client': path.resolve(__dirname, '../adapter-utils/src/client.ts'),
      '@iconcat/adapter-utils/deferred-css': path.resolve(__dirname, '../adapter-utils/src/deferred-css.ts'),
      '@iconcat/adapter-utils': path.resolve(__dirname, '../adapter-utils/src/index.ts'),
    },
  },
  test: {
    include: ['test/**/*.test.{ts,tsx}'],
  },
})
