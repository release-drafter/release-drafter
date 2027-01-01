import { execFileSync } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  autolabelerConfigDefaults,
  autolabelerRuleDefaults,
  configSchema as autolabelerConfigSchema,
} from '@release-drafter/autolabeler'
import {
  categorySchemaDefaults,
  changeConditionSchemaDefaults,
  configSchema as drafterConfigSchema,
  configSchemaDefaults,
  conventionalObjectDefaults,
  extendsDeclarationInputSchema,
  versionResolverDefaults,
} from '@release-drafter/core'
import type { JsonSchema, ToJsonSchema } from 'arktype'

// Only `plainObject` uses `.narrow()` (to reject JS arrays at runtime, which
// JSON Schema `type: "object"` already excludes). Config schemas carry no
// morphs, so any unexpected morph fails schema generation loudly.
const jsonSchemaFallback: ToJsonSchema.FallbackOption = {
  predicate: (ctx: ToJsonSchema.PredicateContext) => ctx.base,
}

type SchemaNode = Record<string, unknown>

const applyJsonSchemaDefaults = (
  objectSchema: SchemaNode | undefined,
  defaults: Record<string, unknown>,
) => {
  const properties = objectSchema?.properties as
    | Record<string, SchemaNode>
    | undefined
  if (!properties) {
    throw new Error('Expected object JSON schema with properties')
  }
  for (const [key, value] of Object.entries(defaults)) {
    const property = Object.hasOwn(properties, key)
      ? properties[key]
      : undefined
    if (!property) {
      throw new Error(`Default key "${key}" is missing from JSON schema`)
    }
    property.default = value
  }
}

const applyConditionSchemaDefaults = (conditionSchema: SchemaNode) => {
  applyJsonSchemaDefaults(conditionSchema, changeConditionSchemaDefaults)
  const properties = conditionSchema.properties as
    | Record<string, SchemaNode | undefined>
    | undefined
  const conventionalBranches = properties?.conventional?.anyOf as
    | SchemaNode[]
    | undefined
  const conventionalObject = conventionalBranches?.find(
    (branch) => branch.type === 'object',
  )
  if (!conventionalObject) {
    throw new Error(
      'Expected object branch in condition.conventional JSON schema',
    )
  }
  applyJsonSchemaDefaults(conventionalObject, conventionalObjectDefaults)
}

// `_extends` is normalized by the raw config-file schema and stripped while
// the config chain is composed. Add the same input schema here so editors
// validate the raw YAML users write.
export function generateDrafterJSONSchema(): JsonSchema.Object {
  const schema = drafterConfigSchema
    .merge({ '_extends?': extendsDeclarationInputSchema })
    .configure({
      title: 'JSON schema for Release Drafter yaml files',
    })
    .toJsonSchema({
      fallback: jsonSchemaFallback,
    }) as JsonSchema.Object

  applyJsonSchemaDefaults(schema, configSchemaDefaults)

  const properties = schema.properties as Record<string, SchemaNode | undefined>
  applyJsonSchemaDefaults(
    properties['version-resolver'],
    versionResolverDefaults,
  )

  const categoryItems = properties.categories?.items as SchemaNode | undefined
  applyJsonSchemaDefaults(categoryItems, categorySchemaDefaults)

  const categoryProperties = categoryItems?.properties as
    | Record<string, SchemaNode | undefined>
    | undefined
  const whenBranches = categoryProperties?.when?.anyOf as
    | SchemaNode[]
    | undefined
  const singleCondition = whenBranches?.find(
    (branch) => branch.type === 'object',
  )
  const conditionArray = whenBranches?.find((branch) => branch.type === 'array')
  if (!singleCondition || !conditionArray?.items) {
    throw new Error(
      'Expected object and array branches in categories[*].when JSON schema',
    )
  }
  applyConditionSchemaDefaults(singleCondition)
  applyConditionSchemaDefaults(conditionArray.items as SchemaNode)

  return schema
}

export function generateAutolabelerJSONSchema(): JsonSchema.Object {
  const schema = autolabelerConfigSchema
    .merge({ '_extends?': extendsDeclarationInputSchema })
    .configure({
      title: "JSON schema for Release Drafter's autolabeler action config.",
    })
    .toJsonSchema({
      fallback: jsonSchemaFallback,
    }) as JsonSchema.Object

  applyJsonSchemaDefaults(schema, autolabelerConfigDefaults)

  const autolabeler = schema.properties?.autolabeler as
    | { items?: SchemaNode }
    | undefined
  applyJsonSchemaDefaults(autolabeler?.items, autolabelerRuleDefaults)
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

function formatJson(filePath: string, content: unknown): string {
  const raw = JSON.stringify(content, null, 2)
  return execFileSync('vp', ['fmt', '--stdin-filepath', filePath], {
    input: raw,
    encoding: 'utf-8',
  })
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1] ?? '')).href) {
  const drafterSchema = generateDrafterJSONSchema()
  const autolabelerSchema = generateAutolabelerJSONSchema()
  const formattedDrafterSchema = formatJson(drafterFilePath, drafterSchema)
  const formattedAutolabelerSchema = formatJson(
    autolabelerFilePath,
    autolabelerSchema,
  )
  await Promise.all([
    writeFile(drafterFilePath, formattedDrafterSchema, {
      encoding: 'utf-8',
      flag: 'w',
    }),
    writeFile(alternateDrafterFilePath, formattedDrafterSchema, {
      encoding: 'utf-8',
      flag: 'w',
    }),
    writeFile(autolabelerFilePath, formattedAutolabelerSchema, {
      encoding: 'utf-8',
      flag: 'w',
    }),
  ])
}
