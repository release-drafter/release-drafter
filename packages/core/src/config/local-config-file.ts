import { constants } from 'node:fs'
import {
  open as nodeOpen,
  realpath as nodeRealpath,
  stat as nodeStat,
} from 'node:fs/promises'
import { isAbsolute, relative, sep } from 'node:path'

const LOCAL_CONFIG_OPEN_FLAGS =
  constants.O_RDONLY |
  (typeof constants.O_NOFOLLOW === 'number' ? constants.O_NOFOLLOW : 0)
const LOCAL_CONFIG_CWD_FLAGS =
  constants.O_RDONLY |
  (typeof constants.O_DIRECTORY === 'number' ? constants.O_DIRECTORY : 0)

export type LocalConfigFileIdentity = {
  dev: number | bigint
  ino: number | bigint
}

export interface LocalConfigFileHandle {
  readFile(options: { encoding: 'utf8' }): string | Promise<string>
  stat(): LocalConfigFileIdentity | Promise<LocalConfigFileIdentity>
  close(): void | Promise<void>
}

export interface LocalConfigFileSystem {
  open(
    path: string,
    flags: number,
  ): LocalConfigFileHandle | Promise<LocalConfigFileHandle>
  realpath(path: string): string | Promise<string>
  stat(path: string): LocalConfigFileIdentity | Promise<LocalConfigFileIdentity>
}

export type LocalConfigFile = {
  contents: string
  canonicalCwd: string
  canonicalPath: string
}

export type LocalConfigFileReader = (
  path: string,
  cwd: string,
) => Promise<LocalConfigFile>

export class LocalConfigFileBoundaryError extends Error {
  constructor(
    message: string,
    readonly reason: 'outside-cwd' | 'changed',
  ) {
    super(message)
    this.name = 'LocalConfigFileBoundaryError'
  }
}

export const isPathWithinBase = (
  parent: string,
  candidate: string,
): boolean => {
  const relativePath = relative(parent, candidate)
  return Boolean(
    relativePath &&
    relativePath !== '..' &&
    !relativePath.startsWith(`..${sep}`) &&
    !isAbsolute(relativePath),
  )
}

const sameFile = (
  opened: LocalConfigFileIdentity,
  canonical: LocalConfigFileIdentity,
): boolean => opened.dev === canonical.dev && opened.ino === canonical.ino

const assertSameFile = (
  opened: LocalConfigFileIdentity,
  canonical: LocalConfigFileIdentity,
): void => {
  if (!sameFile(opened, canonical)) {
    throw new LocalConfigFileBoundaryError(
      'Local config path changed while it was being opened.',
      'changed',
    )
  }
}

const isDirectoryOpenUnsupportedError = (error: unknown): boolean => {
  if (!error || typeof error !== 'object') return false
  const code = (error as { code?: unknown }).code
  return code === 'EISDIR' || code === 'EPERM' || code === 'EINVAL'
}

/**
 * Creates a local config reader that validates the canonical path within `cwd`
 * before opening the resolved target once with `O_NOFOLLOW`, then verifies
 * file and directory identities before reading from that single descriptor.
 * On platforms without `O_DIRECTORY` (such as Windows), `cwd` identity is
 * verified via `stat` without opening a directory descriptor.
 */
export const createLocalConfigFileReader =
  (fileSystem: LocalConfigFileSystem): LocalConfigFileReader =>
  async (path, cwd) => {
    let cwdHandle: LocalConfigFileHandle | undefined
    if (typeof constants.O_DIRECTORY === 'number') {
      try {
        cwdHandle = await fileSystem.open(cwd, LOCAL_CONFIG_CWD_FLAGS)
      } catch (error) {
        if (!isDirectoryOpenUnsupportedError(error)) throw error
      }
    }

    try {
      const canonicalCwd = await fileSystem.realpath(cwd)
      const cwdIdentity = cwdHandle
        ? await cwdHandle.stat()
        : await fileSystem.stat(canonicalCwd)
      if (cwdHandle) {
        assertSameFile(cwdIdentity, await fileSystem.stat(canonicalCwd))
      }

      const canonicalPath = await fileSystem.realpath(path)
      if (!isPathWithinBase(canonicalCwd, canonicalPath)) {
        throw new LocalConfigFileBoundaryError(
          'Local config path must remain within cwd.',
          'outside-cwd',
        )
      }

      const handle = await fileSystem.open(
        canonicalPath,
        LOCAL_CONFIG_OPEN_FLAGS,
      )

      try {
        const [openedIdentity, canonicalIdentity, recheckedPath] =
          await Promise.all([
            handle.stat(),
            fileSystem.stat(canonicalPath),
            fileSystem.realpath(path),
          ])
        if (recheckedPath !== canonicalPath) {
          throw new LocalConfigFileBoundaryError(
            'Local config path changed while it was being opened.',
            'changed',
          )
        }
        assertSameFile(openedIdentity, canonicalIdentity)
        assertSameFile(cwdIdentity, await fileSystem.stat(canonicalCwd))

        const contents = await handle.readFile({ encoding: 'utf8' })
        assertSameFile(cwdIdentity, await fileSystem.stat(canonicalCwd))

        return { contents, canonicalCwd, canonicalPath }
      } finally {
        await handle.close()
      }
    } finally {
      await cwdHandle?.close()
    }
  }

/** Creates a hardened local config reader backed by Node's `node:fs/promises`. */
export const createNodeLocalConfigFileReader = (): LocalConfigFileReader =>
  createLocalConfigFileReader({
    open: nodeOpen,
    realpath: nodeRealpath,
    stat: nodeStat,
  })
