<!-- markdownlint-disable MD033 -->

<h1 align="center">
  <img src="docs/design/logo.svg" alt="Release Drafter Logo" width="450" />
</h1>

<p align="center">Draft release notes from pull requests, commits, and issues.</p>

![CI](https://github.com/release-drafter/release-drafter/actions/workflows/ci.yml/badge.svg)

## Usage

Add the
[Release Drafter GitHub Action](https://github.com/marketplace/actions/release-drafter)
to a
[GitHub Actions workflow](https://docs.github.com/actions/about-github-actions/understanding-github-actions),
for example `.github/workflows/release-drafter.yml`:

```yaml
name: Release Drafter

on:
  push:
    branches:
      - main

# Serialize draft updates so concurrent runs do not race to create duplicate drafts.
concurrency:
  group: release-drafter-${{ github.ref }}
  cancel-in-progress: false

# Permissions for the default token.
permissions:
  contents: write
  pull-requests: read

jobs:
  update_release_draft:
    runs-on: ubuntu-slim
    steps:
      - uses: release-drafter/release-drafter@v8
        with:
          # This default loads .github/release-drafter.yml.
          config-name: release-drafter.yml
```

The `concurrency` block prevents overlapping runs from creating duplicate draft
releases, and `cancel-in-progress: false` lets an active update finish instead
of cancelling it mid-write. If your workflow shares a single draft across
triggers with different `github.ref` values (such as `release`), use a fixed
`group` name such as `release-drafter`. If duplicate matching drafts already
exist, Release Drafter updates the most recently created one and logs a warning
so you can delete the extras manually.

### Token permissions

The workflow above uses the default `GITHUB_TOKEN`; no personal access token is
needed for a single-repository workflow. Keep `permissions` as narrow as the
features you enable. Pass a fine-grained personal access token or GitHub App
token via the `token` input when you need cross-repository access (such as
external `config-name`, `_extends`, or an organization `.github` fallback
repository). GitHub automatically grants **Metadata: Read-only** on selected
repositories.

| Permission    | Access | Required when                                                                                                                                                                                             |
| ------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contents      | Read   | Loading configuration via the Contents API (`config-name`, `_extends`, `.github` fallback, Check PR — not needed for `file:`), listing releases, comparing commits, and inspecting direct-commit history. |
| Contents      | Write  | Creating or updating draft/published releases and uploading or replacing release assets via `files` (not needed with `dry-run: true`).                                                                    |
| Pull requests | Read   | Querying commit `associatedPullRequests`, recent merged pull requests, pull request refs, changed files (`when.paths` or Autolabeler `files`), and prior merged pull requests for `$NEW_CONTRIBUTORS`.    |
| Pull requests | Write  | Adding or removing labels in Autolabeler (also covers reading changed files and existing labels for `sync-labels: true`).                                                                                 |
| Discussions   | Write  | Creating and linking a GitHub Discussion with `discussion-category-name` and `publish: true`.                                                                                                             |
| Issues        | Read   | Reading closed issues with `include-issues: true` or closing linked issues (`closingIssuesReferences`) with `use-linked-issues: true` (including target repositories for cross-repository linked issues). |

By action:

- **Release Drafter**: `contents: write` (`contents: read` with `dry-run: true`)
  and `pull-requests: read` — even on `push` events, because commit hydration
  queries `associatedPullRequests`. Add `discussions: write` when using
  `discussion-category-name` with `publish: true`, and `issues: read` when
  `use-linked-issues: true` or `include-issues: true` is enabled.
- **Autolabeler**: `contents: read` (unless using `file:`) and
  `pull-requests: write` (in `dry-run: true` mode, `pull-requests: read`
  suffices when using `files`, `sync-labels: true`, or `pr-number`, and no
  `pull-requests` permission is needed otherwise).
- **Check PR**: `contents: read` only (unless using `file:`). The CLI `check-pr`
  command also needs `pull-requests: read` to fetch PR metadata via REST.

The GitHub GraphQL API uses the same underlying repository permissions as REST;
there is no separate GraphQL permission. Unless `use-linked-issues: true` or
`include-issues: true` is enabled, no `issues` permission is needed:
Autolabeler's label endpoints and `$NEW_CONTRIBUTORS`'s `is:pr is:merged`
search operate only on pull requests, so `pull-requests` covers both. Classic
personal access tokens need `repo` (private) or `public_repo` (public). Do not
grant administration, secrets, Actions, or workflow-file permissions solely for
release drafting.

Workflows triggered by `pull_request` from forks receive a read-only
`GITHUB_TOKEN`. Release Drafter normally runs on `push` to the default branch,
and Check PR works on fork `pull_request` events because it only needs
`contents: read`. For labeling fork pull requests with Autolabeler, see
[`autolabeler/README.md`](autolabeler/README.md#labeling-fork-pull-requests-with-workflow_run)
or use `pull_request_target` without checking out or executing untrusted PR
code.

## Configuration

Release Drafter loads `.github/release-drafter.yml` through the GitHub API by
default; no checkout step is required.

> [!NOTE]
> See [Configuration loading](docs/configuration-loading.md) to load a local or
> generated `file:`, extend another configuration with `_extends` (including
> `append`, `prepend`, and `override` merge strategies), load from another
> repository or ref, or share config via an organization `.github` repository.

### Example

Minimal `.github/release-drafter.yml`:

```yml
template: |
  ## What's Changed

  $CHANGES
```

When a pull request merges, Release Drafter adds the change to a draft release:

<img src="docs/design/screenshot.png" alt="Screenshot of generated draft release" width="586" />

Categorized release notes with automatic version resolution:

```yml
name-template: 'v$RESOLVED_VERSION 🌈'
tag-template: 'v$RESOLVED_VERSION'
categories:
  - title: '🚀 Features'
    semver-increment: minor
    when:
      labels:
        - 'feature'
        - 'enhancement'
  - title: '🐛 Bug Fixes'
    when:
      labels:
        - 'fix'
        - 'bugfix'
        - 'bug'
  - title: '🧰 Maintenance'
    when:
      label: 'chore'
  - type: 'pre-exclude'
    when:
      label: 'skip-changelog'
  - type: 'version-resolver'
    semver-increment: 'major'
    when:
      label: 'major'
  - type: 'version-resolver'
    semver-increment: 'patch'
change-template: '- $CHANGE_TITLE ($CHANGE_REFERENCE) $CHANGE_AUTHORS'
# Add # and @ to prevent mentions. Add ` to prevent code blocks.
change-title-escapes: '\<*_&'
template: |
  ## Changes

  $CHANGES
```

### Configuration options

The `.github/release-drafter.yml` file supports these keys (in addition to
`_extends`, documented in
[Configuration loading](docs/configuration-loading.md)):

| Key                                    | Default                                                                  | Description                                                                                                                                                                                                            |
| -------------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `template`                             | `""`                                                                     | Release body template (usually set directly or inherited via `_extends`; include `$CHANGES` to render changelog entries). Supports [release](#release-template-variables) and [version](#version-variables) variables. |
| `preserve-manual-content`              | `false`                                                                  | Keeps manual Markdown outside `<!-- release-drafter:start -->` and `<!-- release-drafter:end -->` when updating an existing release. See [Preserve manual content](#preserve-manual-content).                          |
| `header`                               | `""`                                                                     | Text inserted before `template`. Supports release and version variables.                                                                                                                                               |
| `footer`                               | `""`                                                                     | Text inserted after `template`. Supports release and version variables.                                                                                                                                                |
| `category-template`                    | `"## $TITLE"`                                                            | Template for each category heading. Supports `$TITLE`.                                                                                                                                                                 |
| `name-template`                        | `""`                                                                     | Template for the release name, for example `"v$RESOLVED_VERSION"`. Supports [version variables](#version-variables).                                                                                                   |
| `tag-template`                         | `""`                                                                     | Template for the release tag, for example `"v$RESOLVED_VERSION"`. Supports [version variables](#version-variables).                                                                                                    |
| `tag-prefix`                           | `""`                                                                     | Filters existing releases (including drafts) to tags starting with this prefix and strips it when sorting and parsing versions. Does not add a prefix to new tags.                                                     |
| `version-template`                     | `"$MAJOR.$MINOR.$PATCH$PRERELEASE"`                                      | Formats next/resolved version variables. Useful for non-SemVer projects. See [Version variables](#version-variables).                                                                                                  |
| `include-commits`                      | `false`                                                                  | Includes commits not associated with any pull request. See [Individual commits](#individual-commits).                                                                                                                  |
| `use-linked-issues`                    | `false`                                                                  | Lists GitHub issues closed by merged pull requests instead of the pull requests themselves; unlinked PRs fall back to listing the PR. GitHub-only. See [Linked issues](#linked-issues).                                |
| `include-issues`                       | `false`                                                                  | Includes closed issues in the release window as changes. See [Closed issues](#closed-issues).                                                                                                                          |
| `change-template`                      | `"* $CHANGE_TITLE ($CHANGE_REFERENCE) $CHANGE_AUTHORS"`                  | Generic fallback template for pull requests, commits, and issues. See [Change template variables](#change-template-variables).                                                                                         |
| `pr-template`                          | `change-template`                                                        | Overrides `change-template` for pull requests. Supports `$CHANGE_*` and `$PR_*` variables.                                                                                                                             |
| `commit-template`                      | `change-template`                                                        | Overrides `change-template` for direct commits. Supports `$CHANGE_*` and `$COMMIT_*` variables.                                                                                                                        |
| `issue-template`                       | `change-template`                                                        | Overrides `change-template` for issues when `use-linked-issues` or `include-issues` is enabled. Supports `$CHANGE_*`, `$ISSUE_*`, and `$PR_NUMBERS`.                                                                   |
| `change-author-template`               | `"$AUTHOR_MENTION"`                                                      | Template for each author in `$CHANGE_AUTHORS`. Supports `$AUTHOR`, `$AUTHOR_MENTION`, and `$AUTHOR_URL`.                                                                                                               |
| `change-authors-separator`             | `", "`                                                                   | Separator between authors in `$CHANGE_AUTHORS`. Use `"\n"` with a list-style `change-author-template` for multiline output.                                                                                            |
| `change-authors-final-separator`       | `change-authors-separator`                                               | Separator before the final author in `$CHANGE_AUTHORS`, for example `" and "` for `@octocat, @cchanche and @jetersen`.                                                                                                 |
| `change-authors-exclude-bots`          | `false`                                                                  | Excludes bot co-authors from `$CHANGE_AUTHORS`. Primary PR and standalone issue authors are always retained. See [Change authors and escaping](#change-authors-and-escaping).                                          |
| `change-authors-exclude-merge-commits` | `false`                                                                  | Excludes merge-commit authors from `$CHANGE_AUTHORS` on pull requests and linked issues. Pull request authors are always retained. See [Change authors and escaping](#change-authors-and-escaping).                    |
| `change-title-escapes`                 | `""`                                                                     | Characters to escape in `$CHANGE_TITLE`, `$PR_TITLE`, `$COMMIT_TITLE`, and `$ISSUE_TITLE` to avoid unintended Markdown formatting.                                                                                     |
| `change-body-escapes`                  | `""`                                                                     | Characters to escape in `$CHANGE_BODY`, `$PR_BODY`, `$COMMIT_BODY`, and `$ISSUE_BODY` before template insertion. See [Change authors and escaping](#change-authors-and-escaping).                                      |
| `no-changes-template`                  | `"* No changes"`                                                         | Output for `$CHANGES` when no changes are included.                                                                                                                                                                    |
| `categories`                           | `[]`                                                                     | Filters, groups, and resolves version increments for changes. Supports `type`, `when`, `exclusive`, `collapse-after`, and `semver-increment`. See [Categorize changes](#categorize-changes).                           |
| `exclude-contributors`                 | `[]`                                                                     | Usernames or exact Git author names to omit from `$CONTRIBUTORS` and `$NEW_CONTRIBUTORS`.                                                                                                                              |
| `new-contributor-template`             | `"* $AUTHOR_MENTION made their first contribution in $CHANGE_REFERENCE"` | Template for each entry in `$NEW_CONTRIBUTORS`. See [Category and contributor template variables](#category-and-contributor-template-variables).                                                                       |
| `no-new-contributor-template`          | `"* No new contributors"`                                                | Output for `$NEW_CONTRIBUTORS` when there are no new contributors.                                                                                                                                                     |
| `no-contributors-template`             | `"No contributors"`                                                      | Output for `$CONTRIBUTORS` when there are no contributors.                                                                                                                                                             |
| `group-changes`                        | `[]`                                                                     | Collapses repeated matching pull requests into a single entry. See [Group changes](#group-changes).                                                                                                                    |
| `replacers`                            | `[]`                                                                     | Search/replace and Markdown section-extraction rules for change titles, change bodies, or the assembled release body. See [Replacers](#replacers).                                                                     |
| `sort-by`                              | `"date"`                                                                 | Sorts changes by `date` (PR merge date, commit committed date, or issue close date with closing PR merge date fallback) or `title`.                                                                                    |
| `sort-direction`                       | `"descending"`                                                           | Sorts changes in `ascending` or `descending` order.                                                                                                                                                                    |
| `prerelease`                           | `false`                                                                  | Creates a prerelease and considers both published stable releases and prereleases when selecting the highest eligible baseline. See [Prerelease workflow](#prerelease-workflow).                                       |
| `prerelease-identifier`                | `""`                                                                     | Prerelease identifier (`alpha`, `beta`, `rc`). In config, enables `prerelease` unless overridden by a `prerelease: false` action input.                                                                                |
| `include-pre-releases`                 | `false`                                                                  | Expands the eligible published release set for stable drafts to also include prereleases. Has no effect when `prerelease` is `true`.                                                                                   |
| `latest`                               | `true`                                                                   | Marks a published release as latest: `true`, `false`, or `legacy`. Always `false` for prereleases.                                                                                                                     |
| `discussion-category-name`             | `""`                                                                     | GitHub Discussion category to create and link when publishing a release. GitHub-only; applies only when `publish: true` and requires `discussions: write`.                                                             |
| `commitish`                            | current workflow ref                                                     | Release target: branch, commit SHA, fully qualified tag, or pull request ref. Tag and PR refs resolve to commit SHAs; PR merge refs force `dry-run` mode (set `dry-run: true` to suppress the warning).                |
| `filter-by-range`                      | `"*"`                                                                    | SemVer range used to filter candidate releases (including drafts) by coercing each original tag name.                                                                                                                  |
| `filter-by-commitish`                  | `false`                                                                  | Considers only previous releases whose target matches `commitish`.                                                                                                                                                     |
| `pull-request-limit`                   | `5`                                                                      | Limits results from `associatedPullRequests` for long-lived non-default branches. See [#1354](https://github.com/release-drafter/release-drafter/issues/1354).                                                         |
| `history-limit`                        | `15`                                                                     | Page size for repository history queries and cap on direct-commit new-contributor checks on GitHub. Lowering it can avoid intermittent GitHub 502 responses, but may omit new direct-commit contributors.              |

## Template variables

### Release template variables

Available in `template`, `header`, and `footer`:

| Variable            | Description                                                                                                             |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `$CHANGES`          | Markdown list of included pull requests, direct commits, and issues.                                                    |
| `$CONTRIBUTORS`     | Comma-separated list of included pull request authors, commit authors/co-authors, and standalone closed issue authors.  |
| `$NEW_CONTRIBUTORS` | Markdown list of primary authors making their first pull request or direct-commit contribution to the project.          |
| `$PREVIOUS_TAG`     | Previous published release tag.                                                                                         |
| `$REPOSITORY`       | Current repository name.                                                                                                |
| `$OWNER`            | Current repository owner.                                                                                               |
| `$RESOLVED_TAG`     | Final release tag after expanding `tag-template` or the action's `tag` input override (empty if neither is configured). |

Use `$RESOLVED_TAG` to build compare links that preserve any tag prefix:

```yaml
tag-template: 'foobar_v$RESOLVED_VERSION'
tag-prefix: foobar_v
template: |
  $CHANGES

  [Full Changelog](https://github.com/$OWNER/$REPOSITORY/compare/$PREVIOUS_TAG...$RESOLVED_TAG)
```

For tag `foobar_v1.9.2`, `$RESOLVED_TAG` is `foobar_v1.9.2` while
`$RESOLVED_VERSION` stays `1.9.2` under the default `version-template`.

### Version variables

Available in `template`, `header`, `footer`, `name-template`, and
`tag-template`:

| Variable                   | Description                                                                                                                                                                            |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `$NEXT_PATCH_VERSION`      | Next patch version (for example, `v1.2.3` -> `1.2.4` with default `version-template`).                                                                                                 |
| `$NEXT_MINOR_VERSION`      | Next minor version (`v1.2.3` -> `1.3.0`).                                                                                                                                              |
| `$NEXT_MAJOR_VERSION`      | Next major version (`v1.2.3` -> `2.0.0`).                                                                                                                                              |
| `$NEXT_PRERELEASE_VERSION` | Next prerelease version using `prerelease-identifier` when set (for example, `v1.2.3` -> `1.2.4-0`, or with `beta`: `v1.2.3` -> `1.2.4-beta.0` and `v1.2.3-beta.2` -> `1.2.3-beta.3`). |
| `$RESOLVED_VERSION`        | Next version chosen from matching category `semver-increment` values. See [Version resolver](#version-resolver).                                                                       |

Each next/resolved version also exposes component variables:

| Variable                                  | Description                                                                 |
| ----------------------------------------- | --------------------------------------------------------------------------- |
| `$NEXT_MAJOR_VERSION_{MAJOR,MINOR,PATCH}` | Major, minor, or patch component of `$NEXT_MAJOR_VERSION`.                  |
| `$NEXT_MINOR_VERSION_{MAJOR,MINOR,PATCH}` | Major, minor, or patch component of `$NEXT_MINOR_VERSION`.                  |
| `$NEXT_PATCH_VERSION_{MAJOR,MINOR,PATCH}` | Major, minor, or patch component of `$NEXT_PATCH_VERSION`.                  |
| `$NEXT_PRERELEASE_VERSION_PRERELEASE`     | Prerelease segment of `$NEXT_PRERELEASE_VERSION`, for example `"-beta.3"`.  |
| `$RESOLVED_VERSION_{MAJOR,MINOR,PATCH}`   | Major, minor, or patch component of `$RESOLVED_VERSION`.                    |
| `$RESOLVED_VERSION_PRERELEASE`            | Prerelease segment of `$RESOLVED_VERSION`, for example `"-beta.3"` or `""`. |

#### `version-template` and non-SemVer projects

If your project does not follow [Semantic Versioning](https://semver.org), use
`$MAJOR`, `$MINOR`, `$PATCH`, and `$PRERELEASE` inside `version-template` to
customize how version variables render — for example, `$MAJOR.$MINOR` for a
project without patch numbers (where `1.0` produces `$NEXT_MINOR_VERSION` of
`1.1`), or `ver $MAJOR`.

> [!IMPORTANT]
> For subsequent runs to parse the previous version, ensure the resulting value
> can be parsed or loosely coerced as a Semantic Version (for example, `ver 1`
> coerces to `1.0.0`). Add decorative text in `name-template` instead of
> breaking SemVer parsing.

### Change template variables

Generic `$CHANGE_*` variables work in `change-template`, `pr-template`,
`commit-template`, and `issue-template`:

| Variable             | Description                                                                                                                                                |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `$CHANGE_TYPE`       | `pull-request`, `commit`, or `issue`.                                                                                                                      |
| `$CHANGE_CATEGORY`   | Matched category title (preserving configured casing), or `""` for uncategorized changes.                                                                  |
| `$CHANGE_TITLE`      | Pull request title, commit headline, or issue title.                                                                                                       |
| `$CHANGE_BODY`       | Pull request body, commit message body, or issue body.                                                                                                     |
| `$CHANGE_URL`        | Pull request, commit, or issue URL.                                                                                                                        |
| `$CHANGE_REFERENCE`  | `#42` for a pull request or same-repo issue, `owner/repo#42` for a cross-repo linked issue, or a linked short commit SHA.                                  |
| `$CHANGE_AUTHOR`     | Primary author username or Git author name (newest closing PR's author for linked issues; issue author for standalone closed issues).                      |
| `$CHANGE_AUTHOR_URL` | Primary author profile URL when provided by the forge.                                                                                                     |
| `$CHANGE_AUTHORS`    | All change authors (across all closing PRs/commits for linked issues; issue author for standalone closed issues), formatted with `change-author-template`. |
| `$CHANGE_DATE`       | Pull request merge date, commit committed date, or issue close date (falling back to the latest closing PR merge date for linked issues).                  |

Type-specific variables:

- **`pr-template`**: `$PR_NUMBER`, `$PR_NUMBERS`, `$PR_TITLE`, `$PR_BODY`,
  `$PR_URL`, `$PR_AUTHOR`, `$PR_AUTHOR_URL`, `$PR_BASE_REF_NAME`,
  `$PR_HEAD_REF_NAME`, and `$PR_MERGED_DATE`. For grouped entries,
  `$PR_NUMBERS` lists every PR prefixed with `#` and separated by `, `, oldest
  first; single-valued PR fields come from the newest member, and
  `$CHANGE_AUTHORS` includes authors of every member.
- **`commit-template`**: `$COMMIT_SHA`, `$COMMIT_SHA_SHORT`, `$COMMIT_TITLE`,
  `$COMMIT_BODY`, `$COMMIT_MESSAGE`, `$COMMIT_URL`, `$COMMIT_AUTHOR`,
  `$COMMIT_AUTHOR_URL`, `$COMMIT_AUTHORED_DATE`, and `$COMMIT_COMMITTED_DATE`.
- **`issue-template`**: `$ISSUE_NUMBER`, `$ISSUE_TITLE`, `$ISSUE_BODY`,
  `$ISSUE_URL`, `$ISSUE_REPOSITORY`, `$ISSUE_AUTHOR`, `$ISSUE_AUTHOR_URL`,
  `$ISSUE_CREATED_DATE`, `$ISSUE_CLOSED_DATE`, and `$PR_NUMBERS`.
  `$ISSUE_AUTHOR` and `$ISSUE_AUTHOR_URL` always refer to the issue creator. For
  linked issues (`use-linked-issues: true`), `$CHANGE_AUTHOR`,
  `$CHANGE_AUTHOR_URL`, and `$CHANGE_AUTHORS` credit the closing PR(s) and their
  commits, and `$PR_NUMBERS` lists every closing PR oldest first. For standalone
  closed issues (`include-issues: true` without closing PRs), `$CHANGE_AUTHOR*`
  credits the issue author and `$PR_NUMBERS` is empty.

> [!NOTE]
> Release Drafter v8 removed the legacy unprefixed change variables (`$TITLE`,
> `$NUMBER`, `$NUMBERS`, `$BODY`, `$URL`, `$AUTHORS`, `$CATEGORY`, `$AUTHOR`,
> `$AUTHOR_URL`, `$BASE_REF_NAME`, and `$HEAD_REF_NAME`) from change templates
> and replaced `$NUMBER`/`$URL` in `new-contributor-template` with
> `$CHANGE_REFERENCE`/`$CHANGE_URL`. Those names remain valid only in their own
> documented template contexts (`category-template`, `change-author-template`,
> `new-contributor-template`, and `version-template`).

### Change authors and escaping

Customize `$CHANGE_AUTHORS` with `change-author-template` (`$AUTHOR`,
`$AUTHOR_MENTION`, `$AUTHOR_URL`), `change-authors-separator`, and
`change-authors-final-separator`. GitHub App bots render as linked mentions
(for example `[@dependabot[bot]](https://github.com/apps/dependabot)`). For a
multiline author list, use `$AUTHOR` with a newline separator:

```yaml
categories:
  - title: bug
    when:
      label: bug
  - title: todo
category-template: ''
change-template: |-
  - type: $CHANGE_CATEGORY
    message: |-
      $CHANGE_TITLE
    reference: $CHANGE_REFERENCE
    authors:
      $CHANGE_AUTHORS
change-author-template: '- $AUTHOR'
change-authors-separator: "\n    "
```

Filtering `$CHANGE_AUTHORS`:

- **`change-authors-exclude-bots: true`**: Excludes bot co-authors (identified
  as bots by the forge or ending in `[bot]`) from `$CHANGE_AUTHORS`. Unlinked
  commit authors are retained unless identified as bots; primary PR and
  standalone issue authors are always retained.
- **`change-authors-exclude-merge-commits: true`**: Excludes authors of merge
  commits (commits with more than one parent) from `$CHANGE_AUTHORS` on pull
  requests and linked issues. Pull request authors and non-merge commits
  (regular, squash, rebased) are unaffected, and direct merge commits from
  `include-commits: true` retain their own authors.
- Neither option affects `$CHANGE_AUTHOR`, `$CONTRIBUTORS`, or
  `$NEW_CONTRIBUTORS`.

Escaping titles and bodies:

- **`change-title-escapes`** escapes selected characters in `$CHANGE_TITLE`,
  `$PR_TITLE`, `$COMMIT_TITLE`, and `$ISSUE_TITLE`.
- **`change-body-escapes`** escapes selected characters in `$CHANGE_BODY`,
  `$PR_BODY`, `$COMMIT_BODY`, and `$ISSUE_BODY` independently of titles, for
  example escaping `<` so HTML tags/comments render as visible text:

```yaml
change-template: |-
  * $CHANGE_TITLE ($CHANGE_REFERENCE)

  $CHANGE_BODY
change-body-escapes: '<'
```

Both settings prefix selected characters with a backslash (preserving existing
backslash escapes in bodies unless `\` itself is selected), insert an HTML
comment after `@` and `#` to prevent mentions, and skip backtick-delimited text
unless `` ` `` is selected (with multiline matching in bodies to preserve fenced
code blocks). Escaping does not parse Markdown or strip HTML comment contents;
use [Replacers](#replacers) with `target: change-body` to remove unwanted
sections before escaping.

### Category and contributor template variables

- **`category-template`** supports `$TITLE` (the category title).
- **`new-contributor-template`** refers to the contributor's first included pull
  request or direct commit:

| Variable            | Description                                                                                     |
| ------------------- | ----------------------------------------------------------------------------------------------- |
| `$AUTHOR`           | New contributor's username or Git author name.                                                  |
| `$AUTHOR_MENTION`   | Forge mention when an account is known, otherwise the Git author name.                          |
| `$AUTHOR_URL`       | Profile URL when the forge associates the Git author with an account.                           |
| `$CHANGE_TYPE`      | `pull-request` or `commit`.                                                                     |
| `$CHANGE_TITLE`     | Pull request title or commit headline.                                                          |
| `$CHANGE_URL`       | Pull request or commit URL.                                                                     |
| `$CHANGE_REFERENCE` | `#42` for a pull request or a linked short SHA such as ``[`abc1234`](https://example/commit)``. |
| `$CHANGE_DATE`      | Pull request merge date or commit committed date.                                               |

Use `exclude-contributors` to omit specific usernames or exact Git author names
from `$CONTRIBUTORS` and `$NEW_CONTRIBUTORS`:

```yml
exclude-contributors:
  - 'myusername'
```

## Change sources

By default, Release Drafter drafts notes from merged pull requests between the
previous release and `commitish` (including upper stacked pull requests merged
as a stack). Enable additional or alternative sources below.

### Individual commits

Set `include-commits: true` to include commits not associated with any pull
request:

- A commit is suppressed whenever the forge reports any pull request
  association, even if that pull request is later excluded from the changelog.
  If association cannot be determined safely, the commit is omitted with a
  warning rather than risk duplicating a pull request.
- Commits participate in `categories` and version resolution.
  `when.conventional` parses the commit message; label and path predicates apply
  only to pull requests/issues, so a condition combining conventional syntax
  with a label or path does not match commits.
- Under `sort-by: date`, commits sort by **committed date** (not authored date,
  which rebases and cherry-picks can preserve from earlier branches);
  `$COMMIT_AUTHORED_DATE` remains available in `commit-template`.

### Linked issues

Set `use-linked-issues: true` to list GitHub issues closed by merged pull
requests (`closingIssuesReferences`) instead of the pull requests themselves:

```yaml
use-linked-issues: true
issue-template: '* $ISSUE_TITLE ($CHANGE_REFERENCE, closed by $PR_NUMBERS) $CHANGE_AUTHORS'
```

- **Forge and permissions:** GitHub-only (other forges log a warning and fall
  back to pull requests). Requires `issues: read` (see
  [Token permissions](#token-permissions)); cross-repository issues require read
  access to the target repository.
- **Unlinked PR fallback and deduplication:** Merged pull requests with zero
  accessible closing issues fall back to listing the pull request itself. A PR
  closing multiple issues expands to one entry per issue; multiple PRs closing
  the same issue are deduplicated into one entry aggregating `$PR_NUMBERS`,
  `$CHANGE_AUTHORS`, and changed files for `when.paths`.
- **Cross-repo and inaccessible issues:** Same-repo issues use `#123` in
  `$CHANGE_REFERENCE`; cross-repo issues use `owner/repo#123`. Inaccessible
  target-repo issues are skipped with a warning.
- **Categories and attribution:** `when.labels` and `when.exclude-labels` match
  the issue's labels, `when.conventional` matches the issue's title, and
  `when.paths` inherits changed files from the closing pull request(s).
  `$CONTRIBUTORS`, `$NEW_CONTRIBUTORS`, `$CHANGE_AUTHOR`, and
  `$CHANGE_AUTHORS` credit the closing PR(s) and their commits; use
  `$ISSUE_AUTHOR` / `$ISSUE_AUTHOR_URL` in `issue-template` for the reporter.

### Closed issues

Set `include-issues: true` to include closed issues from the release window as
changes across GitHub, GitLab, Gitea, and Forgejo (when `false`, no closed-issue
list API calls are made):

- **Window matching (`closedAt`):** Unlike PRs and commits (matched via git
  ancestry), closed issues match by `closedAt` — strictly after the previous
  published release's timestamp (or the `--from` / `from` baseline commit's
  timestamp when no matching release exists), and up to and including the target
  release's timestamp when `commitish` points to an existing published release
  tag (uncapped on live branches such as `main`).
- **Forge filtering and permissions:** GitHub includes only `COMPLETED` (or
  legacy no-reason) issues and excludes `NOT_PLANNED` and `DUPLICATE`. GitLab
  excludes confidential issues (`confidential=false`). Requires `issues: read`
  on GitHub Actions (see [Token permissions](#token-permissions)).
- **Combined with `use-linked-issues: true`:** Deduplicated by repository and
  issue number — linked issues keep their PR-linked entry (`$PR_NUMBERS`, code
  authors, `when.paths`), while issues closed without a merged PR (manually or
  via direct commits like `fix #123`) appear once as standalone closed issues.
- **Categories, sorting, and attribution:** `when.labels`,
  `when.exclude-labels`, and `when.conventional` match the issue's labels and
  title; `when.paths` does not match standalone closed issues. `sort-by: date`
  uses `closedAt`. Standalone issue authors populate `$CHANGE_AUTHOR`,
  `$CHANGE_AUTHORS`, and `$CONTRIBUTORS` (respecting `exclude-contributors` and
  pre-filters), but not `$NEW_CONTRIBUTORS`.

By default, closed issues flow into the same label/conventional categories as
pull requests. Use `when.change-type: 'issue'` to place them in a dedicated
section — or add a `type: pre-include` category with `when.change-type: 'issue'`
to draft exclusively from closed issues:

```yaml
include-issues: true
issue-template: '* $ISSUE_TITLE (#$ISSUE_NUMBER) @$ISSUE_AUTHOR'
categories:
  - title: 'Closed Issues'
    exclusive: true
    when:
      change-type: 'issue'
  - title: '🚀 Features'
    semver-increment: 'minor'
    when:
      label: 'enhancement'
  - title: '🐛 Bug Fixes'
    when:
      label: 'bug'
```

## Categorize changes

The `categories` list defines the change classification pipeline:

- `type: pre-include` — keeps only matching changes for later processing.
- `type: pre-exclude` — removes matching changes before changelog generation and
  version resolution (`pre-include` always runs before `pre-exclude`).
- `type: changelog` (default) — groups matching changes into rendered sections.
- `type: version-resolver` — contributes to `$RESOLVED_VERSION` without
  rendering a changelog section.

Categories run in configuration order. By default, a change can match multiple
categories of the same type; set `exclusive: true` on a `changelog` or
`version-resolver` category to stop later categories of the same type from
matching that change.

| Key                | Applies to                      | Description                                                                                                                                                                                                                                                   |
| ------------------ | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `type`             | All categories                  | Category behavior. Default: `changelog`.                                                                                                                                                                                                                      |
| `title`            | `changelog`                     | Required for `changelog` categories (`category-template` renders it). Ignored for other types.                                                                                                                                                                |
| `when`             | All categories                  | Match condition object, or array of condition objects (OR across array elements; AND across predicates inside one object). Omit or use `[]` for category-specific fallback or match-all behavior (see [Condition matching rules](#condition-matching-rules)). |
| `exclusive`        | `changelog`, `version-resolver` | Stops later categories of the same type from matching the same change. Default: `false`.                                                                                                                                                                      |
| `collapse-after`   | `changelog`                     | Wraps sections with more than `N` rendered entries in `<details>`. `0` always collapses; `-1` (default) disables collapsing.                                                                                                                                  |
| `semver-increment` | `changelog`, `version-resolver` | Version bump contributed by matching changes: `major`, `minor`, or `patch` (default). Ignored for `pre-include` and `pre-exclude`.                                                                                                                            |

Each condition object in `when` supports:

| Key                   | Description                                                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `change-type`         | Shorthand for one `change-types` entry (`pull-request`, `commit`, or `issue`).                                                       |
| `change-types`        | Change types to match (`pull-request`, `commit`, or `issue`).                                                                        |
| `conventional`        | `true` or an object (`type`/`types`, `scope`/`scopes`, `breaking`) matched against the change title or commit message.               |
| `label`               | Shorthand for one `labels` entry.                                                                                                    |
| `labels`              | Label patterns (exact names, `*` wildcards, or `/pattern/flags` regexes) matched against PR or issue labels.                         |
| `labels-mode`         | Label matching mode: `any` (default), `all`, `only`, or `exactly`.                                                                   |
| `exclude-label`       | Shorthand for one `exclude-labels` entry.                                                                                            |
| `exclude-labels`      | Label patterns (exact names, `*` wildcards, or `/pattern/flags` regexes) that disqualify a PR or issue from matching this condition. |
| `exclude-labels-mode` | Excluded label matching mode: `any` (default) or `all`.                                                                              |
| `path`                | Shorthand for one `paths` entry.                                                                                                     |
| `paths`               | Glob patterns matched against files changed by a pull request (or closing PRs of a linked issue).                                    |
| `paths-mode`          | Path matching mode: `any` (default), `all`, `only`, or `exactly`.                                                                    |

```yml
categories:
  - title: '🚀 Features'
    semver-increment: 'minor'
    when:
      - conventional:
          type: 'feat'
      - labels:
          - 'feature'
          - 'enhancement'
  - title: '🐛 Bug Fixes'
    when:
      - labels:
          - 'bug'
          - 'fix'
      - labels:
          - 'regression'
        paths:
          - 'src/**'
  - title: '⬆️ Dependencies'
    collapse-after: 3
    exclusive: true
    when:
      label: 'dependencies'
  - type: 'pre-exclude'
    when:
      label: 'skip-changelog'
```

<img src="docs/design/screenshot-2.png" alt="Screenshot of generated draft release with categories" width="586" />

Use the [Autolabeler action](#autolabeler) to apply labels automatically.

### Condition matching rules

- **Shorthand combination:** If both singular and plural keys are present in one
  condition (`change-type` + `change-types`, `label` + `labels`,
  `exclude-label` + `exclude-labels`, `path` + `paths`), they are combined
  before the corresponding `*-mode` is applied. If no patterns are configured
  for a predicate, its `*-mode` has no effect.
- **Label patterns** (`label`/`labels` and `exclude-label`/`exclude-labels`)
  support three forms:
  - **Exact name** (`bug`, `[bug]`, `feat(ui)`): matched literally (`[`, `(`,
    `?`, `+` are not special).
  - **Wildcard `*`** (`ui/*`, `*:bug`, `pkg-*-core`): `*` matches any character
    sequence across the full label name; all other characters stay literal.
  - **Regular expression** (`/pattern/flags`, e.g. `/^area\//i`): matched as a
    JavaScript regex (stateful `g` and `y` flags are ignored; invalid regexes
    fail config validation).
- **Matching modes:**
  - `any` (default): at least one change value matches a configured pattern.
  - `all`: every configured pattern matches at least one change value.
  - `only` (`labels-mode` and `paths-mode` only): every change value matches at
    least one configured pattern.
  - `exactly` (`labels-mode` and `paths-mode` only): both `all` and `only` hold.
- **Excluded labels:** `exclude-label` / `exclude-labels` disqualify matching
  changes from a condition without forcing you to reorder categories (for
  example, keeping `📦 Dependencies` at the bottom even when Dependabot also
  adds `major`/`minor`/`patch`). A condition with only `exclude-label` /
  `exclude-labels` matches any change that is not excluded.

```yml
categories:
  - title: '💥 Breaking API Changes'
    semver-increment: 'major'
    when:
      conventional:
        type: 'feat'
        scope: 'api'
        breaking: true
  - title: '🎨 UI & Area'
    when:
      labels:
        - 'ui/*'
        - '/^area\//i'
      exclude-label: 'dependencies'
  - title: '📦 Dependencies'
    collapse-after: 0
    when:
      label: 'dependencies'
```

- **Omitted or empty `when`:**
  - At most one `type: changelog` category may omit `when`; it acts as the
    fallback for otherwise uncategorized changes.
  - A `type: version-resolver` category without `when` is the fallback increment
    when no other version resolver category matches.
  - `pre-include` and `pre-exclude` categories without `when` match all changes.

### Filtering changes (`pre-include` and `pre-exclude`)

Use `type: pre-include` to draft only changes matching at least one include
rule (useful in monorepos), and `type: pre-exclude` to drop noisy changes before
categorization and version resolution:

```yml
categories:
  - type: 'pre-include'
    when:
      label: 'app-foo'
  - type: 'pre-exclude'
    when:
      label: 'skip-changelog'
```

### Version resolver

Every category with `semver-increment` contributes to `$RESOLVED_VERSION` after
`pre-include` and `pre-exclude` filtering:

- `type: changelog` categories contribute for changes assigned to that section.
- `type: version-resolver` categories contribute from their own matches without
  rendering a changelog section.
- The highest matching increment (`major` > `minor` > `patch`) wins across both
  types. Exclusivity (`exclusive: true`) is evaluated independently for
  `changelog` and `version-resolver` categories.

```yml
categories:
  - type: 'version-resolver'
    semver-increment: 'major'
    when:
      label: 'major'
  - type: 'version-resolver'
    semver-increment: 'minor'
    when:
      label: 'minor'
  - type: 'version-resolver'
    semver-increment: 'patch' # fallback when nothing above matches
```

## Group changes

Use `group-changes` to collapse repeated pull requests (such as bot dependency
bumps) into one changelog entry showing the full version range and every pull
request number:

```yml
pr-template: '* $CHANGE_TITLE ($PR_NUMBERS) $CHANGE_AUTHORS'

group-changes:
  - pattern: '/^Bump (?<group>.+?) from (?<from>\S+) to (?<to>\S+)(?<group_in> in .+)?$/'
    title-template: 'Bump $GROUP from $FIRST_FROM to $LAST_TO$GROUP_IN'
```

```text
* Bump lib from 1.0.0 to 1.3.0 in /module-a (#41, #43, #44) @dependabot[bot]
* Bump lib from 1.0.0 to 1.1.0 in /module-b (#42) @dependabot[bot]
```

- Write `pattern` as a regular expression literal (e.g. `/…/i`) matched against
  original PR titles; plain strings are matched literally and cannot hold
  capture groups. A `group` capture group is required (unusable rules are
  skipped with a log message).
- Add `group_<name>` capture groups for additional dimensions that must match
  before two PRs are grouped (such as `group_in` above).
- `title-template` builds `$CHANGE_TITLE` using:

| Variable        | Description                                                                |
| --------------- | -------------------------------------------------------------------------- |
| `$GROUP`        | Value of the `group` capture group.                                        |
| `$GROUP_<NAME>` | Value of a `group_<name>` capture group.                                   |
| `$FIRST_<NAME>` | Value of `<name>` in the oldest pull request of the group (by merge date). |
| `$LAST_<NAME>`  | Value of `<name>` in the newest pull request of the group (by merge date). |

Release Drafter applies the first matching rule, groups within each category
separately, and positions each group at its newest PR (which also supplies
`$PR_NUMBER`, `$CHANGE_AUTHOR`, `$CHANGE_BODY`, and `$CHANGE_URL`, while
`$CHANGE_AUTHORS` includes all members). Unmatched optional capture groups
expand to `""`, and single-PR groups keep their original title. `collapse-after`
counts grouped entries as one. `target: change-title` and `global` replacers see
the synthesized title (before escaping for `change-title`, after body assembly
for `global`).

## Replacers

Use `replacers` to rewrite text or extract sections from change bodies. Each
rule accepts a `target`:

- `global` (default): the assembled release body.
- `change-body`: each PR, issue, or commit's `$CHANGE_BODY` before
  `change-body-escapes` and template insertion (uses the newest PR's body for
  grouped entries).
- `change-title`: each change's `$CHANGE_TITLE` before `change-title-escapes`
  (uses the synthesized title for grouped entries; category matching, grouping,
  sorting, and version resolution use original data).

Title and body rules run first, then global rules after body assembly, in
configuration order within each target. Version and tag variables
(`$RESOLVED_VERSION`, `$RESOLVED_TAG`, etc.) expand in a final pass after global
replacers (including placeholders introduced by replacers) and are not re-run
through escaping or replacers.

```yml
replacers:
  - target: change-title
    search: '/^(?:feat|fix|chore)(?:\([^)]*\))?!?: (.*)$/'
    replace: '\u$1' # Strip conventional prefix and capitalize
  - target: change-body
    section: '## Release information'
    not-found: empty
  - target: change-body
    search: '/<!--.*?-->/gs'
    replace: '' # Strip multiline HTML comments
  - search: '/CVE-(\d{4})-(\d+)/g'
    replace: 'https://cve.mitre.org/cgi-bin/cvename.cgi?name=CVE-$1-$2'
```

- **Regex rules (`search` + `replace`):** Write `search` as a `/pattern/flags`
  regular expression literal to use regex syntax; plain strings are matched
  literally. Rules match raw text (not parsed Markdown). `replace` supports
  [VS Code replacement syntax](https://code.visualstudio.com/docs/editing/codebasics#_case-changing-in-regex-replace).
  `not-found` defaults to `full` (retain current text on no match); `empty`
  clears it while still allowing later rules to run. A match with an empty
  capture still counts as a match.
- **Section rules (`target: change-body` + `section`):** Extracts content under
  the first matching `#`-style heading (1–6 hashes, exact level and
  case-sensitive literal text, ignoring optional closing hashes and surrounding
  spaces), excluding the heading itself and stopping at the next heading of
  equal or higher level or end of body. Headings inside fenced code blocks and
  standalone HTML comment blocks are ignored; underlined headings and list/quote
  nesting are not parsed. Whitespace and line endings are preserved; `not-found`
  defaults to `full` (set `empty` to clear when absent; an empty matched section
  stays empty either way; null/omitted bodies are treated as empty). Section and
  regex rules run together in configuration order.

## Preserve manual content

By default, Release Drafter overwrites the full body of an existing draft
release on every run. Set `preserve-manual-content: true` to preserve manual
Markdown (upgrade guides, release checklists, highlights) outside an
HTML-comment-delimited managed block:

```markdown
## Upgrade Guide

Review breaking changes before upgrading.

<!-- release-drafter:start -->

## Changes

- feat: add support for custom notes (#42) @octocat

<!-- release-drafter:end -->

## Release Checklist

- [x] Verify staging deployment
```

On each update, Release Drafter replaces only the span from
`<!-- release-drafter:start -->` through `<!-- release-drafter:end -->`:

- **New releases and existing releases without markers:** New releases are
  wrapped in the start and end markers. If an existing release has a non-empty
  body with neither marker, Release Drafter **replaces** the entire existing
  body with the marker-wrapped generated output and logs an informational
  message noting that markers have been added for future runs. If you already
  have hand-written notes in an existing draft, insert
  `<!-- release-drafter:start -->` and `<!-- release-drafter:end -->` around the
  generated section before enabling `preserve-manual-content: true`.
- **Isolation:** `replacers` (including `target: global`) and template variable
  expansion run only on the generated block before splicing, leaving manual
  prose untouched.
- **Marker injection hardening:** Any occurrence of the start or end marker
  strings inside generated content (such as a PR title or body) is stripped with
  a warning before wrapping.
- **Malformed markers:** Unpaired, reversed (`end` before `start`), or duplicate
  markers in an existing body cause Release Drafter to log a warning and leave
  the existing body unchanged so manual content is never silently lost.
- **Compatibility:** Works with draft releases on GitHub, Gitea, and Forgejo,
  updating existing tagged releases on GitLab, and in `dry-run` mode.

## Prerelease workflow

Use `prerelease` and `prerelease-identifier` (as action inputs or config keys)
to maintain parallel stable and prerelease drafts — for example, with a patch
increment and `rc`: `v3.5.0` -> `v3.5.1-rc.0` -> `v3.5.1-rc.1` -> `v3.5.1`:

```yaml
jobs:
  update_full_release_draft:
    runs-on: ubuntu-slim
    steps:
      - uses: release-drafter/release-drafter@v8
        with:
          prerelease: false # default
  update_prerelease_draft:
    runs-on: ubuntu-slim
    steps:
      - uses: release-drafter/release-drafter@v8
        with:
          prerelease: true
          prerelease-identifier: 'rc'
          # Optional: set publish: true to publish prereleases automatically.
```

- `update_full_release_draft` considers only published stable releases and
  collects changes since the highest stable release (for example `v3.5.0`).
- `update_prerelease_draft` considers both published stable releases and
  published prereleases and collects changes since the highest eligible release
  (for example `v3.5.0` before the first RC, then `v3.5.1-rc.0`, or a newer
  stable release if one is published later).
- Set `include-pre-releases: true` on a stable release job to expand its
  eligible baseline set to also include published prereleases.

> [!IMPORTANT]
>
> - `prerelease-identifier` is optional when `prerelease: true`, but omitting it
>   may produce a tag that is not a valid SemVer prerelease.
> - A config-file `prerelease-identifier` enables `prerelease: true` unless the
>   workflow passes `prerelease: false`. A `prerelease-identifier` action input
>   always enables `prerelease: true`.
> - Prereleases always use `latest: false`, including when enabled implicitly by
>   `prerelease-identifier`.

## Action inputs

All inputs are optional and override matching keys in `release-drafter.yml` only
when explicitly set. For shared configuration keys, the defaults below are the
effective fallbacks when omitted from both the action input and
`release-drafter.yml`:

| Input                      | Default               | Description                                                                                                                                                                                                                     |
| -------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `config-name`              | `release-drafter.yml` | Configuration target. Relative paths start in `.github/`. See [Configuration loading](docs/configuration-loading.md).                                                                                                           |
| `token`                    | `${{ github.token }}` | Access token for GitHub API requests. See [Token permissions](#token-permissions).                                                                                                                                              |
| `name`                     | `""`                  | Overrides `name-template` without affecting version resolution; version variables inside `name` are still expanded.                                                                                                             |
| `tag`                      | `""`                  | Overrides `tag-template`. Literal tags also override the calculated version unless `version` is set; tags containing version variables expand against the calculated version.                                                   |
| `version`                  | `""`                  | Overrides the calculated release version.                                                                                                                                                                                       |
| `from`                     | `""`                  | Ref, tag, branch, or commit SHA used as the change comparison baseline. Does not select the release version or draft release to update.                                                                                         |
| `publish`                  | `false`               | Publishes the created or updated release immediately (for example, from an earlier version-detection step such as [`salsify/action-detect-and-tag-new-version`](https://github.com/salsify/action-detect-and-tag-new-version)). |
| `latest`                   | `true`                | Controls whether GitHub marks a published release as latest (`true`, `false`, or `legacy`).                                                                                                                                     |
| `discussion-category-name` | `""`                  | GitHub Discussion category to create and link when publishing a release. Applies only when `publish: true`; requires `discussions: write`.                                                                                      |
| `prerelease`               | `false`               | Creates a prerelease and considers both published stable releases and prereleases when selecting the highest eligible baseline.                                                                                                 |
| `prerelease-identifier`    | `""`                  | Prerelease identifier (`alpha`, `beta`, `rc`). Always enables `prerelease`.                                                                                                                                                     |
| `include-pre-releases`     | `false`               | Expands the eligible published release set for stable drafts to also include prereleases. Has no effect when `prerelease` is `true`.                                                                                            |
| `commitish`                | current workflow ref  | Release target: branch, commit SHA, fully qualified tag, or pull request ref. Tag and PR refs resolve to commit SHAs; PR merge refs force `dry-run` mode.                                                                       |
| `header`                   | `""`                  | Text added before `template`.                                                                                                                                                                                                   |
| `footer`                   | `""`                  | Text added after `template`.                                                                                                                                                                                                    |
| `dry-run`                  | `false`               | Prevents write operations and logs the proposed release operation.                                                                                                                                                              |
| `filter-by-range`          | `"*"`                 | SemVer range for filtering candidate releases (including drafts) by coercing each original tag name.                                                                                                                            |
| `files`                    | `""`                  | Newline-separated glob patterns of files to upload as release assets. See [Upload release assets](#upload-release-assets).                                                                                                      |
| `if-no-files-found`        | `warn`                | Behavior when a `files` pattern matches nothing: `warn`, `error`, or `ignore`.                                                                                                                                                  |

### Upload release assets

Set `files` to attach build outputs to the drafted release (newline-separated
glob patterns relative to the working directory; `!` negation patterns are not
supported):

```yaml
steps:
  # Earlier steps build or download the files into artifacts/.
  - uses: release-drafter/release-drafter@v8
    with:
      files: |
        artifacts/**/*.zip
        artifacts/checksums.txt
```

- Matched files upload under their file name and replace existing assets with
  the same name on each run.
- Directories and broken symlinks are skipped; duplicate asset names fail before
  updating the release.
- With `publish: true`, assets upload to the draft before publishing (set
  `if-no-files-found: error` to avoid publishing with missing assets). With
  `dry-run: true`, matched files are only logged.
- The CLI supports `--files` and `--if-no-files-found` across GitHub, Gitea,
  Forgejo, and GitLab; see
  [`packages/release-drafter/README.md`](packages/release-drafter/README.md).

## Action outputs

| Output             | Description                                                                                                                        |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| `id`               | ID of the created or updated release.                                                                                              |
| `name`             | Name of the release.                                                                                                               |
| `tag_name`         | Tag name associated with the release.                                                                                              |
| `body`             | Body of the drafted release.                                                                                                       |
| `labels`           | JSON array of unique, sorted labels matched by configuration conditions on included merged PRs and issues. Empty results are `[]`. |
| `pull_requests`    | JSON array of unique, ascending-sorted numbers of included merged PRs. Empty results are `[]`.                                     |
| `html_url`         | URL for viewing the release, for example `https://github.com/octocat/Hello-World/releases/v1.0.0`.                                 |
| `upload_url`       | URL for uploading release assets.                                                                                                  |
| `resolved_version` | Version from the [version resolver](#version-resolver), for example `6.3.1`.                                                       |
| `major_version`    | Major component of `resolved_version` (`6`).                                                                                       |
| `minor_version`    | Minor component of `resolved_version` (`3`).                                                                                       |
| `patch_version`    | Patch component of `resolved_version` (`1`).                                                                                       |

- **`labels`** contains actual labels present on included merged PRs and
  included issues (`use-linked-issues` / `include-issues`) that matched a
  successful `label` or `labels` condition in `pre-include`, selected
  `changelog`, or selected `version-resolver` categories (never raw wildcard or
  regex patterns). It respects `labels-mode`, `exclude-label`/`exclude-labels`,
  `change-type`/`change-types`, exclusivity, and compound title/path predicates;
  title-only, path-only, exclude-only, and fallback matches add no labels. Add
  `change-type: pull-request` to restrict a condition's `labels` output to PRs
  when `include-issues: true`.
- **`pull_requests`** contains unique, ascending-sorted numbers of merged pull
  requests included after `pre-include` and `pre-exclude` filtering (including
  categorized, fallback, uncategorized, grouped, and closing PRs of included
  linked issues, even if the template omits `$CHANGES`). Excluded PRs,
  standalone closed issues, and direct commits are omitted. Pass it to
  downstream steps or a separate job with its own `permissions` when automation
  needs to act on included PRs without granting Release Drafter write access to
  PRs or issues.
- Both outputs cover the release comparison range, work in `dry-run` mode, and
  return `[]` when empty or when no comparison base exists. Drafter and Check PR
  return `labels` as JSON arrays; Autolabeler returns a comma-separated string.

Example gating a downstream step on `labels`:

```yaml
- uses: release-drafter/release-drafter@v8
  id: release
- name: Deploy user service
  if: contains(fromJSON(steps.release.outputs.labels), 'api/user')
  run: ./deploy-user-service.sh
```

## Autolabeler

The Autolabeler action applies labels to pull requests based on changed `files`
(globs) and `branch`, `title`, or `body` regular expressions, and can remove
stale configured labels with `sync-labels: true`.

```yaml
name: Auto Label

on:
  pull_request:
    types: [opened, reopened, synchronize, edited]

permissions:
  contents: read
  pull-requests: write

jobs:
  auto_label:
    runs-on: ubuntu-slim
    steps:
      - uses: release-drafter/release-drafter/autolabeler@v8
```

Example `.github/release-drafter.yml` rules:

```yml
sync-labels: true
autolabeler:
  - labels: ['documentation']
    files:
      - '*.md'
  - labels: ['bug']
    title:
      - '/^fix/i'
```

| Input         | Default               | Description                                                                                                    |
| ------------- | --------------------- | -------------------------------------------------------------------------------------------------------------- |
| `token`       | `${{ github.token }}` | Access token for GitHub API requests.                                                                          |
| `config-name` | `release-drafter.yml` | Configuration target. Relative paths start in `.github/`.                                                      |
| `dry-run`     | `false`               | Logs proposed label additions and removals without modifying the PR.                                           |
| `pr-number`   | `""`                  | Pull request number to fetch and label via API, enabling use on `workflow_run` and `workflow_dispatch` events. |

Outputs: `number` (evaluated pull request number) and `labels` (comma-separated
list of matched labels).

See [`autolabeler/README.md`](autolabeler/README.md) for full rule evaluation
(`stop-on-match`, `fallback`, `sync-labels`), `pr-number` security details, and
the `workflow_run` recipe for labeling fork pull requests without
`pull_request_target`.

## Check pull requests

The read-only Check PR action validates both base-branch and PR-head
configurations (including `_extends` chains) and verifies that the pull request
matches configured category title/label conditions, reporting errors via GitHub
annotations. See [`check-pr/README.md`](check-pr/README.md) for workflow setup,
permissions, validation rules, and outputs.

## Use outside GitHub Actions

The `release-drafter` npm package provides a CLI and programmatic API for
GitHub, GitHub Enterprise Server, Gitea, Forgejo, and GitLab (requires Node.js
24.16 or later). See
[`packages/release-drafter/README.md`](packages/release-drafter/README.md) for
installation, CLI flags, JSON output, and programmatic API usage.

## GitHub Enterprise Server (GHES)

The GitHub Actions runtime passes the action token together with
`GITHUB_SERVER_URL`, `GITHUB_API_URL`, and `GITHUB_GRAPHQL_URL` to the GitHub
adapter. Workflows work on GHES instances supporting the required REST and
GraphQL APIs without `github.com`-specific configuration.

## HTTP proxies

Release Drafter uses Node.js 24's built-in `fetch`. When routing traffic through
`HTTP_PROXY`, `HTTPS_PROXY`, or `NO_PROXY`, set `NODE_USE_ENV_PROXY=1` in the
workflow `env:` block or self-hosted runner `.env` file:

```yaml
- uses: release-drafter/release-drafter@v8
  env:
    NODE_USE_ENV_PROXY: '1'
```

If proxy variables are set without `NODE_USE_ENV_PROXY=1` (or
`--use-env-proxy`), Release Drafter logs a warning with setup instructions.

## Adopters

A non-exhaustive list of projects and organizations using Release Drafter lives
in [ADOPTERS.md](ADOPTERS.md). If you use Release Drafter, feel free to add
yourself.

## Security

See [SECURITY.md](SECURITY.md) for supported versions and how to report security
vulnerabilities privately. Do not open public GitHub issues for security
vulnerabilities.

## Contributing

See [CONTRIBUTING.md](docs/CONTRIBUTING.md) for contribution guidelines.
Contributors must complete
[human self-review](docs/CONTRIBUTING.md#human-review-before-submission) before
publishing changes and confirm policy agreement and self-review in the pull
request checklist.

After installing dependencies, run `vp hooks enable` once per clone (`npm exec -- vp hooks enable` with the local CLI) to enable pre-commit checks.

Maintainers: see [Releasing](docs/CONTRIBUTING.md#releasing) for the release PR
flow and protected GitHub/npm environments.

> [!IMPORTANT]
>
> Before pushing, run `vp run ci` to check formatting, lint, type-check, test,
> and regenerate all build artifacts. Lint warnings fail CI, and CI verifies
> that no uncommitted changes remain afterward.

For help, open
[a GitHub issue](https://github.com/release-drafter/release-drafter/issues/new).
