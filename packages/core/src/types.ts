import type { Config } from './config/config-defaults.ts'
import type {
  LatestReleaseSetting,
  ParsedCategory,
  ParsedGroupChange,
  ParsedReplacer,
} from './contracts.ts'

export * from './contracts.ts'

export type PreviousReleaseConfig = Pick<
  Config,
  | 'commitish'
  | 'filter-by-commitish'
  | 'tag-prefix'
  | 'prerelease'
  | 'include-pre-releases'
  | 'filter-by-range'
>

export type ParsedConfig = Omit<
  Config,
  | 'exclude-labels'
  | 'include-labels'
  | 'include-paths'
  | 'exclude-paths'
  | 'version-resolver'
  | 'commitish'
  | 'latest'
  | 'prerelease'
  | 'replacers'
  | 'categories'
  | 'group-changes'
  | 'change-authors-exclude-bots'
  | 'change-authors-exclude-merge-commits'
  | 'preserve-manual-content'
  | 'use-linked-issues'
  | 'include-issues'
> & {
  commitish: string
  latest: LatestReleaseSetting
  prerelease: boolean
  replacers: ParsedReplacer[]
  categories: ParsedCategory[]
  'group-changes'?: ParsedGroupChange[]
  'change-authors-exclude-bots'?: boolean
  'change-authors-exclude-merge-commits'?: boolean
  'preserve-manual-content'?: boolean
  'use-linked-issues'?: boolean
  'include-issues'?: boolean
}
