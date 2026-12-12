import { defineConfig } from 'vitest/config'

// One run covers every package's unit tests; examples run their own suites. The CLI's tests use
// node:test, and `pnpm test` runs them with `node --test`.
export default defineConfig({
  test: {
    projects: ['packages/*', '!packages/cli'],
  },
})
