import { execFile } from 'node:child_process'
import { createWriteStream, writeFileSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import { GenericContainer, type StartedTestContainer } from 'testcontainers'
import {
  type ConformanceForge,
  FORGE_CONTAINERS,
  prestartedContainerName,
} from './containers.ts'

type ExecResult = { exitCode: number; output: string }
type ExecOptions = { timeoutMs?: number }

/** A running forge container, started here or before the suite. */
export type ForgeInstance = {
  id: string
  serverUrl: string
  exec(command: string[], options?: ExecOptions): Promise<ExecResult>
  stop(logPath?: string): Promise<void>
}

type ForgeReadinessOptions<T = void> = (
  | {
      ready: (instance: ForgeInstance) => Promise<boolean>
      pollIntervalMs?: number
      wait?: never
    }
  | {
      wait: (instance: ForgeInstance, remainingMs: number) => Promise<T>
      ready?: never
    }
) & {
  timeoutMs: number
  logPath?: string
}

const execFileAsync = promisify(execFile)
const docker = (...args: string[]) =>
  execFileAsync('docker', args, { maxBuffer: 256 * 1024 * 1024 })

const sleep = (milliseconds: number) =>
  new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds))

const runWithTimeout = async <T>(
  operation: Promise<T>,
  timeoutMs: number,
  onTimeout: () => Error,
): Promise<T> => {
  // Prevent an unhandled rejection if the underlying operation rejects after
  // the timeout has already settled the race.
  void operation.catch(() => {})
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(onTimeout()), Math.max(0, timeoutMs))
      }),
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

const start = async (forge: ConformanceForge): Promise<ForgeInstance> => {
  const definition = FORGE_CONTAINERS[forge]
  let builder = new GenericContainer(definition.image)
    .withExposedPorts(definition.port)
    .withEnvironment(definition.environment)
    .withTmpFs(definition.tmpfs)
  if (definition.cpus) {
    builder = builder.withResourcesQuota({ cpu: definition.cpus })
  }
  if (definition.command) {
    builder = builder.withCommand(definition.command)
  }
  const container: StartedTestContainer = await builder.start()
  return {
    id: container.getId(),
    serverUrl: `http://${container.getHost()}:${container.getMappedPort(definition.port)}`,
    async exec(command, options) {
      const execution = container.exec(command)
      const { exitCode, output } =
        options?.timeoutMs === undefined
          ? await execution
          : await runWithTimeout(
              execution,
              options.timeoutMs,
              () => new Error(`Command timed out after ${options.timeoutMs}ms`),
            )
      return { exitCode, output }
    },
    async stop(logPath) {
      if (!logPath) {
        await container.stop()
        return
      }
      const logs = await container.logs()
      const writeLogs = pipeline(logs, createWriteStream(logPath))
      try {
        await container.stop()
        await writeLogs
      } catch (error) {
        logs.destroy()
        await writeLogs.catch(() => {})
        throw error
      }
    },
  }
}

const dockerExec = async (
  name: string,
  command: string[],
  options?: ExecOptions,
): Promise<ExecResult> => {
  try {
    const { stdout, stderr } = await execFileAsync(
      'docker',
      ['exec', name, ...command],
      {
        maxBuffer: 256 * 1024 * 1024,
        ...(options?.timeoutMs !== undefined
          ? { timeout: Math.max(1, Math.trunc(options.timeoutMs)) }
          : {}),
      },
    )
    return { exitCode: 0, output: `${stdout}${stderr}` }
  } catch (error) {
    const failure = error as {
      code?: unknown
      killed?: boolean
      stdout?: string
      stderr?: string
    }
    if (options?.timeoutMs !== undefined && failure.killed) {
      throw new Error(`Command timed out after ${options.timeoutMs}ms`, {
        cause: error,
      })
    }
    return {
      exitCode: typeof failure.code === 'number' ? failure.code : 1,
      output: `${failure.stdout ?? ''}${failure.stderr ?? String(error)}`,
    }
  }
}

// CI starts the container right after checkout with `containers.ts start`, so
// its image pull and boot overlap dependency installation.
const attach = async (
  forge: ConformanceForge,
  deadline: number,
): Promise<ForgeInstance> => {
  const name = prestartedContainerName(forge)
  let address = ''
  // The container does not exist until its image has been pulled.
  while (!address) {
    address = await docker('port', name, `${FORGE_CONTAINERS[forge].port}/tcp`)
      .then(({ stdout }) => stdout.trim().split('\n')[0] ?? '')
      .catch(() => '')
    if (!address) {
      if (Date.now() > deadline) {
        throw new Error(`The prestarted ${forge} container did not start`)
      }
      await sleep(50)
    }
  }
  const { stdout: id } = await docker('inspect', '--format', '{{.Id}}', name)
  return {
    id: id.trim(),
    serverUrl: `http://${address.replace(/^0\.0\.0\.0:/, '127.0.0.1:')}`,
    exec: (command, options) => dockerExec(name, command, options),
    async stop(logPath) {
      if (logPath) {
        const { stdout, stderr } = await docker('logs', name)
        writeFileSync(logPath, `${stdout}${stderr}`)
      }
      await docker('rm', '--force', name)
    },
  }
}

/**
 * Waits for a started forge container to become ready, stopping it (and
 * collecting logs if `logPath` is set) when readiness fails or times out.
 */
export const waitForForgeInstance = async <T = void>(
  forge: ConformanceForge,
  instance: ForgeInstance,
  options: ForgeReadinessOptions<T>,
  deadline = Date.now() + options.timeoutMs,
): Promise<T> => {
  const timeoutError = () =>
    new Error(`${forge} did not become ready within ${options.timeoutMs}ms`)
  try {
    if (options.wait) {
      const remainingMs = deadline - Date.now()
      if (remainingMs <= 0) throw timeoutError()
      return await runWithTimeout(
        options.wait(instance, remainingMs),
        remainingMs,
        timeoutError,
      )
    }
    const pollIntervalMs = options.pollIntervalMs ?? 200
    for (
      let remainingMs = deadline - Date.now();
      remainingMs > 0;
      remainingMs = deadline - Date.now()
    ) {
      const isReady = await runWithTimeout(
        options.ready(instance).catch(() => false),
        remainingMs,
        timeoutError,
      )
      if (isReady) return undefined as T
      const sleepMs = Math.min(pollIntervalMs, deadline - Date.now())
      if (sleepMs > 0) await sleep(sleepMs)
    }
    throw timeoutError()
  } catch (error) {
    await instance.stop(options.logPath).catch(() => {})
    throw error
  }
}

/**
 * Starts the forge container with Testcontainers, or attaches to the one CI
 * started earlier (FORGE_CONFORMANCE_PRESTARTED=true), then waits until the
 * forge is ready.
 */
export const startForgeInstance = async <T = void>(
  forge: ConformanceForge,
  options: ForgeReadinessOptions<T>,
): Promise<{ instance: ForgeInstance; ready: T }> => {
  const deadline = Date.now() + options.timeoutMs
  const instance =
    process.env.FORGE_CONFORMANCE_PRESTARTED === 'true'
      ? await attach(forge, deadline)
      : await start(forge)
  const ready = await waitForForgeInstance(forge, instance, options, deadline)
  return { instance, ready }
}
