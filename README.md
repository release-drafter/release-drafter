<!-- markdownlint-disable MD033 -->

<h1 align="center">
  <img src="docs/design/logo.svg" alt="Release Drafter Logo" width="450" />
</h1>

<p align="center">Draft release notes from pull requests and individual commits.</p>

![CI](https://github.com/release-drafter/release-drafter/actions/workflows/ci.yml/badge.svg)

## Usage

Add the
[Release Drafter GitHub Action](https://github.com/marketplace/actions/release-drafter)
to a
[GitHub Actions workflow](https://docs.github.com/actions/about-github-actions/understanding-github-actions).
For example, create `.github/workflows/release-drafter.yml` with this content:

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

The `concurrency` block prevents overlapping runs from racing to create duplicate
draft releases, and `cancel-in-progress: false` lets an active update finish
instead of cancelling it mid-write. If your workflow also runs on events with a
different `github.ref` (such as `release`) or shares a single draft across
triggers, use a fixed `group` name such as `release-drafter`. If multiple
matching drafts already exist, Release Drafter updates the most recently created
matching draft and logs a warning so you can delete the duplicates manually.

### Token permissions

The example above uses the workflow's `GITHUB_TOKEN`; no personal access token
is required for a single-repository workflow. Keep the workflow-level or
job-level `permissions` as narrow as the features you use. To use a custom
token (such as a fine-grained personal access token or GitHub App token), pass
it through the `token` input.

For a fine-grained personal access token, grant access to the target repository
and any other repository referenced by `config-name`, `_extends`, or the
organization's `.github` fallback repository. GitHub automatically grants
**Metadata: Read-only** for selected repositories (which covers repository
metadata lookups such as reading the default branch). Select these repository
permissions based on the action and features you use:

| Permission    | Access | Why it is needed                                                                                                                                                                                                                |
| ------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contents      | Read   | Load configuration through the Contents API (including Check PR, `_extends`, and the `.github` fallback unless using `file:`), list releases, compare commits, and check direct-commit history.                                 |
| Contents      | Write  | Create and update draft or published releases and upload or replace release assets when `files` is configured (not needed with `dry-run: true`).                                                                                |
| Pull requests | Read   | Read pull requests associated with commits (`associatedPullRequests`), recent merged pull requests, pull request refs, changed files (when path rules are configured), and prior merged pull requests for `$NEW_CONTRIBUTORS`.  |
| Pull requests | Write  | Add or remove pull request labels in the Autolabeler action (also covers reading changed files for `files` rules and existing labels for `sync-labels: true`).                                                                  |
| Discussions   | Write  | Create and link a GitHub Discussion when publishing a release with `discussion-category-name` and `publish: true`.                                                                                                              |
| Issues        | Read   | Read closed issues when `include-issues: true` is enabled or closing linked issues (`closingIssuesReferences`) when `use-linked-issues: true` is enabled (including on target repositories for cross-repository linked issues). |

By action:

- **Release Drafter**: needs **Contents: Read and write** (or **Contents:
  Read-only** with `dry-run: true`) and **Pull requests: Read-only** — even on
  `push` events, because commit hydration queries `associatedPullRequests`.
  Also add **Discussions: Read and write** (`discussions: write`) when using
  `discussion-category-name` with `publish: true`, and **Issues: Read-only**
  (`issues: read`) when `use-linked-issues: true` or `include-issues: true` is
  enabled.
- **Autolabeler**: needs **Contents: Read-only** (unless loading configuration
  with `file:`) and **Pull requests: Read and write** (in `dry-run: true` mode,
  **Pull requests: Read-only** suffices if rules use `files` or
  `sync-labels: true`, and no **Pull requests** permission is needed
  otherwise).
- **Check PR**: needs only **Contents: Read-only** (unless loading
  configuration with `file:`) on the target repository and any external
  `config-name`, `_extends`, or `.github` fallback repository. It reads the
  pull request title and labels from the workflow event payload and performs no
  writes. (The CLI `check-pr` command also needs **Pull requests: Read-only**
  to fetch pull request metadata through the REST API.)

The GitHub GraphQL API uses the same underlying repository permissions as the
corresponding REST resources; there is no separate "GraphQL" permission to
select. Unless `use-linked-issues: true` or `include-issues: true` is enabled,
no separate **Issues** permission is required: Autolabeler's label endpoints
(`/issues/{issue_number}/labels`) and `$NEW_CONTRIBUTORS`'s GraphQL
`search(type: ISSUE)` query (`is:pr is:merged`) operate only on pull requests,
so **Pull requests** permission covers both.

For a classic personal access token, use the `repo` scope for private
repositories and `public_repo` for public repositories. Do not add
administration, secrets, Actions, or workflow-file permissions solely for
release drafting.

Workflows triggered by `pull_request` from forks receive a read-only
`GITHUB_TOKEN`. Release Drafter is normally run from `push` events on the
default branch, and Check PR works on `pull_request` from forks because it only
needs `contents: read`. Autolabeler can use `pull_request_target` when labeling
fork pull requests, but that event must not check out or execute untrusted code
from the pull request.

## Use outside GitHub Actions

The `release-drafter` package provides a command-line interface and a programmatic
API for other CI systems, scripts, and applications. It supports GitHub,
GitHub Enterprise Server, Gitea, Forgejo, and GitLab, and requires Node.js 24.16
or later.

See the [package README](./packages/release-drafter/README.md) for installation,
configuration, CLI usage, and programmatic API examples.

## Check pull requests

The read-only Check PR action validates base-branch and proposed configuration,
then checks the pull request against the title or label conditions in both sets
of Release Drafter categories. Failures identify the configuration source and
report syntax, schema, or matching errors in GitHub annotations and logs. See
[`check-pr/README.md`](./check-pr/README.md) for the workflow, permissions,
supported events, and matching behavior.

## Configuration

The action requires a configuration file. By default, it loads
`.github/release-drafter.yml` through the GitHub API. You do not need to check
out the repository.

> [!note]
> See [Configuration loading](./docs/configuration-loading.md) to load a
> generated file, extend another configuration, or load from another
> repository.

### Example

Create `.github/release-drafter.yml` with this content:

```yml
template: |
  ## What's Changed

  $CHANGES
```

When a pull request merges, Release Drafter adds the change to a draft release:

<img src="docs/design/screenshot.png" alt="Screenshot of generated draft release" width="586" />

This example groups changes and calculates the next version number:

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

## Configuration options

The `.github/release-drafter.yml` file supports these keys:

| Key                                    | Required | Description                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `template`                             | Required | The template for the body of the draft release. Use [template variables](#template-variables) to insert values.                                                                                                                                                                                                                                                      |
| `preserve-manual-content`              | Optional | Preserves manual Markdown content written outside Release Drafter HTML comment markers (`<!-- release-drafter:start -->` and `<!-- release-drafter:end -->`) when updating an existing release. Default: `false`. See [Preserve manual release content](#preserve-manual-release-content).                                                                           |
| `header`                               | Optional | Adds text before `template`. Use [template variables](#template-variables) to insert values.                                                                                                                                                                                                                                                                         |
| `footer`                               | Optional | Adds text after `template`. Use [template variables](#template-variables) to insert values.                                                                                                                                                                                                                                                                          |
| `category-template`                    | Optional | The template to use for each category. Use [category template variables](#category-template-variables) to insert values. Default: `"## $TITLE"`.                                                                                                                                                                                                                     |
| `name-template`                        | Optional | The template for the name of the draft release. For example: `"v$NEXT_PATCH_VERSION"`.                                                                                                                                                                                                                                                                               |
| `tag-template`                         | Optional | The template for the tag of the draft release. For example: `"v$NEXT_PATCH_VERSION"`.                                                                                                                                                                                                                                                                                |
| `tag-prefix`                           | Optional | A prefix for release tag filtering. Release Drafter removes the prefix before it parses a matching version. Default: `""`.                                                                                                                                                                                                                                           |
| `version-template`                     | Optional | The template for the next version number. Use it for projects that do not use Semantic Versioning. Default: `"$MAJOR.$MINOR.$PATCH$PRERELEASE"`.                                                                                                                                                                                                                     |
| `include-commits`                      | Optional | Includes commits that are not associated with any pull request. Default: `false`. See [Include individual commits](#include-individual-commits).                                                                                                                                                                                                                     |
| `include-issues`                       | Optional | Includes closed issues in the release window as changes. Default: `false`. See [Include closed issues](#include-closed-issues).                                                                                                                                                                                                                                      |
| `use-linked-issues`                    | Optional | Lists issues closed by merged pull requests instead of the pull requests themselves (GitHub only). Pull requests without linked closing issues fall back to listing the pull request. Default: `false`. See [Use linked issues](#use-linked-issues).                                                                                                                 |
| `change-template`                      | Optional | The generic fallback template for pull requests, commits, and issues. Use [change template variables](#change-template-variables). Default: `"* $CHANGE_TITLE ($CHANGE_REFERENCE) $CHANGE_AUTHORS"`.                                                                                                                                                                 |
| `pr-template`                          | Optional | Overrides `change-template` for pull requests. Supports generic `$CHANGE_*` and pull-request-specific `$PR_*` variables.                                                                                                                                                                                                                                             |
| `commit-template`                      | Optional | Overrides `change-template` for commits. Supports generic `$CHANGE_*` and commit-specific `$COMMIT_*` variables.                                                                                                                                                                                                                                                     |
| `issue-template`                       | Optional | Overrides `change-template` for issues when `use-linked-issues` or `include-issues` is enabled. Supports generic `$CHANGE_*`, issue-specific `$ISSUE_*`, and `$PR_NUMBERS` variables.                                                                                                                                                                                |
| `change-author-template`               | Optional | The template to use for each author in `$CHANGE_AUTHORS`. Supports `$AUTHOR`, `$AUTHOR_MENTION`, and `$AUTHOR_URL`. Default: `"$AUTHOR_MENTION"`.                                                                                                                                                                                                                    |
| `change-authors-separator`             | Optional | The separator between authors in `$CHANGE_AUTHORS`. Default: `", "`. Use `"\n"` with a list-style `change-author-template` for multiline output.                                                                                                                                                                                                                     |
| `change-authors-final-separator`       | Optional | The separator before the final author in `$CHANGE_AUTHORS`. For example, `" and "` produces `@octocat, @cchanche and @jetersen`. Default: the value of `change-authors-separator`.                                                                                                                                                                                   |
| `change-title-escapes`                 | Optional | Characters to escape in `$CHANGE_TITLE`, `$PR_TITLE`, `$COMMIT_TITLE`, and `$ISSUE_TITLE` so that they are not interpreted as Markdown formatting. Default: `""`.                                                                                                                                                                                                    |
| `change-authors-exclude-bots`          | Optional | Exclude bot co-authors from `$CHANGE_AUTHORS`. Pull request and standalone issue primary authors are always retained. Default: `false`.                                                                                                                                                                                                                              |
| `change-authors-exclude-merge-commits` | Optional | Exclude merge commit authors from `$CHANGE_AUTHORS` on pull requests and linked issues. Pull request authors are always retained. Default: `false`.                                                                                                                                                                                                                  |
| `change-body-escapes`                  | Optional | Characters to escape in `$CHANGE_BODY`, `$PR_BODY`, `$COMMIT_BODY`, and `$ISSUE_BODY` before template insertion. Uses title escaping rules with multiline backtick matches. See [Body escaping](#body-escaping). Default: `""`.                                                                                                                                      |
| `no-changes-template`                  | Optional | The template to use when there are no changes. Default: `"* No changes"`.                                                                                                                                                                                                                                                                                            |
| `categories`                           | Optional | Defines how Release Drafter filters and groups changes and selects version increments. Categories support `type`, `when`, `exclusive`, `collapse-after`, and `semver-increment`. See [Categorize changes](#categorize-changes).                                                                                                                                      |
| `exclude-contributors`                 | Optional | Excludes specified usernames or exact Git author names from `$CONTRIBUTORS`. See [Exclude contributors](#exclude-contributors).                                                                                                                                                                                                                                      |
| `new-contributor-template`             | Optional | The template to use for each new contributor in `$NEW_CONTRIBUTORS`. Use [new contributor template variables](#new-contributor-template-variables) to insert values. Default: `"* $AUTHOR_MENTION made their first contribution in $CHANGE_REFERENCE"`.                                                                                                              |
| `no-new-contributor-template`          | Optional | The template to use for `$NEW_CONTRIBUTORS` when there are no new contributors to list. Default: `"* No new contributors"`.                                                                                                                                                                                                                                          |
| `no-contributors-template`             | Optional | The template to use when `$CONTRIBUTORS` has no entries. Default: `"No contributors"`.                                                                                                                                                                                                                                                                               |
| `group-changes`                        | Optional | Groups pull requests whose titles share the same `group` into a single changelog entry. See [Group changes](#group-changes).                                                                                                                                                                                                                                         |
| `replacers`                            | Optional | Searches and replaces content in the generated release body or individual change titles and bodies. See [Replacers](#replacers).                                                                                                                                                                                                                                     |
| `sort-by`                              | Optional | Sorts changes by `date` or `title`. `date` uses the pull request merge date, commit committed date, or issue close date (falling back to the latest closing PR merge date for linked issues). Default: `date`.                                                                                                                                                       |
| `sort-direction`                       | Optional | Sorts the changelog in `ascending` or `descending` order. Default: `descending`.                                                                                                                                                                                                                                                                                     |
| `prerelease`                           | Optional | Creates a prerelease and includes changes since the previous prerelease when one exists. Default: `false`.                                                                                                                                                                                                                                                           |
| `prerelease-identifier`                | Optional | The prerelease identifier, such as `alpha`, `beta`, or `rc`. This option increments the prerelease version. A configuration-file identifier enables `prerelease` unless the workflow has a `prerelease: false` action input. Default: `''`.                                                                                                                          |
| `include-pre-releases`                 | Optional | Includes prereleases when Release Drafter selects the last published release. This option has no effect when `prerelease` is `true`. Default: `false`.                                                                                                                                                                                                               |
| `latest`                               | Optional | Marks a published release as latest. Accepted values: `true`, `false`, and `legacy`. Default: `true`.                                                                                                                                                                                                                                                                |
| `discussion-category-name`             | Optional | Name of the GitHub Discussion category to create and link a discussion to when publishing a release. GitHub-only; only applies when `publish` is `true` and requires `discussions: write` permission on the token.                                                                                                                                                   |
| `commitish`                            | Optional | The release target. Use a branch, commit SHA, fully qualified tag, or pull request ref. Release Drafter resolves tag and pull request refs to commit SHAs. A pull request merge ref forces dry-run mode because its merge commit is temporary. Set `dry-run: true` to suppress the warning. The default is the workflow branch, such as `main` for pushes to `main`. |
| `filter-by-range`                      | Optional | Filter releases whose tag names satisfy a SemVer range. Default: `"*"`.                                                                                                                                                                                                                                                                                              |
| `filter-by-commitish`                  | Optional | Considers only previous releases whose target matches `commitish`. Default: `false`.                                                                                                                                                                                                                                                                                 |
| `pull-request-limit`                   | Optional | Limits results from the `associatedPullRequests` API call. Use this option for long-lived non-default branches. See [#1354](https://github.com/release-drafter/release-drafter/issues/1354). Default: `5`.                                                                                                                                                           |
| `history-limit`                        | Optional | The page size for repository history requests. A smaller value can prevent intermittent GitHub 502 responses. Default: `15`.                                                                                                                                                                                                                                         |

## Template variables

Use these variables in `template`, `header`, and `footer`:

| Variable            | Description                                                                                                             |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `$CHANGES`          | The Markdown list of included pull requests, individual commits, and issues.                                            |
| `$CONTRIBUTORS`     | A comma-separated list of included pull request authors, commit authors/coauthors, and standalone closed issue authors. |
| `$NEW_CONTRIBUTORS` | A Markdown list of primary authors making their first pull request or direct-commit contribution to the project.        |
| `$PREVIOUS_TAG`     | The previous release tag.                                                                                               |
| `$REPOSITORY`       | The current repository.                                                                                                 |
| `$OWNER`            | The current repository owner.                                                                                           |
| `$RESOLVED_TAG`     | The final release tag after expanding `tag-template` or the action's `tag` input override.                              |

Use `$RESOLVED_TAG` to build compare links that include the complete tag,
including any prefix in `tag-template`:

```yaml
tag-template: 'foobar_v$RESOLVED_VERSION'
tag-prefix: foobar_v
template: |
  $CHANGES

  [Full Changelog](https://github.com/$OWNER/$REPOSITORY/compare/$PREVIOUS_TAG...$RESOLVED_TAG)
```

For example, the tag `foobar_v1.9.2` gives `$RESOLVED_TAG` the value
`foobar_v1.9.2`, while `$RESOLVED_VERSION` remains `1.9.2` with the default
`version-template`. The `tag-prefix` setting filters and parses previous tags;
it does not add a prefix to the new tag. If neither `tag-template` nor a `tag`
input is provided, `$RESOLVED_TAG` is empty.

## Category template variables

Use these variables in `category-template`:

| Variable | Description                             |
| -------- | --------------------------------------- |
| `$TITLE` | The category title, such as `Features`. |

## Next version variables

Use these variables in `template`, `header`, `footer`, `name-template`, and
`tag-template`:

| Variable                   | Description                                                                                                                         |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `$NEXT_PATCH_VERSION`      | The next patch version number. If the last tag or release is `v1.2.3`, the value is `v1.2.4`. This is the most commonly used value. |
| `$NEXT_MINOR_VERSION`      | The next minor version number. If the last tag or release is `v1.2.3`, the value is `v1.3.0`.                                       |
| `$NEXT_MAJOR_VERSION`      | The next major version number. If the last tag or release is `v1.2.3`, the value is `v2.0.0`.                                       |
| `$NEXT_PRERELEASE_VERSION` | The next prerelease version. It depends on `prerelease-identifier`. Example: `v1.2.3-beta.3`. Default: `''`.                        |
| `$RESOLVED_VERSION`        | The next version from the matching category `semver-increment` values. See [Version resolver](#version-resolver).                   |

### Next version component helpers

Each `$NEXT_{MAJOR,MINOR,PATCH}_VERSION` variable has component variables:

| Variable                              | Description                                                             |
| ------------------------------------- | ----------------------------------------------------------------------- |
| `$NEXT_MAJOR_VERSION_MAJOR`           | Major component of `$NEXT_MAJOR_VERSION`.                               |
| `$NEXT_MAJOR_VERSION_MINOR`           | Minor component of `$NEXT_MAJOR_VERSION`.                               |
| `$NEXT_MAJOR_VERSION_PATCH`           | Patch component of `$NEXT_MAJOR_VERSION`.                               |
| `$NEXT_MINOR_VERSION_MAJOR`           | Major component of `$NEXT_MINOR_VERSION`.                               |
| `$NEXT_MINOR_VERSION_MINOR`           | Minor component of `$NEXT_MINOR_VERSION`.                               |
| `$NEXT_MINOR_VERSION_PATCH`           | Patch component of `$NEXT_MINOR_VERSION`.                               |
| `$NEXT_PATCH_VERSION_MAJOR`           | Major component of `$NEXT_PATCH_VERSION`.                               |
| `$NEXT_PATCH_VERSION_MINOR`           | Minor component of `$NEXT_PATCH_VERSION`.                               |
| `$NEXT_PATCH_VERSION_PATCH`           | Patch component of `$NEXT_PATCH_VERSION`.                               |
| `$NEXT_PRERELEASE_VERSION_PRERELEASE` | Prerelease segment of `$NEXT_PRERELEASE_VERSION`. Example: `'-beta.3'`. |

## Version template variables

Use these variables in `version-template` to format the
[next version variables](#next-version-variables):

| Variable      | Description                                                     |
| ------------- | --------------------------------------------------------------- |
| `$PATCH`      | The patch version number.                                       |
| `$MINOR`      | The minor version number.                                       |
| `$MAJOR`      | The major version number.                                       |
| `$PRERELEASE` | The prerelease suffix (for example `-rc.0`) or an empty string. |

Use `version-template` for output that does not use Semantic Versioning.

```yaml
version-template: 'ver $MAJOR'
```

> [!IMPORTANT]
>
> To let the next Release Drafter run parse the version, use a value that
> `semver.coerce()` accepts in loose mode.
>
> ```ts
> semver.coerce('ver 1', true) // { version: '1.0.0' }
> ```
>
> To add text to the release name, use `name-template`. Keep the version
> compatible with Semantic Versioning.

## Version resolver

Any category with `semver-increment` contributes to `$RESOLVED_VERSION`. Use
`type: version-resolver` categories when you want version resolution rules that
do not also render a changelog section.

Before version resolution runs, any `pre-include` and `pre-exclude` categories
filter the candidate changes. After that:

- `type: changelog` categories contribute only for changes assigned to that
  changelog category.
- `type: version-resolver` categories contribute from their own matches without
  rendering a changelog section.
- The highest matching increment wins across both category types.

Category order matters when `exclusive` is `true`. Release Drafter evaluates
exclusivity independently for changelog and version resolver categories.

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
    semver-increment: 'patch'
    when:
      label: 'patch'
  - type: 'version-resolver'
    semver-increment: 'patch'
```

This example:

- Uses matching categories to resolve `major`, `minor`, or `patch`.
- Uses the category with no `when` as the fallback when nothing else matches.
- Selects the highest Semantic Versioning increment across matching categories.

## New contributor template variables

Use these variables in `new-contributor-template`. The `$CHANGE_*` values refer
to the contributor's first included pull request or direct commit:

| Variable            | Description                                                                                     |
| ------------------- | ----------------------------------------------------------------------------------------------- |
| `$AUTHOR`           | The new contributor's username or Git author name.                                              |
| `$AUTHOR_MENTION`   | The new contributor's mention when a forge account is known, otherwise the Git author name.     |
| `$AUTHOR_URL`       | The contributor profile URL when the forge associates the Git author with an account.           |
| `$CHANGE_TYPE`      | `pull-request` or `commit`.                                                                     |
| `$CHANGE_TITLE`     | The pull request title or commit headline.                                                      |
| `$CHANGE_URL`       | The pull request or commit URL.                                                                 |
| `$CHANGE_REFERENCE` | `#42` for a pull request or a linked short SHA such as ``[`abc1234`](https://example/commit)``. |
| `$CHANGE_DATE`      | The pull request merge date or commit committed date.                                           |

## Change template variables

Use generic `$CHANGE_*` variables in `change-template`, `pr-template`,
`commit-template`, and `issue-template`:

| Variable             | Description                                                                                                                                                         |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `$CHANGE_TYPE`       | `pull-request`, `commit`, or `issue`.                                                                                                                               |
| `$CHANGE_CATEGORY`   | The matched category title, or an empty string for uncategorized changes.                                                                                           |
| `$CHANGE_TITLE`      | The pull request title, commit headline, or issue title.                                                                                                            |
| `$CHANGE_BODY`       | The pull request body, commit message body, or issue body.                                                                                                          |
| `$CHANGE_URL`        | The pull request, commit, or issue URL.                                                                                                                             |
| `$CHANGE_REFERENCE`  | `#42` for a pull request or same-repo issue, `owner/repo#42` for a cross-repo linked issue, or a linked short commit SHA.                                           |
| `$CHANGE_AUTHOR`     | The primary author's username or Git author name (for linked issues, the newest closing PR's author; for standalone closed issues, the issue author).               |
| `$CHANGE_AUTHOR_URL` | The primary author's profile URL when the forge supplies one.                                                                                                       |
| `$CHANGE_AUTHORS`    | All change authors (for linked issues, across all closing PRs and commits; for standalone closed issues, the issue author), rendered with `change-author-template`. |
| `$CHANGE_DATE`       | The pull request merge date, commit committed date, or issue close date (falling back to closing PR merge date for linked issues).                                  |

`pr-template` also supports `$PR_NUMBER`, `$PR_NUMBERS`, `$PR_TITLE`, `$PR_BODY`, `$PR_URL`,
`$PR_AUTHOR`, `$PR_AUTHOR_URL`, `$PR_BASE_REF_NAME`, `$PR_HEAD_REF_NAME`, and
`$PR_MERGED_DATE`. `$PR_NUMBERS` lists every PR in a grouped entry, prefixed
with `#` and separated by `, `, oldest first. Single-valued PR fields use the
newest member; `$CHANGE_AUTHORS` includes authors of every member.

`commit-template` also supports `$COMMIT_SHA`, `$COMMIT_SHA_SHORT`,
`$COMMIT_TITLE`, `$COMMIT_BODY`, `$COMMIT_MESSAGE`, `$COMMIT_URL`,
`$COMMIT_AUTHOR`, `$COMMIT_AUTHOR_URL`, `$COMMIT_AUTHORED_DATE`, and
`$COMMIT_COMMITTED_DATE`.

`issue-template` also supports `$ISSUE_NUMBER`, `$ISSUE_TITLE`, `$ISSUE_BODY`,
`$ISSUE_URL`, `$ISSUE_REPOSITORY`, `$ISSUE_AUTHOR`, `$ISSUE_AUTHOR_URL`,
`$ISSUE_CREATED_DATE`, `$ISSUE_CLOSED_DATE`, and `$PR_NUMBERS`.
`$ISSUE_AUTHOR` and `$ISSUE_AUTHOR_URL` always represent the user who opened
the issue. For linked issues (`use-linked-issues: true`), `$CHANGE_AUTHOR`,
`$CHANGE_AUTHOR_URL`, and `$CHANGE_AUTHORS` credit the code authors from the
closing pull request(s) and their commits, and `$PR_NUMBERS` lists every
closing pull request prefixed with `#` and separated by `, `, oldest first.
For standalone closed issues (`include-issues: true` without closing pull
requests), `$CHANGE_AUTHOR`, `$CHANGE_AUTHOR_URL`, and `$CHANGE_AUTHORS`
credit the issue author, and `$PR_NUMBERS` is empty.
Version 8 removes the old unprefixed change variables, including `$TITLE`,
`$NUMBER`, `$NUMBERS`, `$BODY`, `$URL`, and `$AUTHORS`. These names remain valid in their
separate category, author, and version template contexts where documented.
`new-contributor-template` also replaces `$NUMBER` and `$URL` with
`$CHANGE_REFERENCE` and `$CHANGE_URL`.

For a multiline author list, render each author with `$AUTHOR` and join them
with a newline:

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

Use `$AUTHOR_MENTION` instead of `$AUTHOR` in `change-author-template` to create
GitHub mentions. Release Drafter renders GitHub App bots as linked
mentions, for example `[@dependabot[bot]](https://github.com/apps/dependabot)`.
`$CHANGE_CATEGORY` preserves `categories[].title`; configure the title with the
casing required by the output.

## Use linked issues

Set `use-linked-issues: true` to list the GitHub issues closed by each merged
pull request (`closingIssuesReferences`) instead of listing the pull request
itself:

```yaml
use-linked-issues: true
issue-template: '* $ISSUE_TITLE ($CHANGE_REFERENCE, closed by $PR_NUMBERS) $CHANGE_AUTHORS'
```

- **GitHub only:** Linked issues are supported on GitHub only. When enabled on
  Gitea, Forgejo, or GitLab, Release Drafter logs a warning and falls back to
  listing pull requests.
- **Permissions:** The token needs `issues: read` permission in addition to
  `contents: read` and `pull-requests: read` (the default `GITHUB_TOKEN` has
  read access to issues in the current repository unless restricted). Reading
  cross-repository linked issues requires read access to the target repository.
- **Fallback for unlinked pull requests:** Any merged pull request with zero
  accessible closing issues falls back to listing the pull request itself so
  unlinked changes are not silently dropped.
- **Multiple issues and deduplication:** A pull request that closes multiple
  issues expands into one entry per issue. If multiple merged pull requests
  close the same issue, Release Drafter lists the issue once and aggregates the
  closing pull requests in `$PR_NUMBERS`, `$CHANGE_AUTHORS`, and path matching.
- **Cross-repository and inaccessible issues:** Same-repository issues render
  `$CHANGE_REFERENCE` as `#123`; cross-repository issues render as
  `owner/repo#123`. If a pull request references an issue in a repository the
  token cannot access, Release Drafter logs a warning and skips that issue
  without failing the run.
- **Categories and version resolution:** `when.labels` matches the linked
  issue's labels, `when.conventional` matches the linked issue's title, and
  `when.paths` inherits the changed files from the issue's closing pull
  request(s).
- **Contributor attribution:** `$CONTRIBUTORS`, `$NEW_CONTRIBUTORS`,
  `$CHANGE_AUTHOR`, and `$CHANGE_AUTHORS` continue to credit the code authors
  from the closing pull request(s) and their commits rather than the issue
  reporter. Use `$ISSUE_AUTHOR` and `$ISSUE_AUTHOR_URL` in `issue-template` if
  you also want to credit the issue reporter.

## Include individual commits

Set `include-commits: true` to render commits that are not associated with a
pull request. Release Drafter suppresses a commit when the forge reports any
pull request association, even if that pull request is later excluded from the
changelog. If the forge cannot determine the association safely, the commit is
omitted with a warning rather than risk rendering both the pull request and its
commit.

Individual commits use the same categories and version resolution as pull
requests. `when.conventional` parses the commit message. Label and path
predicates apply only to pull requests, so a condition combining conventional
syntax with a label or path does not match commits.

With `sort-by: date`, Release Drafter orders pull requests by merge date and
commits by **committed date**. It intentionally does not use authored date:
rebases and cherry-picks can preserve an old authored date even though the
commit entered the release branch later. `$COMMIT_AUTHORED_DATE` remains
available when that original metadata is useful in output.

Set `change-authors-exclude-bots: true` to exclude bot co-authors from `$CHANGE_AUTHORS`.
Commit authors identified as bots by the forge or whose logins end in `[bot]`
are excluded. Unlinked commit authors are retained unless identified as bots.
Pull request authors are always retained. This option does not change
`$CHANGE_AUTHOR`, `$CONTRIBUTORS`, or `$NEW_CONTRIBUTORS`.

Set `change-authors-exclude-merge-commits: true` to exclude authors of merge
commits (commits with more than one parent) from `$CHANGE_AUTHORS` on pull
requests and linked issues. Pull request authors are always retained, and
non-merge commits associated with the pull request—such as regular, squash, or
rebased commits—are unaffected. Direct merge commits included via
`include-commits: true` retain their own commit authors. This option does not
change `$CHANGE_AUTHOR`, `$CONTRIBUTORS`, or `$NEW_CONTRIBUTORS`.

## Include closed issues

Set `include-issues: true` to include closed issues from the release window as
first-class changes across GitHub, GitLab, Gitea, and Forgejo. When
`include-issues` is `false` (default), Release Drafter makes no closed-issue
list API calls.

Unlike pull requests and commits—which are discovered via git-graph ancestry
between the baseline ref and target commitish—closed issues are matched by their
**`closedAt` timestamp**:

- Lower bound (exclusive): strictly after the previous published release's
  publication/creation timestamp (or the baseline commit's timestamp when
  `--from` / `from` targets a ref without a matching published release).
- Upper bound (inclusive, when applicable): when `commitish` targets an
  existing published release tag, closed issues are bounded up to and including
  that release's timestamp. When drafting on a live branch such as `main`, no
  upper cap is applied so issues closed manually or auto-closed by direct
  commits (`fix #123`) after the last commit are still included.
- On GitHub, only issues closed as `COMPLETED` (or legacy issues with no state
  reason) are included; issues closed as `NOT_PLANNED` or `DUPLICATE` are
  excluded.
- On GitLab, confidential issues are excluded (`confidential=false`) so private
  issues are not leaked into release notes.
- On GitHub Actions, enabling `include-issues: true` requires `issues: read` in
  workflow `permissions:` (or **Issues: Read-only** on a fine-grained personal
  access token).

When both `use-linked-issues: true` and `include-issues: true` are enabled
together, Release Drafter deduplicates issues by repository and issue number:
issues already represented via a closing pull request keep their linked-issue
entry (preserving `$PR_NUMBERS`, PR code-author attribution, and changed-file
path matching), while issues closed without a merged pull request (for example,
manually closed or closed by a direct commit `fix #123`) are added once as
standalone closed issues.

Closed issues participate in `categories` (`pre-include`, `pre-exclude`,
`changelog`, and `version-resolver`) and `sort-by`:

- `when.labels`, `when.exclude-labels`, and `when.conventional` match against
  the issue's labels and title; `when.paths` does not match standalone closed
  issues (just like commits), while linked issues inherit `changedFiles` from
  their closing pull requests.
- `sort-by: date` orders pull requests by merge date, commits by committed
  date, and closed issues by `closedAt`.
- Standalone closed issue authors populate `$CHANGE_AUTHOR`, `$CHANGE_AUTHORS`
  (primary issue authors are always retained even when
  `change-authors-exclude-bots: true`), and `$CONTRIBUTORS` (respecting
  `exclude-contributors` and pre-filter categories). Standalone closed issue
  authors do not contribute to `$NEW_CONTRIBUTORS`, which tracks first-time
  code contributions from pull requests and direct commits.

To mix closed issues into label categories alongside pull requests:

```yaml
include-issues: true
issue-template: '* $ISSUE_TITLE (#$ISSUE_NUMBER) @$ISSUE_AUTHOR'
categories:
  - title: '🚀 Features'
    semver-increment: 'minor'
    when:
      label: 'enhancement'
  - title: '🐛 Bug Fixes'
    when:
      label: 'bug'
```

To group closed issues into a dedicated **Closed Issues** section alongside
pull request categories, use `when.change-type`:

```yaml
include-issues: true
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

To draft release notes exclusively from closed issues (ignoring pull requests):

```yaml
include-issues: true
categories:
  - type: 'pre-include'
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

### Body escaping

Use `change-body-escapes` to escape selected characters in `$CHANGE_BODY` independently
of `change-title-escapes`. For example, escape `<` to display HTML comments and
tags as text:

```yaml
change-template: |-
  * $CHANGE_TITLE ($CHANGE_REFERENCE)

  $CHANGE_BODY
change-body-escapes: '<'
```

Release Drafter prefixes selected characters with a backslash, preserving
existing backslash escapes. As with title escaping, `@` and `#` receive an HTML
comment to prevent mentions. As with title escaping, backtick-delimited text
is skipped unless backticks are selected for escaping. In bodies, these matches
can span multiple lines, preserving examples in backtick code fences. This
setting escapes characters without parsing Markdown.

This setting makes HTML comments visible; it does not remove their contents or
filter instructions in pull request text. Use [replacers](#replacers) with
`target: change-body` to remove unwanted sections before escaping. Escaping
applies to `$CHANGE_BODY`, `$PR_BODY`, `$COMMIT_BODY`, and `$ISSUE_BODY` before
template insertion. Global replacers run on the generated release body afterward.

## Categorize changes

The `categories` option defines the change classification sequence:

- `type: changelog` groups matching changes in the rendered release notes.
- `type: pre-include` keeps only matching changes for later processing.
- `type: pre-exclude` removes matching changes before changelog generation.
- `type: version-resolver` affects `$RESOLVED_VERSION` without rendering a
  changelog section.

`pre-include` always runs before `pre-exclude`, and both category types affect
both changelog generation and version resolution.

Release Drafter evaluates categories in configuration order. By default, a
change can match multiple categories of the same type. Setting
`exclusive: true` on a `changelog` or `version-resolver` category stops later
categories of that same type from also matching the same change.

Each category supports these keys:

| Key                | Applies to                      | Description                                                                                                                                               |
| ------------------ | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `type`             | All categories                  | Category behavior. Defaults to `changelog`.                                                                                                               |
| `title`            | `changelog`                     | Required for changelog categories because `category-template` renders it. Ignored for `pre-include`, `pre-exclude`, and `version-resolver`.               |
| `when`             | All categories                  | Match conditions. Omit it or use an empty array to match all changes.                                                                                     |
| `exclusive`        | `changelog`, `version-resolver` | Prevents later categories of the same type from also matching the same change. Defaults to `false`.                                                       |
| `collapse-after`   | `changelog`                     | Collapses long changelog sections into `<details>`. `0` always collapses, `-1` disables collapsing. Defaults to `-1`.                                     |
| `semver-increment` | `changelog`, `version-resolver` | Version increment contributed by matching changes. Can be `major`, `minor`, or `patch`. Defaults to `patch`. Ignored for `pre-include` and `pre-exclude`. |

Each category can define `when` in one of these forms:

- One condition object.
- An array of condition objects. A match against one object is sufficient.

Within one condition, change type, conventional commit, label, and path
predicates are combined with AND logic.

The condition keys are:

| Key                   | Description                                                                                                                       |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `change-type`         | Shorthand for one `change-types` entry (`pull-request`, `commit`, or `issue`).                                                    |
| `change-types`        | Change types to match (`pull-request`, `commit`, or `issue`).                                                                     |
| `conventional`        | Conventional commit predicates to compare against the change title or message.                                                    |
| `label`               | Shorthand for one `labels` entry.                                                                                                 |
| `labels`              | Label patterns (exact names, `*` wildcards, or `/pattern/flags` regexes) to compare against pull request or issue labels.         |
| `labels-mode`         | Method for label matching. Default: `any`.                                                                                        |
| `exclude-label`       | Shorthand for one `exclude-labels` entry.                                                                                         |
| `exclude-labels`      | Label patterns (exact names, `*` wildcards, or `/pattern/flags` regexes) that exclude matching PRs or issues from this condition. |
| `exclude-labels-mode` | Method for excluded label matching (`any` or `all`). Default: `any`.                                                              |
| `path`                | Shorthand for one `paths` entry.                                                                                                  |
| `paths`               | Glob patterns to compare against the files changed by the change.                                                                 |
| `paths-mode`          | Method for path matching. Default: `any`.                                                                                         |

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
    collapse-after: 0
    exclusive: true
    when:
      label: 'dependencies'
  - type: 'pre-exclude'
    when:
      label: 'skip-changelog'
```

The `labels-mode`, `exclude-labels-mode`, and `paths-mode` options control the
comparison of configured labels, excluded labels, and path patterns. `any` is
the default. Path matching uses the pull request's changed files.

The `conventional` option parses the pull request title or commit message as a
conventional commit header. Set it to `true` to match any conventional change,
or configure
`type`/`types`, `scope`/`scopes`, and `breaking`:

```yml
categories:
  - title: 'Conventional Changes'
    when:
      conventional: true
  - title: '🚀 Features'
    semver-increment: 'minor'
    when:
      conventional:
        type: 'feat'
  - title: '💥 Breaking API Changes'
    semver-increment: 'major'
    when:
      conventional:
        type: 'feat'
        scope: 'api'
        breaking: true
```

Within a condition, `label` is shorthand for a single `labels` entry. If both
`label` and `labels` are present, they are combined before `labels-mode` is
applied. With the default `labels-mode: any`,
`labels: ["feature", "enhancement"]` matches pull requests carrying either
label.

Label entries in `label`/`labels` and `exclude-label`/`exclude-labels` support
three matching forms:

- **Exact label name** (for example `bug`, `[bug]`, or `feat(ui)`): matched
  literally. Characters such as `[`, `(`, `?`, and `+` stay literal.
- **Wildcard `*`** (for example `ui/*`, `*:bug`, or `pkg-*-core`): `*` matches
  any sequence of characters across the full label name, while all other
  characters stay literal.
- **Regular expression literal** (`/pattern/flags`, for example `/^area\//i`):
  matched as a JavaScript regular expression. Stateful `g` and `y` flags are
  ignored. Invalid regular expressions fail configuration validation.

```yml
categories:
  - title: '🎨 UI'
    when:
      label: 'ui/*'
  - title: '🧭 Area'
    when:
      labels:
        - '/^area\//i'
        - 'pkg-*-core'
```

Use `exclude-label` or `exclude-labels` to exclude pull requests with specific
labels from matching a condition while keeping your preferred category order.
For example, to keep `📦 Dependencies` at the bottom of your release notes even
when Dependabot also adds `major`, `minor`, or `patch`:

```yml
categories:
  - title: '🔴 Major changes'
    semver-increment: 'major'
    when:
      label: 'major'
      exclude-label: 'dependencies'
  - title: '🟠 Minor changes'
    semver-increment: 'minor'
    when:
      label: 'minor'
      exclude-label: 'dependencies'
  - title: '🟡 Patch changes'
    semver-increment: 'patch'
    when:
      label: 'patch'
      exclude-label: 'dependencies'
  - title: '📦 Dependencies'
    collapse-after: 0
    when:
      label: 'dependencies'
```

If both `exclude-label` and `exclude-labels` are present, they are combined
before `exclude-labels-mode` is applied. `exclude-labels-mode` defaults to
`any` (exclude when the pull request carries a label matching at least one
listed pattern) and also supports `all` (exclude only when every listed pattern
matches at least one pull request label). A condition with only `exclude-label`
or `exclude-labels` matches any change that is not excluded.
Likewise, `path` is shorthand for a single `paths` entry. If both `path` and
`paths` are present, they are combined before `paths-mode` is applied.

The matching modes are:

- `any`: at least one change value matches a configured pattern
- `all`: every configured pattern matches at least one change value
- `only`: every change value matches at least one configured pattern (`labels-mode` and `paths-mode` only)
- `exactly`: both `all` and `only` hold — every configured pattern matches at
  least one change value and every change value matches at least one configured
  pattern (`labels-mode` and `paths-mode` only)

If a condition does not configure any `label`/`labels`,
`exclude-label`/`exclude-labels`, or `path`/`paths`, the corresponding `*-mode`
setting has no effect.

An omitted or empty `when` matches all changes, but the meaning depends on the
category type:

- At most one `type: changelog` category can omit `when`. It receives otherwise
  uncategorized changes.
- A `type: version-resolver` category with no `when` is the fallback when no
  other version resolver category matches.
- `pre-include` and `pre-exclude` categories with no `when` match every change.

Release Drafter groups changes that have matching labels or paths:

<img src="docs/design/screenshot-2.png" alt="Screenshot of generated draft release with categories" width="586" />

Use the [Autolabeler action](#autolabeler) to add these labels.

Set `collapse-after` to collapse a category that has more than the specified
number of rendered entries. A value of `0` always collapses the category. A value
of `-1` disables collapsing.

```yml
categories:
  - title: '⬆️ Dependencies'
    collapse-after: 3
    when:
      label: 'dependencies'
```

## Exclude changes

Use a `type: pre-exclude` category to exclude changes. For example, add this
category to `.github/release-drafter.yml`:

```yml
categories:
  - type: 'pre-exclude'
    when:
      label: 'skip-changelog'
```

Release Drafter excludes changes with the `skip-changelog` label from the
release draft.

## Include changes

Use a `type: pre-include` category to include only a subset of changes. Release
Drafter keeps changes that match at least one `pre-include` category. For
example, add this category to `.github/release-drafter.yml`:

```yml
categories:
  - type: 'pre-include'
    when:
      labels:
        - 'app-foo'
```

Release Drafter includes only changes with the `app-foo` label in the release
draft.

## Exclude contributors

By default, `$CONTRIBUTORS` contains the names or usernames of all release
contributors. Use `exclude-contributors` to remove specified usernames or exact
Git author names from the list.

```yml
exclude-contributors:
  - 'myusername'
```

## Group changes

Use `group-changes` to group pull requests that repeatedly update the same thing
into a single changelog entry. A dependency that a bot bumps several times
between releases then appears once, with the full version range and every pull
request number:

```yml
pr-template: '* $CHANGE_TITLE ($PR_NUMBERS) $CHANGE_AUTHORS'

group-changes:
  - pattern: '/^Bump (?<group>.+?) from (?<from>\S+) to (?<to>\S+)$/'
    title-template: 'Bump $GROUP from $FIRST_FROM to $LAST_TO'
```

```
* Bump lib from 1.0.0 to 1.3.0 (#41, #42, #44) @dependabot[bot]
* Bump other-lib from 2.0.0 to 2.1.0 (#43) @dependabot[bot]
```

Release Drafter matches `pattern` against the pull request title. Write it as a
regular expression literal, such as `/…/i`, because a plain string is matched
literally and cannot hold capture groups. A `group` capture group is required
and holds the value that changes are grouped by. Release Drafter skips a rule it
cannot use and reports the reason in the action log.

Add a `group_<name>` capture group for every further value that has to match
before two pull requests are grouped. A bump of the same dependency in another
submodule then stays a change of its own:

```yml
group-changes:
  - pattern: '/^Bump (?<group>.+?) from (?<from>\S+) to (?<to>\S+)(?<group_in> in .+)?$/'
    title-template: 'Bump $GROUP from $FIRST_FROM to $LAST_TO$GROUP_IN'
```

```
* Bump lib from 1.0.0 to 1.2.0 in /module-a (#41, #43) @dependabot[bot]
* Bump lib from 1.0.0 to 1.1.0 in /module-b (#42) @dependabot[bot]
```

An entry is one combination of the `group` value and every `group_<name>` value,
so `lib` in `/module-a` and `lib` in `/module-b` stay two entries.

`title-template` builds `$CHANGE_TITLE` of a grouped entry:

| Variable        | Description                                                                      |
| --------------- | -------------------------------------------------------------------------------- |
| `$GROUP`        | The value of the `group` capture group.                                          |
| `$GROUP_<NAME>` | The value of a corresponding `group_<name>` capture group.                       |
| `$FIRST_<NAME>` | The value of the `<name>` capture group in the oldest pull request of the entry. |
| `$LAST_<NAME>`  | The value of the `<name>` capture group in the newest pull request of the entry. |

Release Drafter applies the first rule that matches, groups changes within each
category separately, and orders the pull requests of an entry by merge date. An
entry keeps the position of its newest pull request, which is also the source of
`$PR_NUMBER`, `$CHANGE_AUTHOR`, `$CHANGE_BODY`, and `$CHANGE_URL`. `$CHANGE_AUTHORS` lists the authors of every
pull request of the entry. A capture group that did not participate in the match
holds an empty value, and a group that matches a single pull request keeps its
original title.

`collapse-after` counts entries, so grouped changes count as one. Release
Drafter matches `pattern` against the original pull request titles, before the
changelog body exists. Global replacers run after assembling the body, so their
`search` sees the title that `title-template` built, not the original ones.
Replacers with `target: change-title` also see the grouped title, before escaping.

## Replacers

Use `replacers` to search and replace content. Each replacer accepts a `target`:

- `global` (default): the assembled release body, including templates and
  inserted change content. Existing replacers without a target keep this behavior.
- `change-body`: each pull request, linked issue, or commit's `$CHANGE_BODY`, before `change-body-escapes` and
  insertion into `change-template`. Titles and release-template content are
  unaffected. For grouped entries, this uses the newest pull request's body.
- `change-title`: the `$CHANGE_TITLE` inserted into `change-template`, before
  `change-title-escapes`. For grouped entries, this uses the synthesized title.
  Category matching, grouping rules, sorting, and version resolution use the
  original pull request or commit data.

Release Drafter applies title and body rules first, then global rules after
assembling the release body. Rules run in configuration order within each target.

Version and tag placeholders, such as `$RESOLVED_VERSION` and `$RESOLVED_TAG`,
expand in a final pass after global replacements. This includes placeholders
introduced by replacers. Scoped rules see the literal placeholders, and their
expanded values do not pass through change escaping or replacers again.

```yml
replacers:
  - target: change-title
    search: '/^(?:feat|fix|chore)(?:\([^)]*\))?!?: (.*)$/'
    replace: '\u$1' # Remove a conventional-commit prefix and capitalize the title
  - target: change-body
    search: '/<!--.*?-->/gs'
    replace: '' # Remove hidden PR-template sections, including multiline comments
  - search: '/CVE-(\d{4})-(\d+)/g'
    replace: 'https://cve.mitre.org/cgi-bin/cvename.cgi?name=CVE-$1-$2'
  - search: 'myname'
    replace: 'My Name'
  - search: '/- ([a-z])/g'
    replace: '- \u$1' # Uppercase the first letter of each changelog entry
```

Release Drafter parses `search` as a regular expression. `replace` supports the
[Visual Studio Code replacement syntax](https://code.visualstudio.com/docs/editing/codebasics#_case-changing-in-regex-replace).
Regex body replacers match raw text, including code examples; they do not parse Markdown.

Each rule also accepts `not-found`: `full` (the default) retains the current
target text when `search` has no match, while `empty` clears it. Later rules for
the same target still run. A match with an empty capture is still a match.

To select a section without writing a regex, use `section` in a `change-body`
rule instead of `search` and `replace`:

```yml
replacers:
  - target: change-body
    section: '## Release information'
    not-found: empty
```

The rule selects the content under the first matching heading, excluding the
heading itself. It retains nested headings and stops at the next heading of
an equal or higher level, or the end of the body. Selectors use `#`-style
headings with one to six hashes and match the level and literal heading text
case-sensitively. Optional closing hashes and surrounding spaces in heading
text are ignored. Headings inside fenced code blocks and standalone HTML
comment blocks are ignored.

Section selection scans lines rather than parsing all Markdown. Underlined
headings do not select or end a section. Inline heading formatting is matched
literally, and list or block-quote nesting is not interpreted. Regex rules remain
available for other extraction patterns.

The selected content keeps its whitespace and line endings. `not-found: empty`
clears the body when the heading is absent; `full` (the default) retains the
current body. An empty selected section stays empty with either fallback.
Bodies that are null or omitted are treated as empty when section rules are
configured. Section and regex rules run in configuration order before body
escaping and template insertion, so you can combine extraction and cleanup.

## Preserve manual release content

By default, Release Drafter replaces the entire body of an existing draft
release on each run. Set `preserve-manual-content: true` in your configuration
to keep hand-written release notes, upgrade guides, or checklists outside an
HTML-comment-delimited managed block:

```yml
preserve-manual-content: true
template: |
  ## Changes

  $CHANGES
```

When enabled, Release Drafter wraps the generated output between
`<!-- release-drafter:start -->` and `<!-- release-drafter:end -->` comments
(which are invisible when rendered in Markdown). You can add any Markdown
before the start marker or after the end marker:

```markdown
## Upgrade Guide

Review the breaking changes before upgrading to this release.

<!-- release-drafter:start -->

## Changes

- feat: add support for custom notes (#42) @octocat

<!-- release-drafter:end -->

## Release Checklist

- [x] Verify staging deployment
- [ ] Publish documentation
```

On subsequent runs, Release Drafter replaces only the span from
`<!-- release-drafter:start -->` through `<!-- release-drafter:end -->` and
preserves all surrounding manual prose verbatim:

- **New releases and existing releases without markers:** Release Drafter wraps
  the generated body in the start and end markers. If an existing release has a
  non-empty body without any markers, Release Drafter replaces it with the
  wrapped output and logs an informational message noting that markers have been
  added for future runs.
- **Replacers and template variables:** `replacers` (including `target: global`)
  and template variable expansion run only on the newly generated block before
  splicing, so manual prose outside the markers is never modified.
- **Marker injection hardening:** Any occurrence of the start or end marker
  strings inside the generated section (for example, from a pull request title
  or body) is stripped with a warning before wrapping so untrusted input cannot
  break the markers.
- **Malformed markers:** If an existing release body has an unpaired start or
  end marker, reversed markers (`end` before `start`), or duplicate markers,
  Release Drafter logs a warning and keeps the existing release body unchanged
  so manual content is never silently overwritten or truncated.
- **Forges and dry runs:** Works for draft releases on GitHub, Gitea, and
  Forgejo, for updating an existing tagged release on GitLab, and in `dry-run`
  mode.

## Autolabeler

Use the Autolabeler action to add labels to pull requests and optionally remove
configured labels that no longer match.

```yaml
name: Auto Label

on:
  pull_request:
    # Autolabeler handles these event types.
    types: [opened, reopened, synchronize, edited]
  # Use pull_request_target to label pull requests from forks.
  # pull_request_target:
  #   types: [opened, reopened, synchronize, edited]

permissions:
  contents: read
  pull-requests: write

jobs:
  auto_label:
    runs-on: ubuntu-slim
    steps:
      # Runs Autolabeler.
      - uses: release-drafter/release-drafter/autolabeler@v8
```

The available matchers are `files` for glob patterns and `branch`, `title`, and
`body` for regular expressions. Autolabeler evaluates each matcher
independently. A rule matches if at least one matcher succeeds. Use `labels`
with a nonempty list of nonempty strings. The scalar `label` option remains
supported for backward compatibility. Each rule must specify at least one of
these options. If both are supplied, Autolabeler combines them, using `labels`
first and then `label`. Autolabeler adds
all labels from matching rules, removes duplicates, and preserves their
configuration order.

Rules run in configuration order. Set `stop-on-match: true` on a rule to stop
evaluating later rules after that rule matches and adds all its labels. Labels
from earlier matching rules are retained. A rule that does not match never
stops evaluation. The default is `false`, so all rules are evaluated.

Set `fallback: true` on one rule to add its labels when no ordinary rule
matches. A fallback rule must not specify matchers. It runs after ordinary
rules regardless of its position in the list, including when it is the only
rule. The default is `false`; an ordinary rule without matchers adds no labels.
Only one fallback rule is supported. `fallback: true` and `stop-on-match: true`
are mutually exclusive.

Without a fallback rule, a run with no matches adds no labels. An empty
`autolabeler: []` list also adds no labels. Existing labels do not affect rule
matching or fallback selection.

Set top-level `sync-labels: true` in the configuration to remove configured
labels that are not selected by the current run. The default is `false`, which
preserves the existing behavior of only adding labels. With syncing enabled,
changing a PR title from `fix: ...` to `feat: ...` can replace a configured
`patch` label with `minor`. Include the `edited` event in your workflow to
reevaluate title and body changes.

Syncing manages labels from every valid rule, including fallback labels and
rules skipped by `stop-on-match`. A label stays when any evaluated rule selects
it. Matching an ordinary rule removes stale fallback labels; selecting the
fallback removes stale ordinary labels. Labels outside the current valid rules
are preserved, including labels whose rules were removed from the config or
skipped because of invalid regular expressions. An empty rule list removes no
labels. Configured labels added manually are also managed. Label names are
compared without regard to case. The `dry-run` input reports proposed additions
and removals without changing labels. The `labels` output remains the labels
selected by the configuration.

```yml
# .github/release-drafter.yml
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

# Add the remaining Release Drafter configuration here.
```

In this example, a matching documentation rule adds both `chore` and
`documentation`. A matching bug rule adds `bug` and skips the enhancement rule,
while keeping any documentation labels already selected. A pull request that
matches none of the ordinary rules receives `needs-triage` and `uncategorized`.

### Autolabeler inputs

| Input         | Description                                                                                                                                                                     |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `token`       | Access token for GitHub API requests. Default: `${{ github.token }}`.                                                                                                           |
| `config-name` | Autolabeler configuration target. A relative path starts in the repository's `.github` directory. Default: `release-drafter.yml`.                                               |
| `dry-run`     | Prevents label updates. The action logs the labels that it would add or remove. Default: `false`.                                                                               |
| `pr-number`   | Pull request number to label. Fetches the pull request from GitHub instead of reading the event payload, allowing use on events such as `workflow_run` and `workflow_dispatch`. |

When `pr-number` is provided, it must be a positive integer. Autolabeler fetches
the pull request from GitHub and uses that pull request even if the workflow
also has a `pull_request` event payload. Configuration is loaded from the
trusted workflow ref (or the repository's default branch when the workflow ref
is a pull request ref), never from an untrusted pull request head.

### Labeling fork pull requests with `workflow_run`

To label pull requests from forks without using `pull_request_target`, split
labeling into two workflows: an unprivileged `pull_request` workflow that
uploads the pull request number as an artifact, and a `workflow_run` workflow on
the default branch that validates the artifact and passes `pr-number` to
Autolabeler.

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
      - name: Read PR number
        id: pr-number
        run: |
          pr_number="$(tr -d '[:space:]' < pr_number.txt)"
          if [[ ! "$pr_number" =~ ^[1-9][0-9]*$ ]]; then
            echo "Invalid PR number" >&2
            exit 1
          fi
          printf 'pr_number=%s\n' "$pr_number" >> "$GITHUB_OUTPUT"
      - uses: release-drafter/release-drafter/autolabeler@v8
        with:
          pr-number: ${{ steps.pr-number.outputs.pr_number }}
```

You can also pass `pr-number` in a `workflow_dispatch` workflow to label a pull
request manually.

## Prerelease workflow

Release Drafter supports prerelease workflows. A typical sequence is:

- Publish a stable release, such as `v3.5.0`.
- Merge changes for the next release.
- Publish a prerelease, such as `v3.5.0-rc.1`.
- Merge more changes.
- Publish another prerelease, such as `v3.5.0-rc.2`.
- Publish the next stable release, such as `v3.5.1`.

Use the `prerelease` and `prerelease-identifier` action inputs or configuration
keys to draft stable releases and prereleases.

```yaml
jobs:
  update_full_release_draft:
    runs-on: ubuntu-slim
    steps:
      - uses: release-drafter/release-drafter@v8
        with:
          prerelease: false # the default
          # Add the remaining configuration here.
  update_prerelease_draft:
    runs-on: ubuntu-slim
    steps:
      - uses: release-drafter/release-drafter@v8
        with:
          prerelease: true
          # Use a Semantic Versioning identifier such as alpha, beta, or rc.
          prerelease-identifier: 'rc'
```

Both jobs run in parallel for changes to the configured branch.

- `update_full_release_draft` collects changes since `v3.5.0` in a draft for
  `v3.5.1`, `v3.6.0`, or `v4.0.0`, according to the configuration.
- `update_prerelease_draft` collects changes since the last published
  prerelease. If no published prerelease exists, it collects changes since
  `v3.5.0` in a draft for `v3.5.0-rc.1`. If `v3.5.0-rc.1` exists, it collects
  changes since that release in a draft for `v3.5.0-rc.2`.

Set `publish: true` on `update_prerelease_draft` to publish each prerelease
without manual approval. This setting removes the manual review of the
prerelease contents.

> [!IMPORTANT]
>
> - `prerelease-identifier` is optional when `prerelease` is enabled. Without an
>   identifier, the release tag might not be a valid Semantic Versioning
>   prerelease tag.
> - A configuration-file `prerelease-identifier` enables `prerelease: true`
>   unless the workflow has a `prerelease: false` action input. A
>   `prerelease-identifier` action input always enables `prerelease: true`.
> - Prereleases always use `latest: false`, including when a prerelease
>   identifier enables prerelease mode automatically.

Set `include-pre-releases: true` to include changes since the last prerelease
instead of the last stable release. The stable release body then contains only
changes after the last prerelease.

## Projects that do not use Semantic Versioning

If your project does not follow [Semantic Versioning](https://semver.org), set
`version-template` to define the `$NEXT_{PATCH,MINOR,MAJOR}_VERSION` values.

For example, set `version-template` to `$MAJOR.$MINOR` if the project does not
use patch versions. If the current release is `1.0`, `$NEXT_MINOR_VERSION` is
`1.1`.

## Action inputs

The Release Drafter action accepts optional workflow inputs. Inputs override the
corresponding values in `release-drafter.yml`.

| Input                      | Description                                                                                                                                                                                                                                    |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `config-name`              | Release Drafter configuration target. A relative path starts in the repository's `.github` directory.                                                                                                                                          |
| `token`                    | Access token for GitHub API requests. Default: `${{ github.token }}`.                                                                                                                                                                          |
| `dry-run`                  | Prevents write operations. The action logs the proposed release operation. Default: `false`.                                                                                                                                                   |
| `name`                     | Overrides `name-template` with the specified release name without affecting version resolution. Next version variables in `name` are still expanded.                                                                                           |
| `tag`                      | Overrides `tag-template` with the specified release tag. Literal tags also override the calculated version unless `version` is set; tags containing next version variables are expanded against the calculated version.                        |
| `filter-by-range`          | Filter releases whose tag names satisfy a SemVer range.                                                                                                                                                                                        |
| `version`                  | Overrides the version that Release Drafter calculates.                                                                                                                                                                                         |
| `from`                     | Ref, tag, branch, or commit SHA to use as the change comparison baseline. This value does not select the release version or the draft release to update.                                                                                       |
| `publish`                  | Publishes the created or updated release immediately. Set it from an earlier version-detection step, such as [`salsify/action-detect-and-tag-new-version`](https://github.com/salsify/action-detect-and-tag-new-version).                      |
| `prerelease`               | Creates a prerelease and includes changes since the previous prerelease when one exists. Default: `false`.                                                                                                                                     |
| `prerelease-identifier`    | Sets the prerelease identifier, such as `alpha`, `beta`, or `rc`. This input enables `prerelease`. Default: `''`.                                                                                                                              |
| `include-pre-releases`     | Includes prereleases when Release Drafter selects the last published release. This input has no effect when `prerelease` is `true`. Default: `false`.                                                                                          |
| `latest`                   | Controls whether GitHub marks the created or updated release as latest.                                                                                                                                                                        |
| `discussion-category-name` | Name of the GitHub Discussion category to create and link a discussion to when publishing a release. Only applies when `publish` is `true` and requires `discussions: write` permission.                                                       |
| `commitish`                | The release target. Use a branch, commit SHA, fully qualified tag, or pull request ref. Release Drafter resolves tag and pull request refs to commit SHAs. A pull request merge ref forces dry-run mode because its merge commit is temporary. |
| `header`                   | Text to add before the template body.                                                                                                                                                                                                          |
| `footer`                   | Text to add after the template body.                                                                                                                                                                                                           |
| `files`                    | Newline-separated glob patterns of files to upload as release assets. See [Upload release assets](#upload-release-assets).                                                                                                                     |
| `if-no-files-found`        | The desired behavior if a pattern in `files` matches no files: `warn` (default), `error`, or `ignore`.                                                                                                                                         |

## Upload release assets

Set `files` to attach build outputs to the drafted release. Each line is a glob
pattern relative to the working directory (negation patterns starting with `!`
are not supported).

- Matched files upload under their file name and replace any existing asset with
  the same name, so every run refreshes the draft's assets.
- Directories and broken symlinks are skipped, and duplicate asset names fail
  before the release is updated.
- Use `if-no-files-found` (`warn` by default, `error`, or `ignore`) to control
  what happens when a pattern matches no files.
- With `publish: true`, assets are uploaded to the draft before publishing it
  (use `if-no-files-found: error` to avoid publishing a release with missing
  assets). With `dry-run: true`, matched files are only logged.
- The CLI also supports `--files` (repeatable or newline-separated) and
  `--if-no-files-found` across GitHub, Gitea, Forgejo, and GitLab. See
  [`packages/release-drafter/README.md`](packages/release-drafter/README.md)
  for CLI usage.

```yaml
steps:
  # Earlier steps build or download the files into artifacts/.
  - uses: release-drafter/release-drafter@v8
    with:
      files: |
        artifacts/**/*.zip
        artifacts/checksums.txt
```

## Action outputs

The Release Drafter action sets outputs for later workflow steps.

| Output             | Description                                                                                                                          |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `id`               | The ID of the release that was created or updated.                                                                                   |
| `name`             | The name of this release.                                                                                                            |
| `tag_name`         | The name of the tag associated with this release.                                                                                    |
| `labels`           | A JSON array of unique, sorted labels matched by configuration conditions on included merged PRs and issues. Empty results are `[]`. |
| `pull_requests`    | A JSON array of unique, sorted numbers of included merged PRs. Empty results are `[]`.                                               |
| `body`             | The body of the drafted release.                                                                                                     |
| `html_url`         | The URL for viewing the release. For example, `https://github.com/octocat/Hello-World/releases/v1.0.0`.                              |
| `upload_url`       | The URL for uploading release assets.                                                                                                |
| `resolved_version` | Version from the [version resolver](#version-resolver). Example: `6.3.1`.                                                            |
| `major_version`    | Major component of the resolved version. Example: `6` for `6.3.1`.                                                                   |
| `minor_version`    | Minor component of the resolved version. Example: `3` for `6.3.1`.                                                                   |
| `patch_version`    | Patch component of the resolved version. Example: `1` for `6.3.1`.                                                                   |

The `labels` output contains the actual labels present on included merged pull
requests and included issues (linked issues when `use-linked-issues: true` and
closed issues when `include-issues: true`) that match successful `label` or
`labels` conditions in the configuration (never raw wildcard or regex pattern
strings). It includes matching pre-include conditions and selected changelog
and version-resolver categories. It respects `labels-mode`, `exclude-label` /
`exclude-labels` (`exclude-labels-mode`), `change-type` / `change-types`,
category exclusivity, and any title or path predicates in the same condition.
Excluded labels, labels from failed conditions, unselected categories, excluded
changes, or labels not referenced by the configuration are omitted. Title-only,
path-only, exclude-only, and fallback matches add no labels. To restrict a
condition's `labels` output to pull requests only (for example, for PR-driven
deployment automation when `include-issues: true`), add
`change-type: pull-request` to the condition.

The `pull_requests` output contains unique, ascending-sorted numbers of merged
pull requests included in the release after `pre-include` and `pre-exclude`
filtering. It includes categorized, fallback, uncategorized, and grouped pull
requests, even when they match no label conditions or the release template omits
`$CHANGES`. Pull requests excluded by `pre-include` or `pre-exclude` and direct
commits without pull request associations are omitted.

Both outputs cover the comparison range used to draft the release and are also
set in dry-run mode. Empty results or no available comparison base produce `[]`.

Use `labels` to select later workflow steps, for example deploying a service
when one of the included pull requests matches a configured `api/user` label
condition:

```yaml
- uses: release-drafter/release-drafter@v7
  id: release
- name: Deploy user service
  if: contains(fromJSON(steps.release.outputs.labels), 'api/user')
  run: ./deploy-user-service.sh
```

Use `pull_requests` in a downstream step—or pass it through job outputs to a
separate job with its own `permissions`—when automation needs to inspect
included pull requests, for example commenting on merged pull requests or their
linked issues without granting the Release Drafter job `pull-requests: write` or
`issues: write`:

```yaml
jobs:
  release:
    runs-on: ubuntu-latest
    permissions:
      contents: write
      pull-requests: read
    outputs:
      pull_requests: ${{ steps.release.outputs.pull_requests }}
      tag_name: ${{ steps.release.outputs.tag_name }}
    steps:
      - uses: release-drafter/release-drafter@v8
        id: release
        with:
          publish: true

  comment:
    needs: release
    if: needs.release.outputs.pull_requests != '[]'
    runs-on: ubuntu-latest
    permissions:
      pull-requests: write
    steps:
      - name: Comment on included pull requests
        uses: actions/github-script@v8
        env:
          PULL_REQUESTS: ${{ needs.release.outputs.pull_requests }}
          TAG_NAME: ${{ needs.release.outputs.tag_name }}
        with:
          script: |
            for (const number of JSON.parse(process.env.PULL_REQUESTS)) {
              await github.rest.issues.createComment({
                owner: context.repo.owner,
                repo: context.repo.repo,
                issue_number: number,
                body: `Released in ${process.env.TAG_NAME}.`,
              })
            }
```

Drafter and Check PR return labels as JSON arrays. The Autolabeler action's
existing `labels` output remains a comma-separated list of matched labels.

## GitHub Enterprise Server (GHES)

The GitHub Actions runtime creates the GitHub client through the GitHub adapter.
It passes the action token and the runtime
`GITHUB_SERVER_URL`, `GITHUB_API_URL`, and `GITHUB_GRAPHQL_URL` values to the
GitHub adapter. If the GitHub Enterprise Server instance supports the required
REST and GraphQL APIs, the same workflow can target it without
`github.com`-specific configuration.

## HTTP proxies

Release Drafter uses Node.js 24's built-in `fetch` for GitHub API requests. If
your workflow or self-hosted runner routes outbound traffic through an HTTP/HTTPS
proxy (`HTTP_PROXY`, `HTTPS_PROXY`, `NO_PROXY`, or their lowercase equivalents),
set `NODE_USE_ENV_PROXY=1` in the workflow `env:` block or in the self-hosted
runner's `.env` file so Node.js applies those proxy settings:

```yaml
- uses: release-drafter/release-drafter@v8
  env:
    NODE_USE_ENV_PROXY: '1'
```

If proxy environment variables are present without `NODE_USE_ENV_PROXY=1` (or
`--use-env-proxy`), Release Drafter emits a warning with setup instructions.

## Adopters

A non-exhaustive list of the projects and organizations using Release Drafter
lives in [ADOPTERS.md](ADOPTERS.md). If you use Release Drafter, please add
yourself.

## Security

See [SECURITY.md](SECURITY.md) for supported versions and how to report security
vulnerabilities privately. Do not open public GitHub issues for security
vulnerabilities.

## Contributing

See [CONTRIBUTING.md](docs/CONTRIBUTING.md) for contribution instructions.
First-time and returning contributors must complete
[human self-review](docs/CONTRIBUTING.md#human-review-before-submission) before
publishing their changes. Use the pull request checklist to confirm policy
agreement and self-review; no separate bot acknowledgement comment is required.

After installing dependencies, run `vp hooks enable` once per clone to enable
pre-commit checks. With the local CLI, use `npm exec -- vp hooks enable`.

Maintainers: see [Releasing](docs/CONTRIBUTING.md#releasing) for the release PR
flow and its protected GitHub and npm environments.

> [!IMPORTANT]
>
> Before pushing, run `vp run ci` to check formatting, lint, type-check, test, and
> regenerate all build artifacts. Lint warnings fail the checks. The CI pipeline
> enforces that no uncommitted changes remain after these steps.

For help, open
[a GitHub issue](https://github.com/release-drafter/release-drafter/issues/new).
