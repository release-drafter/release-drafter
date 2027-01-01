import { describe, expect, it, vi } from 'vite-plus/test'
import {
  createLocalConfigFileReader,
  type LocalConfigFileSystem,
} from './local-config-file.ts'

const CWD = '/checkout-link'
const FILE = '/checkout-link/configs/release.yml'
const CANONICAL_CWD = '/real/checkout'
const CANONICAL_FILE = '/real/checkout/configs/release.yml'

const setup = ({ contents = 'template: local\n' } = {}) => {
  const fileSystem = {
    realpath: vi.fn<LocalConfigFileSystem['realpath']>(async (path: string) => {
      if (path === CWD) return CANONICAL_CWD
      if (path === FILE) return CANONICAL_FILE
      throw new Error(`Unexpected path: ${path}`)
    }),
    readFile: vi.fn<LocalConfigFileSystem['readFile']>(async () => contents),
  } satisfies LocalConfigFileSystem
  return {
    fileSystem,
    read: createLocalConfigFileReader(fileSystem),
  }
}

describe('local config file reader', () => {
  it('resolves canonical paths within cwd and reads the canonical target', async () => {
    const { fileSystem, read } = setup()

    await expect(read(FILE, CWD)).resolves.toEqual({
      contents: 'template: local\n',
      canonicalCwd: CANONICAL_CWD,
      canonicalPath: CANONICAL_FILE,
    })

    expect(fileSystem.readFile).toHaveBeenCalledExactlyOnceWith(
      CANONICAL_FILE,
      { encoding: 'utf8' },
    )
  })

  it('rejects a symlink target resolving outside the canonical cwd without reading it', async () => {
    const { fileSystem, read } = setup()
    vi.mocked(fileSystem.realpath).mockImplementation(async (path: string) =>
      path === CWD ? CANONICAL_CWD : '/outside/configs/release.yml',
    )

    await expect(read(FILE, CWD)).rejects.toMatchObject({
      reason: 'outside-cwd',
    })
    expect(fileSystem.readFile).not.toHaveBeenCalled()
  })

  it('resolves cwd before the target path so missing-cwd errors are deterministic', async () => {
    const { fileSystem, read } = setup()
    vi.mocked(fileSystem.realpath).mockImplementation(async (path: string) => {
      if (path === CWD) {
        await new Promise((resolve) => setTimeout(resolve, 10))
        throw Object.assign(new Error('missing cwd'), {
          code: 'ENOENT',
          path: CWD,
        })
      }
      throw Object.assign(new Error('missing file'), {
        code: 'ENOENT',
        path: FILE,
      })
    })

    await expect(read(FILE, CWD)).rejects.toMatchObject({
      code: 'ENOENT',
      path: CWD,
    })
    expect(fileSystem.realpath).toHaveBeenCalledExactlyOnceWith(CWD)
  })
})
