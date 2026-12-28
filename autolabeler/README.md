# Autolabeler

The Autolabeler action applies labels to pull requests from your Release Drafter
configuration and can optionally remove configured labels that no longer match.

```yaml
name: Auto Label

on:
  pull_request:
    types: [opened, reopened, synchronize, edited]
  # Use pull_request_target (without checking out untrusted PR code) or the
  # workflow_run pattern below to label pull requests from forks.

permissions:
  contents: read
  pull-requests: write

jobs:
  auto_label:
    runs-on: ubuntu-slim
    steps:
      - uses: release-drafter/release-drafter/autolabeler@v8
```

## Configuration

Add an `autolabeler` list (and optional `sync-labels: true`) to
`.github/release-drafter.yml` or a dedicated configuration file loaded via
`config-name`:

```yml
sync-labels: true
autolabeler:
  - labels: ['chore', 'documentation']
    files:
      - '*.md'
    branch:
      - '/docs{0,1}\/.+/'
  - labels: ['bug']
    stop-on-match: true
    branch:
      - '/fix\/.+/'
    title:
      - '/fix/i'
  - labels: ['enhancement']
    branch:
      - '/feature\/.+/'
    body:
      - '/JIRA-[0-9]{1,4}/'
  - labels: ['needs-triage', 'uncategorized']
    fallback: true
```

### Rule matching

- **Matchers:** `files` takes glob patterns; `branch`, `title`, and `body` take
  `/pattern/flags` regular expression literals (plain strings match literally).
  Each matcher is evaluated independently, and a rule matches if at least one
  matcher succeeds.
- **Labels:** Configure `labels` as a non-empty list of non-empty strings. The
  singular `label` key remains supported for backward compatibility. Each rule
  must define at least one of `labels` or `label`; if both are set, they are
  combined with `labels` first. Autolabeler deduplicates selected labels while
  preserving configuration order.
- **`stop-on-match`:** Rules run in configuration order. Setting
  `stop-on-match: true` stops evaluating later rules after that rule matches and
  adds all its labels, while retaining labels from earlier matches. A rule that
  does not match never stops evaluation. Default: `false`.
- **`fallback`:** Set `fallback: true` on at most one rule (with no matchers) to
  apply its labels when no ordinary rule matches. It runs after all ordinary
  rules regardless of its position in the list, including when it is the only
  rule. `fallback: true` and `stop-on-match: true` are mutually exclusive.
  Default: `false` (an ordinary rule without matchers never matches).
- Without a fallback rule (or with `autolabeler: []`), no matches add no labels.
  Existing labels on the pull request do not affect rule matching or fallback
  selection.

### Syncing labels (`sync-labels`)

Set top-level `sync-labels: true` (default `false`) to remove configured labels
that are not selected by the current run. Include the `edited` trigger in your
workflow so title and body edits re-evaluate labels (for example, changing a PR
title from `fix: ...` to `feat: ...` replaces `patch` with `minor`).

- Syncing manages labels from every valid rule, including fallback rules and
  rules skipped by `stop-on-match`.
- Matching an ordinary rule removes stale fallback labels; selecting the
  fallback removes stale ordinary labels.
- Labels outside the current valid rules are preserved, including labels whose
  rules were removed from config or skipped due to invalid regular expressions.
  An empty rule list removes no labels.
- Configured labels added manually are also managed. Label names are compared
  case-insensitively.
- `dry-run: true` logs proposed additions and removals without modifying labels.
  The `labels` output always contains the labels selected by the configuration.

## Inputs

| Input         | Default               | Description                                                                                                                                                                     |
| ------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `token`       | `${{ github.token }}` | Access token for GitHub API requests. See [Token permissions](../README.md#token-permissions).                                                                                  |
| `config-name` | `release-drafter.yml` | Configuration target. Relative paths start in `.github/`. See [Configuration loading](../docs/configuration-loading.md).                                                        |
| `dry-run`     | `false`               | Prevents label updates and logs the labels that would be added or removed.                                                                                                      |
| `pr-number`   | `""`                  | Pull request number to label. Fetches the pull request from GitHub instead of reading the event payload, enabling use on events such as `workflow_run` and `workflow_dispatch`. |

When `pr-number` is set, it must be a positive integer. Autolabeler fetches that
pull request from GitHub even if the workflow also has a `pull_request` event
payload. With default repository configuration resolution, configuration is
loaded from the trusted workflow ref (or the repository's default branch when
the workflow ref is a `refs/pull/...` ref), never from an untrusted pull request
head. Explicit `config-name` refs or `file:` targets still load from the
specified ref or workspace, so privileged workflows must keep any explicit
configuration source trusted.

## Outputs

| Output   | Description                                                  |
| -------- | ------------------------------------------------------------ |
| `number` | Pull request number that was evaluated.                      |
| `labels` | Comma-separated list of labels matched by the configuration. |

## Labeling fork pull requests with `workflow_run`

To label pull requests from forks without using `pull_request_target`, split
labeling into an unprivileged `pull_request` workflow that uploads the PR number
as an artifact and a `workflow_run` workflow on the default branch that verifies
the artifact against trusted `workflow_run` metadata before passing `pr-number`
to Autolabeler.

> [!IMPORTANT]
> An artifact uploaded by a fork's `pull_request` workflow is untrusted input.
> Validating only that `pr_number.txt` is a positive integer does not prove it
> refers to the pull request that triggered the run — a fork could upload
> another PR's number. Prefer `github.event.workflow_run.pull_requests` when
> GitHub populates it (same-repository PRs); for fork PRs where it is empty,
> verify the head repository, head branch, and head commit SHA and require a
> unique matching open PR before invoking Autolabeler.

```yaml
# .github/workflows/autolabeler-pr-number.yml
name: Save PR Number

on:
  pull_request:
    types: [opened, reopened, synchronize, edited]

permissions: {}

jobs:
  save_pr_number:
    runs-on: ubuntu-slim
    steps:
      - name: Write PR number
        run: printf '%s\n' '${{ github.event.pull_request.number }}' > pr_number.txt
      - uses: actions/upload-artifact@v7
        with:
          name: pr-number
          path: pr_number.txt
          retention-days: 1
```

```yaml
# .github/workflows/autolabeler-apply.yml
name: Apply PR Labels

on:
  workflow_run:
    workflows: ['Save PR Number']
    types: [completed]

permissions:
  contents: read

jobs:
  auto_label:
    if: >-
      github.event.workflow_run.event == 'pull_request' &&
      github.event.workflow_run.conclusion == 'success'
    permissions:
      actions: read
      contents: read
      pull-requests: write
    runs-on: ubuntu-slim
    steps:
      - uses: actions/download-artifact@v8
        with:
          name: pr-number
          github-token: ${{ secrets.GITHUB_TOKEN }}
          run-id: ${{ github.event.workflow_run.id }}
      - name: Verify PR number against workflow_run metadata
        id: pr-number
        uses: actions/github-script@v8
        with:
          script: |
            const fs = require('node:fs')
            const run = context.payload.workflow_run
            const raw = fs.readFileSync('pr_number.txt', 'utf8').trim()
            if (!/^[1-9][0-9]*$/.test(raw)) {
              core.setFailed('Invalid PR number')
              return
            }
            const pull_number = Number(raw)
            if (Array.isArray(run.pull_requests) && run.pull_requests.length > 0) {
              const matched = run.pull_requests.find((p) => p.number === pull_number)
              if (!matched) {
                core.setFailed('Artifact PR number is not associated with triggering workflow_run')
                return
              }
              core.setOutput('pr_number', String(matched.number))
              return
            }
            const headOwner = run.head_repository?.owner?.login
            const headRepo = run.head_repository?.full_name
            const headBranch = run.head_branch
            if (!headOwner || !headRepo || !headBranch) {
              core.setFailed('Missing trusted head metadata on workflow_run')
              return
            }
            const openPrs = await github.paginate(github.rest.pulls.list, {
              ...context.repo,
              state: 'open',
              head: `${headOwner}:${headBranch}`,
              per_page: 100,
            })
            const matches = openPrs.filter(
              (pr) =>
                pr.head.sha === run.head_sha &&
                pr.head.ref === headBranch &&
                pr.head.repo?.full_name === headRepo,
            )
            if (matches.length !== 1 || matches[0].number !== pull_number) {
              core.setFailed('Artifact PR number does not uniquely match triggering workflow_run')
              return
            }
            core.setOutput('pr_number', String(pull_number))
      - uses: release-drafter/release-drafter/autolabeler@v8
        with:
          pr-number: ${{ steps.pr-number.outputs.pr_number }}
```

You can also pass `pr-number` in a `workflow_dispatch` workflow to label a pull
request manually.
