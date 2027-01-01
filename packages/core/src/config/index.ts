export type { ParsedConfig } from '../types.ts'
export {
  type CommonConfig,
  commonConfigDefinition,
  commonConfigSchema,
} from './common-config.schema.ts'
export {
  applyConfigDefaults,
  type Config,
  categorySchemaDefaults,
  changeConditionSchemaDefaults,
  configSchemaDefaults,
  conventionalObjectDefaults,
  versionResolverDefaults,
} from './config-defaults.ts'
export {
  changeConditionSchema,
  configSchema,
  type RawConfig,
} from './config.schema.ts'
export {
  configFileSchema,
  extendsDeclarationInputSchema,
} from './extends.schema.ts'
export {
  ConfigLoadError,
  type ConfigTarget,
  loadAndMergeConfig,
  loadConfigChain,
} from './load-config.ts'
export * from './local-config-file.ts'
export { mergeInputAndConfig } from './merge-input-and-config.ts'
export { mergeSingularAndPlural, parseCategories } from './parse-categories.ts'
export { parseYamlDocument } from './parse-config-document.ts'
export { plainObject } from './plain-object.ts'
export { validateDrafterConfig } from './validate-config.ts'
