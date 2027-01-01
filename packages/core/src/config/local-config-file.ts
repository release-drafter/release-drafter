import {
  readFile as nodeReadFile,
  realpath as nodeRealpath,
} from 'node:fs/promises'
import { isAbsolute, relative, sep } from 'node:path'

export interface LocalConfigFileSystem {
  realpath(path: string): string | Promise<string>
  readFile(
    path: string,
    options: { encoding: 'utf8' },
  ): string | Promise<string>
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
  readonly reason: 'outside-cwd'

  constructor(message: string, reason: 'outside-cwd' = 'outside-cwd') {
    super(message)
    this.name = 'LocalConfigFileBoundaryError'
    this.reason = reason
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
 * Creates a local config reader that resolves canonical paths and verifies the
 * target remains inside `cwd` before reading it.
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

    const contents = await fileSystem.readFile(canonicalPath, {
      encoding: 'utf8',
    })
    return { contents, canonicalCwd, canonicalPath }
  }

/** Creates a local config reader backed by Node's `node:fs/promises`. */
export const createNodeLocalConfigFileReader = (): LocalConfigFileReader =>
  createLocalConfigFileReader({
    realpath: nodeRealpath,
    readFile: nodeReadFile,
  })
