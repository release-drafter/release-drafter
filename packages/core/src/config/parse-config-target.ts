import { posix } from 'node:path'
import { stripBranchRefPrefix, trimTrailingSlashes } from '../adapter/refs.ts'
import type { Repository } from '../types.ts'

type ConfigScheme = 'file' | 'github'

export type ConfigTarget = {
  scheme: ConfigScheme
  repository: Repository
  path: string
  ref?: string
}

export type ParsedTarget = ConfigTarget & {
  hasExplicitRepository: boolean
  alternatives?: ConfigTarget[]
}

export const sameRepository = (left: Repository, right: Repository): boolean =>
  left.owner === right.owner &&
  left.name === right.name &&
  trimTrailingSlashes(left.serverUrl) === trimTrailingSlashes(right.serverUrl)

export const describeTarget = (target: ConfigTarget): string => {
  const repository = `${target.repository.owner}/${target.repository.name}`
  const ref = target.ref ? `@${target.ref}` : ''
  return `${target.scheme}:${repository}:${target.path}${ref}`
}

export const safeTargetText = (target: string): string => {
  const withoutQuery = target.replace(/[?#].*$/, '')
  return withoutQuery.replace(/^(https?:\/\/)[^/@]+@/i, '$1')
}

const targetError = (target: string, detail: string): Error =>
  new Error(
    `Invalid config target "${safeTargetText(target)}": ${detail} Expected [github:][[owner/]repo:]filepath[@ref], file:relative/path, or a matching repository blob URL.`,
  )

const parseBlobUrl = (
  target: string,
  repository: Repository,
): ParsedTarget | undefined => {
  if (!/^https?:\/\//i.test(target)) return undefined

  let targetUrl: URL
  let serverUrl: URL
  try {
    targetUrl = new URL(target)
    serverUrl = new URL(repository.serverUrl)
  } catch {
    throw targetError(target, 'The URL is malformed.')
  }

  if (targetUrl.origin !== serverUrl.origin) {
    throw targetError(
      target,
      'The URL origin does not match the repository server.',
    )
  }

  const serverPrefix = serverUrl.pathname.replace(/^\/+|\/+$/g, '')
  const targetParts = targetUrl.pathname.split('/').filter(Boolean)
  const prefixParts = serverPrefix ? serverPrefix.split('/') : []
  if (!prefixParts.every((part, index) => targetParts[index] === part)) {
    throw targetError(
      target,
      'The URL path does not match the repository server.',
    )
  }

  const parts = targetParts.slice(prefixParts.length)
  if (parts.length < 5 || parts[2] !== 'blob') {
    throw targetError(target, 'The URL must be a repository blob URL.')
  }

  const [owner, name, , ...refAndPathParts] = parts
  if (!owner || !name || refAndPathParts.length < 2) {
    throw targetError(
      target,
      'The blob URL is missing a repository, ref, or path.',
    )
  }

  const targetRepository = {
    owner: decodeURIComponent(owner),
    name: decodeURIComponent(name),
    serverUrl: trimTrailingSlashes(repository.serverUrl),
  }
  const decodedParts = refAndPathParts.map((part) => decodeURIComponent(part))
  const candidates = decodedParts.slice(0, -1).map((_, splitIndex) => ({
    scheme: 'github' as const,
    repository: targetRepository,
    path: `/${decodedParts.slice(splitIndex + 1).join('/')}`,
    ref: stripBranchRefPrefix(decodedParts.slice(0, splitIndex + 1).join('/')),
  }))
  const [primary, ...alternatives] = candidates
  return {
    ...primary,
    hasExplicitRepository: true,
    alternatives,
  }
}

export const parseConfigTarget = (
  value: string,
  context: Pick<ConfigTarget, 'repository' | 'ref'>,
): ParsedTarget => {
  const target = value.trim()
  if (!target) throw targetError(value, 'The target is blank.')
  if (/\s/.test(target)) throw targetError(target, 'Spaces are not allowed.')

  const blobTarget = parseBlobUrl(target, context.repository)
  if (blobTarget) return blobTarget

  const scheme: ConfigScheme = target.startsWith('file:') ? 'file' : 'github'
  let body = target
  if (body.startsWith('file:')) body = body.slice('file:'.length)
  else if (body.startsWith('github:')) body = body.slice('github:'.length)

  const inheritedRef =
    context.ref !== undefined ? stripBranchRefPrefix(context.ref) : undefined

  if (scheme === 'file') {
    if (!body) throw targetError(target, 'The local path is missing.')
    if (body.includes(':') || body.includes('@')) {
      throw targetError(
        target,
        'Local targets cannot contain repository or ref specifiers.',
      )
    }
    return {
      scheme,
      repository: context.repository,
      path: body,
      ref: inheritedRef,
      hasExplicitRepository: false,
    }
  }

  const colonIndex = body.indexOf(':')
  if (colonIndex !== body.lastIndexOf(':')) {
    throw targetError(target, '":" may be specified at most once.')
  }

  let repositorySpecifier: string | undefined
  let pathAndRef = body
  if (colonIndex >= 0) {
    repositorySpecifier = body.slice(0, colonIndex)
    pathAndRef = body.slice(colonIndex + 1)
    if (!repositorySpecifier) {
      throw targetError(target, 'The repository specifier is missing.')
    }
  } else {
    const atIndex = body.lastIndexOf('@')
    const withoutRef = atIndex >= 0 ? body.slice(0, atIndex) : body
    const basename = withoutRef.split('/').at(-1) ?? ''
    if (basename === '.github' || !basename.includes('.')) {
      repositorySpecifier = withoutRef
      pathAndRef = atIndex >= 0 ? body.slice(atIndex) : ''
    }
  }

  let targetRepository = context.repository
  if (repositorySpecifier !== undefined) {
    const repositoryParts = repositorySpecifier.split('/')
    if (
      repositoryParts.length > 2 ||
      repositoryParts.some((part) => part.length === 0)
    ) {
      throw targetError(
        target,
        'The repository must be `repo` or `owner/repo`.',
      )
    }
    targetRepository = {
      owner:
        repositoryParts.length === 2
          ? repositoryParts[0]
          : context.repository.owner,
      name:
        repositoryParts.length === 2 ? repositoryParts[1] : repositoryParts[0],
      serverUrl: trimTrailingSlashes(context.repository.serverUrl),
    }
  }

  const atIndex = pathAndRef.lastIndexOf('@')
  if (atIndex !== pathAndRef.indexOf('@')) {
    throw targetError(target, '"@" may be specified at most once.')
  }

  const path = atIndex >= 0 ? pathAndRef.slice(0, atIndex) : pathAndRef
  const explicitRef = atIndex >= 0 ? pathAndRef.slice(atIndex + 1) : undefined
  if (atIndex >= 0 && !explicitRef) {
    throw targetError(target, 'The ref specifier is empty.')
  }

  return {
    scheme,
    repository: targetRepository,
    path,
    ref:
      (explicitRef !== undefined
        ? stripBranchRefPrefix(explicitRef)
        : undefined) ??
      (sameRepository(targetRepository, context.repository)
        ? inheritedRef
        : undefined),
    hasExplicitRepository: repositorySpecifier !== undefined,
  }
}

export const normalizeRepositoryPath = (
  target: ConfigTarget,
  parent?: ConfigTarget,
): string => {
  const rawPath = target.path.replaceAll('\\', '/')
  let normalized: string

  if (rawPath.startsWith('/')) {
    normalized = posix.normalize(rawPath).replace(/^\/+/, '')
  } else if (
    parent &&
    sameRepository(target.repository, parent.repository) &&
    target.ref === parent.ref
  ) {
    normalized = posix.normalize(
      posix.join(posix.dirname(parent.path.replaceAll('\\', '/')), rawPath),
    )
  } else {
    const trimmed = rawPath.replace(/^(?:\.\/)+/, '')
    normalized = posix.normalize(
      trimmed.startsWith('.github/') ? trimmed : posix.join('.github', rawPath),
    )
  }

  if (!normalized || normalized === '..' || normalized.startsWith('../')) {
    throw new Error(
      `Repository config path escapes the repository for ${describeTarget(target)}.`,
    )
  }
  return normalized
}
