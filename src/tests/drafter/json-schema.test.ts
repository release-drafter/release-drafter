import type { JsonSchema } from 'arktype'
import { beforeAll, describe, expect, it } from 'vite-plus/test'
import {
  generateAutolabelerJSONSchema,
  generateDrafterJSONSchema,
} from '#src/scripts/json-schema.ts'

let drafterSchema: JsonSchema.Object
let autolabelerSchema: JsonSchema.Object

describe('JSON schema', () => {
  beforeAll(() => {
    drafterSchema = generateDrafterJSONSchema()
    autolabelerSchema = generateAutolabelerJSONSchema()
  })
  it('should expose pure boolean and legacy choices on config options', () => {
    const latest = drafterSchema.properties?.latest as
      | { anyOf?: unknown[] }
      | undefined
    const prerelease = drafterSchema.properties?.prerelease as
      | { type?: unknown }
      | undefined
    const includePreReleases = drafterSchema.properties?.[
      'include-pre-releases'
    ] as { type?: unknown } | undefined
    const preserveManualContent = drafterSchema.properties?.[
      'preserve-manual-content'
    ] as { type?: unknown; default?: unknown } | undefined

    expect(latest?.anyOf).toEqual(
      expect.arrayContaining([
        { type: 'boolean' },
        { type: 'string', const: 'legacy' },
      ]),
    )
    expect(latest?.anyOf).toHaveLength(2)
    expect(prerelease).toMatchObject({ type: 'boolean' })
    expect(includePreReleases).toMatchObject({ type: 'boolean' })
    expect(
      drafterSchema.properties?.['discussion-category-name'],
    ).toMatchObject({ type: 'string' })
    expect(preserveManualContent).toMatchObject({
      type: 'boolean',
      default: false,
    })
    expect(drafterSchema.properties?.['use-linked-issues']).toMatchObject({
      type: 'boolean',
    })
    expect(drafterSchema.properties?.['issue-template']).toMatchObject({
      type: 'string',
    })
  })

  it('should not emit a non-standard id keyword on the autolabeler schema', () => {
    expect(autolabelerSchema).not.toHaveProperty('id')
  })

  it('exposes compatible labels, stop defaults and an optional fallback', () => {
    const schema = autolabelerSchema
    const ruleProperties = {
      labels: {
        type: 'array',
        minItems: 1,
        items: { type: 'string', minLength: 1 },
      },
      label: { type: 'string', minLength: 1 },
      'stop-on-match': { type: 'boolean', default: false },
      fallback: { type: 'boolean', default: false },
    }
    expect(schema).toMatchObject({
      required: ['autolabeler'],
      properties: {
        'sync-labels': { type: 'boolean', default: false },
        autolabeler: {
          type: 'array',
          items: {
            type: 'object',
            properties: ruleProperties,
            anyOf: [{ required: ['label'] }, { required: ['labels'] }],
          },
        },
      },
    })
    expect(schema.properties?.autolabeler).not.toHaveProperty('minItems')
    expect(schema.properties).not.toHaveProperty('fallback-label')
  })

  /**
   * Fields with defaults should not be required in the JSON schema. YAML LSPs
   * use the JSON schema to validate config files, and marking defaulted fields
   * as required causes false validation errors.
   *
   * @see https://github.com/release-drafter/release-drafter/issues/1534
   */
  it('should not mark fields with defaults as required', () => {
    const schema = drafterSchema

    const properties = schema.properties as Record<
      string,
      { default?: unknown } | undefined
    >
    const required = schema.required ?? []

    const requiredWithDefaults = required.filter((key) => {
      const property = properties[key]
      return property !== undefined && 'default' in property
    })

    expect(
      requiredWithDefaults,
      `These fields have defaults but are marked as required: ${requiredWithDefaults.join(', ')}`,
    ).toEqual([])
  })

  it('should not mark nested fields with defaults as required', () => {
    const schema = drafterSchema

    const categories = schema.properties as Record<
      string,
      | {
          items?: {
            required?: string[]
            properties?: Record<string, { default?: unknown } | undefined>
          }
        }
      | undefined
    >
    const categoryItems = categories.categories?.items
    expect(
      categoryItems,
      'Expected categories.categories.items to exist in schema',
    ).toBeDefined()
    const required = categoryItems?.required ?? []
    const properties = categoryItems?.properties
    expect(
      properties,
      'Expected categories.categories.items.properties to exist in schema',
    ).toBeDefined()
    if (!properties) return

    const requiredWithDefaults = required.filter((key) => {
      const property = properties[key]
      return property !== undefined && 'default' in property
    })

    expect(
      requiredWithDefaults,
      `Category item fields have defaults but are marked as required: ${requiredWithDefaults.join(', ')}`,
    ).toEqual([])
  })

  /**
   * `_extends` never reaches the config schema, it is stripped while the config
   * chain is composed. The JSON schema validates the raw YAML a user writes, so
   * both of its forms have to be exposed there.
   */
  it('should expose both forms of the optional _extends key', () => {
    const schema = drafterSchema
    const properties = schema.properties as Record<
      string,
      | {
          anyOf?: Array<{
            type?: string
            minLength?: number
            required?: string[]
            additionalProperties?: boolean
            properties?: Record<
              string,
              | {
                  type?: string
                  minLength?: number
                  pattern?: string
                  additionalProperties?: { enum?: string[] }
                  anyOf?: Array<{
                    type?: string
                    additionalProperties?: { enum?: string[] }
                  }>
                }
              | undefined
            >
          }>
        }
      | undefined
    >
    const required = schema.required ?? []

    expect(required).not.toContain('_extends')

    const forms = properties._extends?.anyOf
    expect(forms, 'Expected _extends to allow more than one form').toBeDefined()

    const stringForm = forms?.find((form) => form.type === 'string')
    // Empty strings are accepted as a backwards-compatible no-op.
    expect(stringForm).toMatchObject({ type: 'string' })

    expect(forms).toContainEqual({ type: 'null' })

    const mappingForm = forms?.find((form) => form.type === 'object')
    expect(mappingForm?.required).toEqual(['from'])
    // composition errors on unknown keys, so editors should flag them too
    expect(mappingForm?.additionalProperties).toBe(false)
    expect(mappingForm?.properties?.from).toMatchObject({
      type: 'string',
      pattern: '\\S',
    })
    const strategyForms = mappingForm?.properties?.strategy?.anyOf
    const strategyMapping = strategyForms?.find(
      (form) => form.type === 'object',
    )
    expect(strategyMapping?.additionalProperties).toMatchObject({
      enum: ['append', 'override', 'prepend'],
    })
    expect(strategyForms).toContainEqual({ type: 'null' })
  })

  it('should expose when path and exclude-label fields in the category condition JSON schema', () => {
    const schema = drafterSchema
    const properties = schema.properties as Record<
      string,
      | {
          items?: {
            properties?: Record<
              string,
              | {
                  anyOf?: Array<{
                    type?: string
                    items?: {
                      properties?: Record<
                        string,
                        {
                          type?: string
                          minLength?: number
                        }
                      >
                    }
                    properties?: Record<
                      string,
                      {
                        type?: string
                        minLength?: number
                      }
                    >
                  }>
                }
              | undefined
            >
          }
        }
      | undefined
    >
    const whenAnyOf = properties.categories?.items?.properties?.when?.anyOf

    expect(
      whenAnyOf,
      'Expected categories[*].when.anyOf to exist',
    ).toBeDefined()

    const singleConditionSchema = whenAnyOf?.find(
      (entry) => entry.type === 'object',
    )
    const multipleConditionsSchema = whenAnyOf?.find(
      (entry) => entry.type === 'array',
    )?.items

    expect(singleConditionSchema?.properties?.path).toMatchObject({
      type: 'string',
      minLength: 1,
    })
    expect(singleConditionSchema?.properties?.paths).toMatchObject({
      type: 'array',
    })
    expect(singleConditionSchema?.properties?.['exclude-label']).toMatchObject({
      type: 'string',
      minLength: 1,
    })
    expect(singleConditionSchema?.properties?.['exclude-labels']).toMatchObject(
      {
        type: 'array',
        default: [],
      },
    )
    expect(
      singleConditionSchema?.properties?.['exclude-labels-mode'],
    ).toMatchObject({
      enum: ['all', 'any'],
      default: 'any',
    })
    expect(multipleConditionsSchema?.properties?.path).toMatchObject({
      type: 'string',
      minLength: 1,
    })
    expect(multipleConditionsSchema?.properties?.paths).toMatchObject({
      type: 'array',
    })
    expect(
      multipleConditionsSchema?.properties?.['exclude-label'],
    ).toMatchObject({
      type: 'string',
      minLength: 1,
    })
    expect(
      multipleConditionsSchema?.properties?.['exclude-labels'],
    ).toMatchObject({
      type: 'array',
      default: [],
    })
    expect(
      multipleConditionsSchema?.properties?.['exclude-labels-mode'],
    ).toMatchObject({
      enum: ['all', 'any'],
      default: 'any',
    })
  })

  it('should expose include-issues, issue-template, and when.change-type(s) in the JSON schema', () => {
    const properties = drafterSchema.properties as Record<
      string,
      Record<string, unknown>
    >
    expect(properties['include-issues']).toMatchObject({
      type: 'boolean',
      default: false,
    })
    expect(properties['issue-template']).toMatchObject({ type: 'string' })

    const whenAnyOf = (
      properties.categories as
        | {
            items?: {
              properties?: {
                when?: {
                  anyOf?: Array<{
                    type?: string
                    properties?: Record<string, unknown>
                    items?: { properties?: Record<string, unknown> }
                  }>
                }
              }
            }
          }
        | undefined
    )?.items?.properties?.when?.anyOf
    const single = whenAnyOf?.find((entry) => entry.type === 'object')
    const multiple = whenAnyOf?.find((entry) => entry.type === 'array')?.items

    for (const condition of [single, multiple]) {
      expect(condition?.properties?.['change-type']).toMatchObject({
        enum: ['commit', 'issue', 'pull-request'],
      })
      expect(condition?.properties?.['change-types']).toMatchObject({
        type: 'array',
        items: { enum: ['commit', 'issue', 'pull-request'] },
      })
    }
  })
})
