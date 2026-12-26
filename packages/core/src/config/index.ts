export type { ParsedConfig } from '../types.ts'
export {
  booleanOrStringBoolSchema,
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
  type LoadConfigChainOptions,
  type LoadConfigOptions,
  loadConfig,
  loadConfigChain,
  parseYaml,
} from './load-config.ts'
export * from './local-config-file.ts'
export { mergeInputAndConfig } from './merge-input-and-config.ts'
export { parseCategories } from './parse-categories.ts'
