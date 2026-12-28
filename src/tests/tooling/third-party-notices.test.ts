import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vite-plus/test'
import {
  isAllowedLicense,
  renderThirdPartyNotices,
  resolveBundledPackageDirectory,
  thirdPartyNoticesPlugin,
} from '#src/scripts/third-party-notices.ts'

const withFixture = (fn: (root: string) => void) => {
  const root = mkdtempSync(join(tmpdir(), 'release-drafter-notices-'))
  try {
    fn(root)
  } finally {
    rmSync(root, { force: true, recursive: true })
  }
}

const createPackage = (
  directory: string,
  manifest: Record<string, unknown>,
  files: Record<string, string> = {},
) => {
  mkdirSync(directory, { recursive: true })
  writeFileSync(join(directory, 'package.json'), JSON.stringify(manifest))
  for (const [name, content] of Object.entries(files)) {
    const filePath = join(directory, name)
    mkdirSync(join(filePath, '..'), { recursive: true })
    writeFileSync(filePath, content)
  }
}

describe('third-party notices plugin', () => {
  it('validates allowed SPDX identifiers and expressions', () => {
    expect(isAllowedLicense('MIT')).toBe(true)
    expect(isAllowedLicense('Apache-2.0')).toBe(true)
    expect(isAllowedLicense('BlueOak-1.0.0')).toBe(true)
    expect(isAllowedLicense('(MIT OR GPL-3.0)')).toBe(true)
    expect(isAllowedLicense('(MIT AND ISC)')).toBe(true)
    expect(isAllowedLicense('(MIT OR BSD-3-Clause) AND ISC')).toBe(true)
    expect(isAllowedLicense('ISC AND (GPL-3.0-only OR MIT)')).toBe(true)

    expect(isAllowedLicense('(MIT AND GPL-3.0)')).toBe(false)
    expect(
      isAllowedLicense('(GPL-3.0-only OR MIT OR ISC) AND GPL-3.0-only'),
    ).toBe(false)
    expect(isAllowedLicense('(MIT OR ISC')).toBe(false)
    expect(isAllowedLicense('MIT) OR ISC')).toBe(false)
    expect(isAllowedLicense('GPL-3.0')).toBe(false)
    expect(isAllowedLicense('')).toBe(false)
    expect(isAllowedLicense(undefined)).toBe(false)
  })

  it('resolves third-party packages across nested and workspace-local node_modules while skipping workspace symlinks and virtual modules', () => {
    withFixture((root) => {
      const workspacesDir = join(root, 'packages')
      const workspacePkg = join(workspacesDir, 'core')
      createPackage(workspacePkg, { name: '@release-drafter/core' })
      mkdirSync(join(root, 'node_modules/@release-drafter'), {
        recursive: true,
      })
      symlinkSync(
        workspacePkg,
        join(root, 'node_modules/@release-drafter/core'),
        process.platform === 'win32' ? 'junction' : 'dir',
      )

      const workspaceLocalThirdParty = join(
        workspacesDir,
        'github-adapter/node_modules/@octokit/plugin-paginate-rest',
      )
      createPackage(
        workspaceLocalThirdParty,
        {
          name: '@octokit/plugin-paginate-rest',
          version: '16.0.0',
          license: 'MIT',
        },
        { 'dist-src/index.js': 'export const paginate = () => {}\n' },
      )

      const nestedPkg = join(root, 'node_modules/outer/node_modules/@scope/pkg')
      createPackage(
        nestedPkg,
        { name: '@scope/pkg', version: '1.2.3', license: 'MIT' },
        {
          'dist/esm/package.json': JSON.stringify({ type: 'module' }),
          'dist/esm/index.js': 'export const x = 1\n',
        },
      )

      expect(resolveBundledPackageDirectory('\0virtual:mod')).toBeUndefined()
      expect(
        resolveBundledPackageDirectory('virtual:~arktype/x'),
      ).toBeUndefined()
      expect(
        resolveBundledPackageDirectory(join(root, 'src/index.ts')),
      ).toBeUndefined()
      expect(
        resolveBundledPackageDirectory(
          join(root, 'node_modules/@release-drafter/core/dist/index.js'),
        ),
      ).toBeUndefined()
      expect(
        resolveBundledPackageDirectory(
          join(workspaceLocalThirdParty, 'dist-src/index.js'),
        ),
      ).toBe(workspaceLocalThirdParty)
      expect(
        resolveBundledPackageDirectory(
          `${join(nestedPkg, 'dist/esm/index.js')}?commonjs-proxy`,
        ),
      ).toBe(nestedPkg)
    })
  })

  it('renders sorted third-party notices with LICENSE and NOTICE texts and deduplicates identical copies', () => {
    withFixture((root) => {
      const pkgA = join(root, 'node_modules/alpha')
      const pkgB = join(root, 'node_modules/@scope/beta')
      const pkgBDup = join(root, 'node_modules/alpha/node_modules/@scope/beta')
      createPackage(
        pkgA,
        { name: 'alpha', version: '1.0.0', license: 'Apache-2.0' },
        {
          'index.js': '',
          LICENSE: 'Apache License 2.0\n',
          NOTICE: 'Alpha Notice\n',
        },
      )
      createPackage(
        pkgB,
        { name: '@scope/beta', version: '2.0.0', license: 'MIT' },
        { 'index.js': '', 'LICENSE.md': 'MIT License Beta\n' },
      )
      createPackage(
        pkgBDup,
        { name: '@scope/beta', version: '2.0.0', license: 'MIT' },
        { 'index.js': '', 'LICENSE.md': 'MIT License Beta\n' },
      )

      const rendered = renderThirdPartyNotices([
        join(pkgA, 'index.js'),
        join(pkgB, 'index.js'),
        join(pkgBDup, 'index.js'),
      ])

      expect(rendered.indexOf('@scope/beta (MIT)')).toBeGreaterThan(-1)
      expect(rendered.indexOf('alpha (Apache-2.0)')).toBeGreaterThan(
        rendered.indexOf('@scope/beta (MIT)'),
      )
      expect(rendered.match(/@scope\/beta \(MIT\)/g)).toHaveLength(1)
      expect(rendered).toContain('MIT License Beta')
      expect(rendered).toContain('Apache License 2.0\nAlpha Notice')
    })
  })

  it('rejects disallowed licenses and missing LICENSE files', () => {
    withFixture((root) => {
      const badLicense = join(root, 'node_modules/gpl-pkg')
      createPackage(
        badLicense,
        { name: 'gpl-pkg', version: '1.0.0', license: 'GPL-3.0' },
        { 'index.js': '', LICENSE: 'GPL' },
      )
      expect(() =>
        renderThirdPartyNotices([join(badLicense, 'index.js')]),
      ).toThrow(/disallowed or missing license: GPL-3\.0/)

      const missingLicense = join(root, 'node_modules/no-license-file')
      createPackage(
        missingLicense,
        { name: 'no-license-file', version: '1.0.0', license: 'MIT' },
        { 'index.js': '' },
      )
      expect(() =>
        renderThirdPartyNotices([join(missingLicense, 'index.js')]),
      ).toThrow(/has no LICENSE file/)
    })
  })

  it('supports both asset emission (fileName) and direct file output (outputPath)', () => {
    withFixture((root) => {
      const pkg = join(root, 'node_modules/sample')
      createPackage(
        pkg,
        { name: 'sample', version: '1.0.0', license: 'ISC' },
        { 'index.js': '', LICENSE: 'ISC License Sample\n' },
      )
      const bundle = {
        'index.js': { type: 'chunk', moduleIds: [join(pkg, 'index.js')] },
        'asset.txt': { type: 'asset' },
      }

      const emitFile =
        vi.fn<
          (asset: { type: 'asset'; fileName: string; source: string }) => void
        >()
      const assetPlugin = thirdPartyNoticesPlugin({
        fileName: 'THIRD_PARTY_NOTICES',
      })
      assetPlugin.generateBundle.call({ emitFile }, {}, bundle)
      expect(emitFile).toHaveBeenCalledWith({
        type: 'asset',
        fileName: 'THIRD_PARTY_NOTICES',
        source: expect.stringContaining('sample (ISC)'),
      })

      const outputPath = join(root, 'THIRD_PARTY_NOTICES')
      const filePlugin = thirdPartyNoticesPlugin({
        outputPath,
      })
      filePlugin.generateBundle.call(
        {
          emitFile:
            vi.fn<
              (asset: {
                type: 'asset'
                fileName: string
                source: string
              }) => void
            >(),
        },
        {},
        bundle,
      )
      filePlugin.writeBundle()
      expect(readFileSync(outputPath, 'utf8')).toContain('ISC License Sample')
    })
  })
})
