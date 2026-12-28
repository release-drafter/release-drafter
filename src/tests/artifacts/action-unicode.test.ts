import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vite-plus/test'

const repositoryRoot = resolve(import.meta.dirname, '../../..')
const generatedDirectories = [
  resolve(repositoryRoot, 'dist/actions'),
  resolve(repositoryRoot, 'dist/chunks'),
]
const listFiles = (directory: string): string[] =>
  readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry)
    return statSync(path).isDirectory() ? listFiles(path) : [path]
  })

describe('bundled Action Unicode hygiene', () => {
  it('keeps hidden Unicode characters out of every action bundle', () => {
    // Match the hidden characters Renovate checks, including the YAML BOM.
    const hiddenUnicode =
      /[\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\u200b\u200c\ufeff\u200e\u200f\u202a-\u202e\u00ad]/u
    const generatedJavaScriptFiles = generatedDirectories
      .flatMap(listFiles)
      .filter((path) => path.endsWith('.js'))
    const offenders = generatedJavaScriptFiles
      .filter((path) => hiddenUnicode.test(readFileSync(path, 'utf8')))
      .map((path) => relative(repositoryRoot, path))

    expect(offenders).toEqual([])
  })
})
