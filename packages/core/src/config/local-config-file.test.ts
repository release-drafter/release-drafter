import { constants } from 'node:fs'
import { describe, expect, it, vi } from 'vite-plus/test'
import {
  createLocalConfigFileReader,
  type LocalConfigFileHandle,
  type LocalConfigFileSystem,
} from './local-config-file.ts'

const CWD = '/checkout-link'
const FILE = '/checkout-link/configs/release.yml'
const CANONICAL_CWD = '/real/checkout'
const CANONICAL_FILE = '/real/checkout/configs/release.yml'
const FILE_FLAGS =
  constants.O_RDONLY |
  (typeof constants.O_NOFOLLOW === 'number' ? constants.O_NOFOLLOW : 0)

const setup = ({ contents = 'template: local\n' } = {}) => {
  const fileHandle = {
    readFile: vi.fn<LocalConfigFileHandle['readFile']>(async () => contents),
    close: vi.fn<LocalConfigFileHandle['close']>(async () => undefined),
  } satisfies LocalConfigFileHandle
  const fileSystem = {
    open: vi.fn<LocalConfigFileSystem['open']>(async () => fileHandle),
    realpath: vi.fn<LocalConfigFileSystem['realpath']>(async (path: string) => {
      if (path === CWD) return CANONICAL_CWD
      if (path === FILE) return CANONICAL_FILE
      throw new Error(`Unexpected path: ${path}`)
    }),
  } satisfies LocalConfigFileSystem
  return {
    fileHandle,
    fileSystem,
    read: createLocalConfigFileReader(fileSystem),
  }
}

describe('local config file reader', () => {
  it('resolves canonical paths within cwd and opens the canonical target with O_NOFOLLOW', async () => {
    const { fileHandle, fileSystem, read } = setup()

    await expect(read(FILE, CWD)).resolves.toEqual({
      contents: 'template: local\n',
      canonicalCwd: CANONICAL_CWD,
      canonicalPath: CANONICAL_FILE,
    })

    expect(fileSystem.open).toHaveBeenCalledExactlyOnceWith(
      CANONICAL_FILE,
      FILE_FLAGS,
    )
    expect(fileHandle.readFile).toHaveBeenCalledWith({ encoding: 'utf8' })
    expect(fileHandle.close).toHaveBeenCalledTimes(1)
  })

  it('rejects a symlink target resolving outside the canonical cwd without opening it', async () => {
    const { fileHandle, fileSystem, read } = setup()
    vi.mocked(fileSystem.realpath).mockImplementation(async (path: string) =>
      path === CWD ? CANONICAL_CWD : '/outside/configs/release.yml',
    )

    await expect(read(FILE, CWD)).rejects.toMatchObject({
      reason: 'outside-cwd',
    })
    expect(fileSystem.open).not.toHaveBeenCalled()
    expect(fileHandle.readFile).not.toHaveBeenCalled()
  })

  it('closes the file descriptor when reading fails', async () => {
    const { fileHandle, read } = setup()
    vi.mocked(fileHandle.readFile).mockRejectedValue(new Error('read failed'))

    await expect(read(FILE, CWD)).rejects.toThrow('read failed')
    expect(fileHandle.close).toHaveBeenCalledTimes(1)
  })

  it('propagates ELOOP when the O_NOFOLLOW open fails', async () => {
    const { fileHandle, fileSystem, read } = setup()
    vi.mocked(fileSystem.open).mockRejectedValue(
      Object.assign(new Error('final symlink rejected'), { code: 'ELOOP' }),
    )

    await expect(read(FILE, CWD)).rejects.toMatchObject({ code: 'ELOOP' })
    expect(fileHandle.close).not.toHaveBeenCalled()
  })

  it('surfaces a file close error', async () => {
    const { fileHandle, read } = setup()
    vi.mocked(fileHandle.close).mockRejectedValue(new Error('close failed'))

    await expect(read(FILE, CWD)).rejects.toThrow('close failed')
    expect(fileHandle.readFile).toHaveBeenCalledTimes(1)
    expect(fileHandle.close).toHaveBeenCalledTimes(1)
  })
})
