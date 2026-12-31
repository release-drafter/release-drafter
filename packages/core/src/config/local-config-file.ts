import { constants } from 'node:fs'
import { open as nodeOpen, realpath as nodeRealpath } from 'node:fs/promises'
import { isAbsolute, relative, sep } from 'node:path'

const LOCAL_CONFIG_OPEN_FLAGS =
  constants.O_RDONLY |
  (typeof constants.O_NOFOLLOW === 'number' ? constants.O_NOFOLLOW : 0)

export interface LocalConfigFileHandle {
  readFile(options: { encoding: 'utf8' }): string | Promise<string>
  close(): void | Promise<void>
}

export interface LocalConfigFileSystem {
  open(
    path: string,
    flags: number,
  ): LocalConfigFileHandle | Promise<LocalConfigFileHandle>
  realpath(path: string): string | Promise<string>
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

/**
 * Creates a local config reader that verifies the canonical target remains
 * inside `cwd`, then opens the resolved path once with `O_NOFOLLOW` to read it.
 */
export const createLocalConfigFileReader =
  (fileSystem: LocalConfigFileSystem): LocalConfigFileReader =>
  async (path, cwd) => {
    const [canonicalCwd, canonicalPath] = await Promise.all([
      fileSystem.realpath(cwd),
      fileSystem.realpath(path),
    ])
    if (!isPathWithinBase(canonicalCwd, canonicalPath)) {
      throw new LocalConfigFileBoundaryError(
        'Local config path must remain within cwd.',
        'outside-cwd',
      )
    }

    const handle = await fileSystem.open(canonicalPath, LOCAL_CONFIG_OPEN_FLAGS)
    try {
      const contents = await handle.readFile({ encoding: 'utf8' })
      return { contents, canonicalCwd, canonicalPath }
    } finally {
      await handle.close()
    }
  }

/** Creates a local config reader backed by Node's `node:fs/promises`. */
export const createNodeLocalConfigFileReader = (): LocalConfigFileReader =>
  createLocalConfigFileReader({
    open: nodeOpen,
    realpath: nodeRealpath,
  })
