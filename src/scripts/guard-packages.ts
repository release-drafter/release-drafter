import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { load as parseYaml } from 'js-yaml'

type PackageJson = {
  name?: string
  version?: string
  private?: boolean
  engines?: { node?: string }
  publishConfig?: unknown
  devDependencies?: Record<string, string>
  overrides?: Record<string, string>
}

type Workflow = {
  jobs?: Record<
    string,
    {
      steps?: Array<{
        uses?: unknown
        with?: Record<string, unknown>
      }>
    }
  >
}

const npmPublicationPattern =
  /\bnpm(?:[ \t]+(?!publish\b|token\b)[^\s#]+)*[ \t]+(?:publish|token)\b|registry-url|NODE_AUTH_TOKEN/

export function collectWorkflowFailures(rootDir = '.') {
  const failures: string[] = []
  for (const workflow of readdirSync(join(rootDir, '.github/workflows')).filter(
    (path) => path.endsWith('.yml') || path.endsWith('.yaml'),
  )) {
    const contents = readFileSync(
      join(rootDir, '.github/workflows', workflow),
      'utf8',
    )
    if (workflow !== 'npm-publish.yml' && npmPublicationPattern.test(contents))
      failures.push(`${workflow} must not enable npm publication`)
    const parsedWorkflow = parseYaml(contents) as Workflow
    for (const [jobName, job] of Object.entries(parsedWorkflow.jobs ?? {})) {
      for (const [stepIndex, step] of (job.steps ?? []).entries()) {
        const uses = step.uses
        const setupAction =
          typeof uses === 'string'
            ? ['actions/setup-node', 'voidzero-dev/setup-vp'].find((action) =>
                uses.startsWith(`${action}@`),
              )
            : undefined
        if (
          setupAction &&
          (step.with?.['node-version-file'] !== '.node-version' ||
            step.with?.['node-version'] !== undefined)
        ) {
          failures.push(
            `${workflow} ${setupAction.split('/')[1]} step ${jobName}/${stepIndex + 1} must select Node through .node-version`,
          )
        }
        if (
          setupAction === 'voidzero-dev/setup-vp' &&
          (step.with?.['version-file'] !== 'package.json' ||
            step.with?.version !== undefined)
        ) {
          failures.push(
            `${workflow} setup-vp step ${jobName}/${stepIndex + 1} must select Vite+ through package.json`,
          )
        }
      }
    }
  }
  return failures
}

export function collectPackageFailures(rootDir = '.') {
  const root = JSON.parse(
    readFileSync(join(rootDir, 'package.json'), 'utf8'),
  ) as PackageJson
  const failures: string[] = []
  if (!root.version) failures.push('root package must declare a version')
  if (root.private !== true) failures.push('root package must be private')
  if (!root.engines?.node)
    failures.push('root package must declare engines.node')
  // npm overrides can silently replace Vite+'s exact component dependencies.
  // Compare declarations with the installed release's dependency metadata.
  const require = createRequire(resolve(rootDir, 'package.json'))
  const vitePlus = JSON.parse(
    readFileSync(require.resolve('vite-plus/package.json'), 'utf8'),
  ) as { version: string; dependencies: { vite: string; vitest: string } }
  const checkPin = (
    label: string,
    actual: string | undefined,
    expected: string,
  ) => {
    if (!expected || actual !== expected) {
      failures.push(
        `${label} must match Vite+ ${vitePlus.version}: expected ${expected}, found ${actual ?? '<missing>'}. Code owners: see .github/MAINTENANCE.md#updating-vite.`,
      )
    }
  }
  checkPin(
    'root vite-plus',
    root.devDependencies?.['vite-plus'],
    vitePlus.version,
  )
  checkPin('vite override', root.overrides?.vite, vitePlus.dependencies.vite)
  checkPin(
    'vitest override',
    root.overrides?.vitest,
    vitePlus.dependencies.vitest,
  )
  for (const name of ['vitest', '@vitest/coverage-v8']) {
    checkPin(name, root.devDependencies?.[name], vitePlus.dependencies.vitest)
  }
  const packageDirs = readdirSync(join(rootDir, 'packages'), {
    withFileTypes: true,
  })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
  let expectedWorkspaceNodeEngine: string | undefined
  for (const dir of packageDirs) {
    const manifest = JSON.parse(
      readFileSync(join(rootDir, 'packages', dir, 'package.json'), 'utf8'),
    ) as PackageJson
    checkPin(
      `${manifest.name} vite-plus`,
      manifest.devDependencies?.['vite-plus'],
      vitePlus.version,
    )
    if (manifest.version !== root.version)
      failures.push(
        `${manifest.name} version ${manifest.version ?? '<missing>'} must match root version ${root.version}`,
      )
    if (!manifest.engines?.node) {
      failures.push(`${manifest.name} must declare engines.node`)
    } else if (expectedWorkspaceNodeEngine === undefined) {
      expectedWorkspaceNodeEngine = manifest.engines.node
    } else if (manifest.engines.node !== expectedWorkspaceNodeEngine) {
      failures.push(
        `${manifest.name} engines.node ${manifest.engines.node} must match workspace engines.node ${expectedWorkspaceNodeEngine}`,
      )
    }
    if (dir === 'release-drafter') {
      if (manifest.name !== 'release-drafter')
        failures.push('facade package must be unscoped release-drafter')
      if (manifest.private === true)
        failures.push('facade package must be structurally publishable')
    } else {
      if (manifest.private !== true)
        failures.push(`${manifest.name} must be private`)
    }
    if (dir === 'release-drafter') {
      const publishConfig = manifest.publishConfig as
        | { access?: string }
        | undefined
      if (publishConfig?.access !== 'public')
        failures.push(
          'facade package must declare public publishConfig for structural eligibility',
        )
    } else if (manifest.publishConfig) {
      failures.push(
        `${manifest.name} must not declare publishConfig; only release-drafter is publishable`,
      )
    }
  }
  failures.push(...collectWorkflowFailures(rootDir))
  return failures
}

function main() {
  const failures = collectPackageFailures()
  if (failures.length > 0) {
    console.error(failures.join('\n'))
    process.exit(1)
  }
  console.log('Package guard passed')
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main()
