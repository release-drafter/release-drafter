import type { AnnotationProperties } from '@actions/core'
import type { ConfigTarget } from '@release-drafter/core'

export const describeConfigTarget = (target: ConfigTarget) =>
  `${target.scheme}:${target.path} (${target.repository.owner}/${target.repository.name}${target.ref ? `@${target.ref}` : ''})`

/** Carries source locations without attaching external config to local files. */
export class ConfigError extends Error {
  readonly targets: ConfigTarget[]
  readonly position?: { line: number; col: number } | undefined

  constructor(
    message: string,
    targets: ConfigTarget[],
    position?: { line: number; col: number },
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.name = 'ConfigError'
    this.targets = targets
    this.position = position
  }

  /** Only annotate a single local source or one at the PR head being checked. */
  annotation(
    repo: { owner: string; repo: string },
    headRef: string,
  ): AnnotationProperties {
    const target = this.targets.length === 1 ? this.targets[0] : undefined
    const isLocal =
      target &&
      (target.scheme === 'file' ||
        (target.repository.owner === repo.owner &&
          target.repository.name === repo.repo &&
          target.ref === headRef))
    return {
      title: 'Invalid Release Drafter configuration',
      ...(isLocal ? { file: target.path } : {}),
      ...(isLocal && this.position
        ? { startLine: this.position.line, startColumn: this.position.col }
        : {}),
    }
  }
}
