import { defineConfig } from 'vite-plus'
import { workspaceSourceResolveConfig } from './vite.workspace.config.ts'

export default defineConfig({
  resolve: {
    conditions: [...workspaceSourceResolveConfig.resolve.conditions],
    tsconfigPaths: true,
  },
  environments: {
    ssr: {
      resolve: {
        conditions: [
          ...workspaceSourceResolveConfig.environments.ssr.resolve.conditions,
        ],
      },
    },
  },
  test: {
    include: ['src/tests/integration/gitlab/**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/dist/**'],
    globalSetup: ['src/tests/integration/gitlab/gitlab-global-setup.ts'],
    coverage: { enabled: false },
    pool: 'forks',
    maxWorkers: 1,
    fileParallelism: false,
    sequence: { concurrent: false },
    hookTimeout: 20 * 60_000,
    testTimeout: 2 * 60_000,
    teardownTimeout: 2 * 60_000,
  },
})
