import { builtinModules } from 'node:module'
import { precompile } from '@ark/aot/unplugin'
import { defineConfig } from 'vite-plus'
import { readCoverageThreshold } from './src/scripts/coverage-threshold.ts'
import { thirdPartyNoticesPlugin } from './src/scripts/third-party-notices.ts'
import { workspaceSourceResolveConfig } from './vite.workspace.config.ts'

const buildReport = process.env.RELEASE_DRAFTER_BUILD_REPORT === '1'
const repositoryInputs = [
  '**/*',
  '!dist/**',
  '!packages/*/dist/**',
  '!coverage/**',
  '!**/node_modules/**',
  '!.git/**',
  '!.codegraph/**',
  '!packages/*/THIRD_PARTY_NOTICES',
]

export default defineConfig({
  run: {
    tasks: {
      'build:actions': { command: 'vp build' },
      'build:actions:report': {
        command: 'RELEASE_DRAFTER_BUILD_REPORT=1 vp build',
        // Reports describe this build, not a replay of a previous result.
        cache: false,
      },
      'build:workspaces': {
        command: "vp run --filter './packages/*' --fail-if-no-match build",
        cache: false,
      },
      build: {
        command: 'vp run build:workspaces',
        dependsOn: ['build:actions'],
        cache: false,
      },
      'test:run': {
        command: 'vp test run',
        cache: {
          env: ['COVERAGE_THRESHOLD', 'BRANCH_COVERAGE_THRESHOLD'],
          // Tests inspect repository metadata as well as source and fixtures.
          // Explicit inputs avoid fingerprinting the generated coverage directory.
          input: repositoryInputs,
          output: ['coverage/**'],
        },
      },
      'generate:schemas': {
        command: 'node src/scripts/json-schema.ts',
        dependsOn: ['build:workspaces'],
        cache: {
          input: [
            'src/scripts/json-schema.ts',
            'vite.config.ts',
            'package.json',
            'package-lock.json',
            '.node-version',
            'packages/autolabeler/dist/**',
            'packages/core/dist/**',
          ],
          output: [
            'schema.json',
            'drafter/schema.json',
            'autolabeler/schema.json',
          ],
        },
      },
      'generate:action-metadata': {
        command: 'node src/scripts/action-metadata.ts',
        cache: {
          input: [
            'src/scripts/action-metadata.ts',
            'src/scripts/action-metadata-config.ts',
            'src/scripts/action-metadata/**/*.yml',
            'package.json',
            'package-lock.json',
            '.node-version',
          ],
          output: [
            'action.yml',
            'drafter/action.yml',
            'autolabeler/action.yml',
            'check-pr/action.yml',
            'comment/action.yml',
          ],
        },
      },
      'generate:graphql': {
        command: 'graphql-codegen -c src/scripts/graphql.codegen-config.ts -v',
        // GitHub's live schema can change without any local input changing.
        cache: false,
      },
      'check:dependencies': {
        command:
          'KNIP_DISABLE_RAW_TRANSFER=1 knip --config knip.jsonc --no-progress',
        cache: { input: repositoryInputs, output: [] },
      },
      'check:dependencies:production': {
        command:
          "KNIP_DISABLE_RAW_TRANSFER=1 knip --config knip.jsonc --no-progress --strict --exclude exports,types --workspace './packages/*' --workspace '!release-drafter'",
        cache: { input: repositoryInputs, output: [] },
      },
      'check:packages': {
        command: 'node src/scripts/guard-packages.ts',
        cache: false,
      },
      'check:workspaces': {
        command: 'vp run check:packages',
        dependsOn: ['check:dependencies', 'check:dependencies:production'],
        cache: false,
      },
      'test:package-readiness': {
        command:
          'vp test run --config vitest.artifacts.config.ts src/tests/artifacts/release-drafter && vp run check:package-readiness',
        dependsOn: ['release-drafter#build'],
        cache: false,
      },
      'test:artifacts': {
        command: 'vp test run --config vitest.artifacts.config.ts',
        dependsOn: ['build'],
        cache: false,
      },
    },
  },
  staged: {
    '*': 'vp check --fix',
  },
  lint: {
    ignorePatterns: ['**/dist/**', 'coverage/**', '**/*.generated.ts'],
    plugins: [
      'typescript',
      'unicorn',
      'oxc',
      'vitest',
      'import',
      'node',
      'promise',
    ],
    jsPlugins: [{ name: 'vite-plus', specifier: 'vite-plus/oxlint-plugin' }],
    categories: {
      correctness: 'error',
    },
    rules: {
      'vite-plus/prefer-vite-plus-imports': 'error',
      'eslint/no-extra-bind': 'error',
      'eslint/no-fallthrough': 'error',
      'eslint/no-prototype-builtins': 'error',
      'eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['src/**'],
              message: "Use the '#src/*' subpath import alias instead.",
            },
            {
              group: [
                '../**',
                '!../../vite.workspace.config.ts',
                '!../../../vite.config.ts',
                '!../../../vite.workspace.config.ts',
                '!../../../packages/release-drafter/vite.config.ts',
                '!../../../src/tests/fetch.ts',
                '!../../../../packages/rest-adapter/src/index.ts',
              ],
              message:
                "Use a package subpath import ('#/*', '#src/*', or '#tests/*') instead of parent relative imports.",
            },
          ],
        },
      ],
      'eslint/no-unmodified-loop-condition': 'error',
      'eslint/no-unneeded-ternary': 'error',
      'eslint/no-useless-assignment': 'error',
      'eslint/no-useless-concat': 'error',
      'eslint/no-useless-constructor': 'error',
      'eslint/preserve-caught-error': 'error',
      'import/no-duplicates': 'error',
      'import/no-empty-named-blocks': 'error',
      'import/no-self-import': 'error',
      'node/no-path-concat': 'error',
      'oxc/misrefactored-assign-op': 'error',
      'oxc/no-this-in-exported-function': 'error',
      'promise/no-multiple-resolved': 'error',
      'promise/no-return-in-finally': 'error',
      'typescript/no-deprecated': 'error',
      'typescript/no-empty-object-type': 'error',
      'typescript/no-extraneous-class': 'error',
      'typescript/no-misused-promises': 'error',
      'typescript/no-non-null-assertion': 'error',
      'typescript/no-unnecessary-boolean-literal-compare': 'error',
      'typescript/no-unnecessary-condition': 'error',
      'typescript/no-unnecessary-template-expression': 'error',
      'typescript/no-unnecessary-type-arguments': 'error',
      'typescript/no-unnecessary-type-assertion': 'error',
      'typescript/no-unnecessary-type-constraint': 'error',
      'typescript/only-throw-error': 'error',
      'typescript/require-await': 'error',
      'typescript/return-await': ['error', 'in-try-catch'],
      'typescript/switch-exhaustiveness-check': 'error',
      'unicorn/no-useless-collection-argument': 'error',
      'unicorn/prefer-node-protocol': 'error',
      'vitest/no-focused-tests': 'error',
      // Vitest accepts an optional assertion message as its second argument.
      'vitest/valid-expect': ['error', { maxArgs: 2 }],
    },
    overrides: [
      {
        files: ['**/*.test.ts', 'src/tests/**'],
        rules: {
          'typescript/no-deprecated': 'off',
          'typescript/only-throw-error': 'off',
          'typescript/require-await': 'off',
        },
      },
      {
        // These modules intentionally define and migrate deprecated user config keys.
        files: [
          'packages/core/src/config/config.schema.ts',
          'packages/core/src/config/config-defaults.ts',
          'packages/core/src/config/parse-categories.ts',
          'packages/core/src/label-matcher.ts',
        ],
        rules: {
          'typescript/no-deprecated': 'off',
        },
      },
    ],
    options: {
      typeAware: true,
      typeCheck: true,
      denyWarnings: true,
      reportUnusedDisableDirectives: 'error',
    },
  },
  fmt: {
    printWidth: 80,
    singleQuote: true,
    semi: false,
    sortImports: { newlinesBetween: false },
    sortPackageJson: true,
    overrides: [
      {
        files: ['**/*.json5'],
        // Biome treated JSON5 as JSON, independently of JavaScript quote style.
        options: { singleQuote: false, quoteProps: 'preserve' },
      },
      {
        files: ['**/*.code-snippets'],
        options: { trailingComma: 'none' },
      },
    ],
    ignorePatterns: ['**/dist/**', 'coverage/**', '**/*.generated.ts'],
  },
  // Run @ark/aot only for production builds. Running it inside Vitest loads
  // and retains the full module graph in memory alongside test workers and
  // coverage, which exceeds lower-memory CI/Renovate container heap limits.
  plugins: [
    ...(process.env.VITEST ? [] : [precompile.vite()]),
    thirdPartyNoticesPlugin({ fileName: 'THIRD_PARTY_NOTICES' }),
  ],
  resolve: {
    conditions: [...workspaceSourceResolveConfig.resolve.conditions],
    tsconfigPaths: true,
  },
  // GitHub Actions libraries read inputs and context from process.env at runtime.
  // Preserve those accesses in the actual build environment instead of replacing
  // them with empty objects during bundling.
  environments: {
    client: {
      keepProcessEnv: true,
    },
    ssr: {
      resolve: {
        conditions: [
          ...workspaceSourceResolveConfig.environments.ssr.resolve.conditions,
        ],
      },
    },
  },
  build: {
    target: 'node24',
    ...(buildReport ? { outDir: 'node_modules/.vite/action-report' } : {}),
    rolldownOptions: {
      ...(buildReport ? { devtools: { mode: 'report' as const } } : {}),
      // platform: 'node' makes rolldown generate a createRequire-based __require
      // for any CJS dependencies instead of a browser stub that throws in ESM.
      platform: 'node',
      external: (id) => id.startsWith('node:') || builtinModules.includes(id),
      // @actions/core omits "sideEffects": false and eagerly imports unused
      // sub-modules (OIDC -> @actions/http-client -> undici/tunnel, platform ->
      // @actions/exec/@actions/io, and summary). Mark them side-effect-free so
      // Rolldown drops them unless an action actually imports those exports.
      treeshake: {
        moduleSideEffects: [
          {
            test: /[/\\]@actions[/\\](?:core[/\\]lib[/\\](?:oidc-utils|path-utils|platform|summary)\.js|http-client[/\\]|exec[/\\]|io[/\\])/,
            sideEffects: false,
          },
        ],
      },
      input: {
        'actions/drafter/run': 'packages/gh-actions/src/drafter/run.ts',
        'actions/autolabeler/run': 'packages/gh-actions/src/autolabeler/run.ts',
        'actions/check-pr/run': 'packages/gh-actions/src/check-pr/run.ts',
        'actions/comment/run': 'packages/gh-actions/src/comment/run.ts',
      },
      output: {
        format: 'es',
        comments: false,
        // Keep dependency Unicode literals ASCII-safe and preserve line breaks
        // and symbol names for readable git diffs and stack traces.
        minify: {
          compress: true,
          mangle: false,
          codegen: { asciiOnly: true, removeWhitespace: false },
        },
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name].js',
        codeSplitting: {
          groups: [
            {
              name: 'vendor',
              test: /[/\\]node_modules[/\\]/,
              minShareCount: 2,
              priority: 40,
            },
            {
              name: 'core',
              test: /[/\\]packages[/\\]core[/\\]/,
              minShareCount: 2,
              priority: 30,
            },
            {
              name: 'github-adapter',
              test: /[/\\]packages[/\\]github-adapter[/\\]/,
              minShareCount: 2,
              priority: 20,
            },
            {
              name: 'gh-actions',
              test: /[/\\]packages[/\\]gh-actions[/\\]/,
              minShareCount: 2,
              priority: 10,
            },
            {
              name: 'shared',
              minShareCount: 2,
              priority: 0,
            },
          ],
        },
        paths: (id) => (builtinModules.includes(id) ? `node:${id}` : id),
      },
    },
    minify: false,
  },
  test: {
    isolate: false,
    testTimeout: 60000,
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['src/tests/**/*.test.ts', 'packages/*/src/**/*.test.ts'],
          // Real-forge suites require Docker and unrestricted network access.
          // Action tests run in the dedicated 'actions' project below.
          exclude: [
            '**/node_modules/**',
            '**/dist/**',
            '**/*.container.test.ts',
            'src/tests/artifacts/**',
            'packages/gh-actions/src/**/*.test.ts',
            'src/tests/autolabeler/**/*.test.ts',
            'src/tests/check-pr/**/*.test.ts',
            'src/tests/drafter/drafter.e2e.test.ts',
          ],
          setupFiles: ['src/tests/setup-common.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'actions',
          include: [
            'packages/gh-actions/src/**/*.test.ts',
            'src/tests/autolabeler/**/*.test.ts',
            'src/tests/check-pr/**/*.test.ts',
            'src/tests/drafter/drafter.e2e.test.ts',
          ],
          setupFiles: [
            'src/tests/setup-common.ts',
            'src/tests/setup-actions.ts',
          ],
        },
      },
    ],
    coverage: {
      enabled: true,
      reporter: ['json-summary'],
      reportOnFailure: true,
      thresholds: {
        statements: readCoverageThreshold('COVERAGE_THRESHOLD'),
        branches: readCoverageThreshold('BRANCH_COVERAGE_THRESHOLD'),
      },
      include: ['packages/*/src/**/*.ts'],
      exclude: [
        'packages/*/src/**/*.test.ts',
        'packages/*/src/**/*.generated.ts',
      ],
    },
  },
})
