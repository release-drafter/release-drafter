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
    include: [
      'src/tests/integration/forge-conformance/gitea-forgejo.container.test.ts',
    ],
    globalSetup: [
      'src/tests/integration/forge-conformance/gitea-forgejo-global-setup.ts',
    ],
    coverage: { enabled: false },
    fileParallelism: false,
    maxWorkers: 1,
    hookTimeout: 240_000,
    testTimeout: 120_000,
    teardownTimeout: 30_000,
  },
})
