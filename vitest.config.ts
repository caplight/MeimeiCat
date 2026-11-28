import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.spec.ts', 'tests/**/*.spec.ts', 'tools/**/*.spec.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/domain/**/*.ts'],
      exclude: ['src/domain/**/*.spec.ts'],
      // 宪章 V / NFR-TEST-001：域层行覆盖率 ≥ 90%
      thresholds: { lines: 90, functions: 90, statements: 90, branches: 85 },
    },
  },
});
