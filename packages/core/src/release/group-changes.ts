import { comparePullRequestsByMergeOrder } from '#/change.ts'
import type { Logger } from '#/ports.ts'
import type { ParsedGroupChange, PullRequest } from '#/types.ts'
import { renderTemplate } from './render-template/index.ts'

export type ChangeGroup = {
  /** Members ordered from the oldest to the newest merged pull request. */
  pullRequests: PullRequest[]
  /** The newest member, used for every single-valued change template variable. */
  representative: PullRequest
  /**
   * The unescaped title: built from `title-template` for several members, the
   * original one otherwise.
   */
  title: string
}

/**
 * Groups pull requests whose titles match the same `group` of a `group-changes`
 * rule into a single changelog entry. Pull requests are neither mutated nor
 * reordered: a grouped entry takes the place of its newest member.
 */
export const groupChanges = (params: {
  pullRequests: PullRequest[]
  rules?: ParsedGroupChange[]
  logger?: Logger
}): ChangeGroup[] => {
  const { pullRequests, rules = [], logger } = params
  if (rules.length === 0)
    return pullRequests.map((pullRequest) => ({
      pullRequests: [pullRequest],
      representative: pullRequest,
      title: pullRequest.title,
    }))

  type Member = {
    pullRequest: PullRequest
    groups?: Record<string, string | undefined>
  }
  const buckets = new Map<
    string,
    { entries: [Member, ...Member[]]; rule?: ParsedGroupChange }
  >()

  for (const [index, pullRequest] of pullRequests.entries()) {
    const match = matchRule(pullRequest, rules)
    if (!match) {
      buckets.set(`ungrouped ${index}`, { entries: [{ pullRequest }] })
      continue
    }
    // The rule index keeps identical group values of different rules apart.
    const key = `rule ${match.index} ${JSON.stringify(match.values)}`
    const existing = buckets.get(key)
    if (existing) {
      existing.entries.push({ pullRequest, groups: match.groups })
      continue
    }
    buckets.set(key, {
      entries: [{ pullRequest, groups: match.groups }],
      rule: match.rule,
    })
  }

  const positions = new Map(
    pullRequests.map((pullRequest, index) => [pullRequest, index]),
  )

  return [...buckets.values()]
    .map(({ entries, rule }) => {
      if (entries.length === 1) {
        const { pullRequest } = entries[0]
        return {
          pullRequests: [pullRequest],
          representative: pullRequest,
          title: pullRequest.title,
        }
      }
      const grouped = [...entries].sort((a, b) =>
        comparePullRequestsByMergeOrder(a.pullRequest, b.pullRequest),
      )
      const oldest = grouped.at(0) ?? entries[0]
      const newest = grouped.at(-1) ?? oldest
      const representative = newest.pullRequest
      const groupedPullRequests = grouped.map(({ pullRequest }) => pullRequest)
      return {
        pullRequests: groupedPullRequests,
        representative,
        title: rule
          ? groupTitle({
              pullRequests: groupedPullRequests,
              oldestGroups: oldest.groups ?? {},
              newestGroups: newest.groups ?? {},
              rule,
              logger,
            })
          : representative.title,
      }
    })
    .sort(
      (a, b) =>
        (positions.get(a.representative) ?? 0) -
        (positions.get(b.representative) ?? 0),
    )
}

/**
 * Finds the first rule that matches and reads its grouping values. Changes are
 * grouped only when every grouping capture holds the same value, so a bump of
 * the same dependency in another submodule stays a change of its own.
 */
const matchRule = (pullRequest: PullRequest, rules: ParsedGroupChange[]) => {
  for (const [index, rule] of rules.entries()) {
    const groups = rule.pattern.exec(pullRequest.title)?.groups
    if (!groups) continue
    const values = rule.groupNames.map((name) => groups[name] ?? '')
    if (values.some((value) => value.trim()))
      return { values, groups, index, rule }
  }
  return undefined
}

const groupTitle = (params: {
  pullRequests: PullRequest[]
  oldestGroups: Record<string, string | undefined>
  newestGroups: Record<string, string | undefined>
  rule: ParsedGroupChange
  logger?: Logger
}) => {
  const { pullRequests, oldestGroups, newestGroups, rule, logger } = params
  const object: Record<string, string> = {}
  for (const name of rule.groupNames) {
    object[`$${name.toUpperCase()}`] = newestGroups[name] ?? ''
  }
  for (const name of rule.captureNames) {
    object[`$FIRST_${name.toUpperCase()}`] = oldestGroups[name] ?? ''
    object[`$LAST_${name.toUpperCase()}`] = newestGroups[name] ?? ''
  }
  const title = renderTemplate({ template: rule['title-template'], object })
  logger?.debug(
    `Grouped ${pullRequests.map(({ number }) => `#${number}`).join(', ')} into '${title}'`,
  )
  return title
}
