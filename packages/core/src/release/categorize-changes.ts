import {
  type CategoryEvaluation,
  type ChangelogCategory,
  evaluateCategories,
  getChangelogCategories,
} from '../category-matching.ts'
import { changeForCategory } from '../change.ts'
import type { Change, ParsedConfig } from '../types.ts'

export const categorizeChanges = (params: {
  changes: Change[]
  config: Pick<ParsedConfig, 'categories'>
  evaluations?: ReadonlyMap<Change, CategoryEvaluation>
}): [Change[], (ChangelogCategory & { changes: Change[] })[]] => {
  const { changes, config, evaluations } = params
  const changelogCategories = getChangelogCategories(config.categories)
  const categorizedByCategory = new Map(
    changelogCategories.map((category) => [
      category,
      { ...category, changes: [] as Change[] },
    ]),
  )
  const uncategorizedChanges: Change[] = []

  for (const change of changes) {
    const evaluation =
      evaluations?.get(change) ??
      evaluateCategories(changeForCategory(change), config.categories)
    if (!evaluation.included) continue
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
