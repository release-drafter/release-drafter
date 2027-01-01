import {
  type CategoryEvaluation,
  type ChangelogCategory,
  evaluateChanges,
  getChangelogCategories,
} from '#/category-matching.ts'
import type { Change, ParsedConfig } from '#/types.ts'

export const categorizeChanges = (params: {
  changes: Change[]
  config: Pick<ParsedConfig, 'categories'>
  evaluations?: ReadonlyMap<Change, CategoryEvaluation> | undefined
}): [Change[], (ChangelogCategory & { changes: Change[] })[]] => {
  const { changes, config, evaluations } = params
  const resolvedEvaluations =
    evaluations ?? evaluateChanges(changes, config.categories)
  const changelogCategories = getChangelogCategories(config.categories)
  const categorizedByCategory = new Map(
    changelogCategories.map((category) => [
      category,
      { ...category, changes: [] as Change[] },
    ]),
  )
  const uncategorizedChanges: Change[] = []

  for (const change of changes) {
    const evaluation = resolvedEvaluations.get(change)
    if (!evaluation?.included) continue
    if (evaluation.changelogCategories.length === 0) {
      uncategorizedChanges.push(change)
      continue
    }
    for (const matchedCategory of evaluation.changelogCategories) {
      categorizedByCategory.get(matchedCategory)?.changes.push(change)
    }
  }

  return [uncategorizedChanges, [...categorizedByCategory.values()]]
}
