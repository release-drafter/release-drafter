# Comment action

The Comment action notifies resolved issues when a release is published,
consuming the `pull_requests` (or `issues`), `tag_name`, and `html_url` outputs
from Release Drafter.

Running it in a separate job after Release Drafter keeps release publication
least-privilege (`contents: write`, `pull-requests: read`) and ensures a
transient commenting failure never blocks release publication.

```yaml
jobs:
  release:
    runs-on: ubuntu-slim
    permissions:
      contents: write
      pull-requests: read
    outputs:
      pull_requests: ${{ steps.release.outputs.pull_requests }}
      tag_name: ${{ steps.release.outputs.tag_name }}
      html_url: ${{ steps.release.outputs.html_url }}
    steps:
      - uses: release-drafter/release-drafter@v8
        id: release
        with:
          publish: true

  comment:
    needs: release
    if: >-
      !cancelled() &&
      needs.release.outputs.tag_name != '' &&
      needs.release.outputs.html_url != '' &&
      needs.release.outputs.pull_requests != '' &&
      needs.release.outputs.pull_requests != '[]'
    runs-on: ubuntu-slim
    permissions:
      issues: write
      pull-requests: read
    concurrency:
      group: release-comments-${{ needs.release.outputs.tag_name }}
      cancel-in-progress: false
    steps:
      - uses: release-drafter/release-drafter/comment@v8
        with:
          pull-requests: ${{ needs.release.outputs.pull_requests }}
          tag-name: ${{ needs.release.outputs.tag_name }}
          release-url: ${{ needs.release.outputs.html_url }}
```

## Behavior

- **Resolved issue discovery**: When `issues` is passed (for example from
  Release Drafter's `issues` output when `use-linked-issues: true` or
  `include-issues: true` is enabled), the action skips GraphQL
  `closingIssuesReferences` queries and validates each supplied number via REST
  (excluding open issues, issues closed as `not_planned` or `duplicate`, pull
  requests, and missing issues). Only pass
  `issues: ${{ needs.release.outputs.issues }}` when your Release Drafter
  configuration populates `issues`, since passing `[]` intentionally skips
  GraphQL discovery. When `issues` is omitted, it queries each pull request's
  `closingIssuesReferences` via GitHub GraphQL (paginated), recovers partial
  responses when cross-repository private issues are inaccessible, filters to
  same-repository closed issues (excluding `NOT_PLANNED` and `DUPLICATE`), and
  deduplicates issues referenced by multiple pull requests.
- **Idempotency**: Embeds a hidden HTML marker
  (`<!-- release-drafter-release-comment: <tag-name> -->`) at the start of each
  comment and checks existing comments from trusted bot or maintainer authors
  (`Bot` accounts such as `github-actions[bot]` or GitHub Apps, and users with
  `OWNER`, `MEMBER`, or `COLLABORATOR` association) before posting, so
  re-running the job never creates duplicate comments and unrelated users cannot
  suppress notifications. If using a custom user token instead of `GITHUB_TOKEN`
  or a GitHub App token, use an account with `OWNER`, `MEMBER`, or
  `COLLABORATOR` association on the repository so prior comments are recognized.
  Blind POST retries are disabled to prevent duplicate comments on gateway
  timeouts.
- **Fault isolation**: Processes issues sequentially and isolates per-issue
  errors so a failure on one issue does not prevent commenting on the remaining
  issues. If any query or comment fails, the action fails after completing the
  rest so the job can be safely re-run.

## Permissions

| Mode                                         | Required `GITHUB_TOKEN` permissions    |
| -------------------------------------------- | -------------------------------------- |
| Discovering closing issues (`pull-requests`) | `issues: write`, `pull-requests: read` |
| Explicit issue list (`issues`)               | `issues: write`                        |

No repository checkout is required when referencing the published action.

## Inputs

| Input              | Required | Default        | Description                                                                                                                                                                                                                                        |
| ------------------ | -------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `token`            | No       | `github.token` | Access token for GitHub API requests.                                                                                                                                                                                                              |
| `pull-requests`    | No       | `'[]'`         | JSON array of included PR numbers from Release Drafter's `pull_requests` output, used to discover closing issues when `issues` is omitted.                                                                                                         |
| `issues`           | No       | `''`           | Optional JSON array of same-repo issue numbers from Release Drafter's `issues` output (use only when `use-linked-issues: true` or `include-issues: true` is enabled); skips GraphQL issue discovery and validates closed issues via REST when set. |
| `tag-name`         | Yes      | —              | Published release tag name from Release Drafter's `tag_name` output.                                                                                                                                                                               |
| `release-url`      | No       | `''`           | Release URL from Release Drafter's `html_url` output. When omitted, `$RELEASE_LINK` formats as `` `<tag-name>` ``.                                                                                                                                 |
| `comment-template` | No       | `''`           | Custom markdown template for resolved issue comments. Default: `This issue has been resolved in $RELEASE_LINK.`                                                                                                                                    |
| `dry-run`          | No       | `''`           | Log issues that would receive comments without posting.                                                                                                                                                                                            |

Template placeholders:

- `$TAG_NAME`: The release tag name.
- `$RELEASE_URL`: The release URL (empty string when `release-url` is omitted).
- `$RELEASE_LINK`: Markdown link `[<tag-name>](<release-url>)` when `release-url` is set, or `` `<tag-name>` `` otherwise.

## Outputs

All outputs are JSON arrays of unique, ascending-sorted numbers (`[]` when empty):

| Output             | Description                                                                                                      |
| ------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `resolved_issues`  | Same-repository closed issue numbers resolved from explicit `issues` input or GraphQL `closingIssuesReferences`. |
| `commented_issues` | Issue numbers commented on during this run (`[]` in `dry-run` mode).                                             |
| `skipped_issues`   | Issue numbers skipped because a comment for this release already existed.                                        |
