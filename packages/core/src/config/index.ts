export type { ParsedConfig } from '../types.ts'
export {
  type CommonConfig,
  commonConfigDefinition,
  commonConfigSchema,
} from './common-config.schema.ts'
export {
  applyConfigDefaults,
  type CategoryConfig,
  type ChangeConditionConfig,
  type Config,
  categorySchemaDefaults,
  changeConditionSchema,
  changeConditionSchemaDefaults,
  configSchema,
  configSchemaDefaults,
  conventionalObjectDefaults,
  type ExclusiveConfig,
  type RawConfig,
  versionResolverDefaults,
} from './config.schema.ts'
export {
  type ConfigFile,
  configFileSchema,
  type ExtendsDeclaration,
  extendsDeclarationInputSchema,
  extendsDeclarationSchema,
  type MergeStrategy,
} from './extends.schema.ts'
export {
  ConfigLoadError,
  type ConfigTarget,
  type LoadAndMergeConfigOptions,
  type LoadConfigChainOptions,
  type LoadConfigOptions,
  loadAndMergeConfig,
  loadConfig,
  loadConfigChain,
  parseYaml,
} from './load-config.ts'
export * from './local-config-file.ts'
export { mergeInputAndConfig } from './merge-input-and-config.ts'
export { mergeSingularAndPlural, parseCategories } from './parse-categories.ts'
export { parseYamlDocument } from './parse-config-document.ts'
export { plainObject } from './plain-object.ts'
export { validateDrafterConfig } from './validate-config.ts'
