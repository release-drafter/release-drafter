export const trimTrailingSlashes = (value: string): string =>
  value.replace(/\/+$/, '')

export const stripBranchRefPrefix = (ref: string): string =>
  ref.replace(/^refs\/heads\//, '')

export const stripTagRefPrefix = (ref: string): string =>
  ref.replace(/^refs\/tags\//, '')
