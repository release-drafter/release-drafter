import { spawn } from 'node:child_process'
import { openSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { FORGE_IMAGES } from './images.ts'

export type ConformanceForge = keyof typeof FORGE_IMAGES

export type ContainerDefinition = {
  image: string
  port: number
  command?: string[]
  environment: Record<string, string>
  tmpfs: Record<string, string>
  cpus?: number
}

const restForge = (
  image: string,
  prefix: 'GITEA' | 'FORGEJO',
): ContainerDefinition => ({
  image,
  port: 3000,
  // Run the forge service directly instead of s6-svscan so the container skips
  // OpenSSH startup and SSH host key generation on every fresh boot.
  command: ['sh', '-c', 'cd /etc/s6/gitea && exec ./run'],
  // Match GitHub's public-runner CPU shape during local verification.
  cpus: 4,
  // Keep repository data on overlay storage; only SQLite is safe on tmpfs.
  tmpfs: {
    '/var/lib/forge-test-db':
      'rw,nosuid,nodev,size=128m,uid=1000,gid=1000,mode=0700',
  },
  environment: {
    [`${prefix}__database__DB_TYPE`]: 'sqlite3',
    [`${prefix}__database__PATH`]: '/var/lib/forge-test-db/gitea.db',
    [`${prefix}__security__INSTALL_LOCK`]: 'true',
    // Disposable test container: use a low-cost hash so test user provisioning
    // avoids Argon2 / high-iteration PBKDF2 overhead.
    [`${prefix}__security__PASSWORD_HASH_ALGO`]: 'pbkdf2$1000$16',
    [`${prefix}__server__HTTP_PORT`]: '3000',
    [`${prefix}__server__DISABLE_SSH`]: 'true',
    [`${prefix}__cron__ENABLED`]: 'false',
    [`${prefix}__actions__ENABLED`]: 'false',
    [`${prefix}__packages__ENABLED`]: 'false',
    [`${prefix}__mirror__ENABLED`]: 'false',
    [`${prefix}__indexer__REPO_INDEXER_ENABLED`]: 'false',
    // Run internal queues (including pr_patch_checker) inline so newly opened
    // PRs become mergeable immediately without async 405 retry delays.
    [`${prefix}__queue__TYPE`]: 'immediate',
    [`${prefix}__log__LEVEL`]: 'warn',
  },
})

/** Containers for the conformance suites. Kept free of npm dependencies. */
export const FORGE_CONTAINERS: Record<ConformanceForge, ContainerDefinition> = {
  gitea: restForge(FORGE_IMAGES.gitea, 'GITEA'),
  forgejo: restForge(FORGE_IMAGES.forgejo, 'FORGEJO'),
  gitlab: {
    image: FORGE_IMAGES.gitlab,
    port: 8181,
    environment: {},
    tmpfs: {},
  },
}

/** Name of the container started before the suite, see `start` below. */
export const prestartedContainerName = (forge: ConformanceForge) =>
  `forge-conformance-${forge}`

export const dockerRunArguments = (forge: ConformanceForge) => {
  const definition = FORGE_CONTAINERS[forge]
  return [
    'run',
    '--detach',
    '--name',
    prestartedContainerName(forge),
    '--publish',
    `127.0.0.1::${definition.port}`,
    ...(definition.cpus ? ['--cpus', String(definition.cpus)] : []),
    ...Object.entries(definition.tmpfs).flatMap(([path, options]) => [
      '--tmpfs',
      `${path}:${options}`,
    ]),
    ...Object.entries(definition.environment).flatMap(([name, value]) => [
      '--env',
      `${name}=${value}`,
    ]),
    definition.image,
    ...(definition.command ?? []),
  ]
}

// `node containers.ts start <forge>` starts the forge container in the
// background and returns at once, so the image pull and the forge boot overlap
// dependency installation. Set FORGE_CONFORMANCE_PRESTARTED=true for the suite
// to use it. Docker output goes to forge-conformance-<forge>.log in RUNNER_TEMP.
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [command, forge] = process.argv.slice(2)
  if (
    command !== 'start' ||
    !forge ||
    !Object.hasOwn(FORGE_CONTAINERS, forge)
  ) {
    throw new Error(
      `Usage: containers.ts start <${Object.keys(FORGE_CONTAINERS).join('|')}>`,
    )
  }
  const log = openSync(
    join(process.env.RUNNER_TEMP ?? tmpdir(), `forge-conformance-${forge}.log`),
    'a',
  )
  spawn('docker', dockerRunArguments(forge as ConformanceForge), {
    detached: true,
    stdio: ['ignore', log, log],
  }).unref()
}
