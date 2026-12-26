import { execFileSync } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { configSchema as autolabelerConfigSchema } from '@release-drafter/autolabeler'
import {
  changeConditionSchema,
  configSchema as drafterConfigSchema,
  extendsDeclarationInputSchema,
} from '@release-drafter/core'
import type { JsonSchema, ToJsonSchema } from 'arktype'

const jsonSchemaFallback: ToJsonSchema.FallbackOption = {
  predicate: (ctx: ToJsonSchema.PredicateContext) => ctx.base,
  morph: (ctx: ToJsonSchema.MorphContext) => ctx.base,
}

const stripSchemaKeyword = (schema: JsonSchema): JsonSchema => {
  if (typeof schema === 'boolean') return schema
  const { $schema: _schema, ...rest } = schema
  return rest
}

// `_extends` is normalized by the raw config-file schema and stripped while
// the config chain is composed. Add the same input schema here so editors
// validate the raw YAML users write.
function generateDrafterJSONSchema(): JsonSchema.Object {
  const schema = drafterConfigSchema
    .merge({ '_extends?': extendsDeclarationInputSchema })
    .configure({
      title: 'JSON schema for Release Drafter yaml files',
    })
    .toJsonSchema({
      fallback: jsonSchemaFallback,
    }) as JsonSchema.Object
  const conditionSchema = stripSchemaKeyword(
    changeConditionSchema.toJsonSchema({ fallback: jsonSchemaFallback }),
  )

  const categories = schema.properties?.categories as
    | {
        items?: {
          properties?: {
            when?: { default?: unknown; anyOf?: unknown[] }
          }
        }
      }
    | undefined
  if (categories?.items?.properties?.when) {
    categories.items.properties.when = {
      default: [],
      anyOf: [conditionSchema, { type: 'array', items: conditionSchema }],
    }
  }
  const latest = schema.properties?.latest as { anyOf?: unknown[] } | undefined
  if (latest?.anyOf) {
    latest.anyOf = [...latest.anyOf, { type: 'string', const: 'legacy' }]
  }
  return schema
}

function generateAutolabelerJSONSchema(): JsonSchema.Object {
  const schema = autolabelerConfigSchema
    .merge({ '_extends?': extendsDeclarationInputSchema })
    .configure({
      title: "JSON schema for Release Drafter's autolabeler action config.",
    })
    .toJsonSchema({
      fallback: jsonSchemaFallback,
    }) as JsonSchema.Object

  const autolabeler = schema.properties?.autolabeler as
    | { items?: Record<string, unknown> }
    | undefined
  if (autolabeler?.items) {
    autolabeler.items.anyOf = [
      { required: ['label'] },
      { required: ['labels'] },
    ]
  }
  return schema
}

const drafterFilePath = resolve(
  import.meta.dirname,
  '../..',
  'drafter',
  'schema.json',
)

// Also place in root folder for json schema store to keep working
// see https://github.com/SchemaStore/schemastore/pull/895
const alternateDrafterFilePath = resolve(
  import.meta.dirname,
  '../..',
  'schema.json',
)

const autolabelerFilePath = resolve(
  import.meta.dirname,
  '../..',
  'autolabeler',
  'schema.json',
)

async function writeFormatted(filePath: string, content: unknown) {
  const raw = JSON.stringify(content, null, 2)
  const formatted = execFileSync('vp', ['fmt', '--stdin-filepath', filePath], {
    input: raw,
    encoding: 'utf-8',
  })
  await writeFile(filePath, formatted, { encoding: 'utf-8', flag: 'w' })
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1] ?? '')).href) {
  const drafterSchema = generateDrafterJSONSchema()
  const autolabelerSchema = generateAutolabelerJSONSchema()
  if (process.argv.includes('--print')) {
    process.stdout.write(
      JSON.stringify({
        drafter: drafterSchema,
        autolabeler: autolabelerSchema,
      }),
    )
  } else {
    await writeFormatted(drafterFilePath, drafterSchema)
    await writeFormatted(alternateDrafterFilePath, drafterSchema)
    await writeFormatted(autolabelerFilePath, autolabelerSchema)
  }
}
