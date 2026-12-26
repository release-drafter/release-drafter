import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { dump as dumpYaml, load as parseYaml } from 'js-yaml'
import { actionManifests } from './action-metadata-config.ts'

for (const metadata of Object.values(actionManifests)) {
  for (const path of metadata.paths) {
    const templatePath = join('src/scripts/action-metadata', path)
    const source = readFileSync(templatePath, 'utf8')
    let template: unknown
    try {
      template = parseYaml(source)
    } catch (error) {
      throw new Error(
        `Cannot generate invalid Action metadata from ${templatePath}`,
        { cause: error },
      )
    }
    if (!template || typeof template !== 'object' || Array.isArray(template)) {
      throw new Error(
        `Cannot generate Action metadata from non-mapping template ${templatePath}`,
      )
    }
    if ('inputs' in template || 'outputs' in template) {
      throw new Error(
        `Action metadata template ${templatePath} must not define generated inputs or outputs`,
      )
    }
    const generated = `${source.trimEnd()}\n${dumpYaml(
      { inputs: metadata.inputs, outputs: metadata.outputs },
      { lineWidth: -1, noRefs: true },
    )}`
    if (!existsSync(path) || generated !== readFileSync(path, 'utf8')) {
      writeFileSync(path, generated)
      console.log(`Updated ${path}`)
    }
  }
}
