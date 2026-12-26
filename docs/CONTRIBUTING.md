# Contributing

[fork]: https://github.com/release-drafter/release-drafter/fork
[pr]: https://github.com/release-drafter/release-drafter/compare
[code-of-conduct]: CODE_OF_CONDUCT.md
[license]: ../LICENSE

Thank you for contributing to Release Drafter.

This project uses a [Contributor Code of Conduct][code-of-conduct]. All
contributors must follow it.

By submitting a contribution, you agree that it may be distributed under the
project's [ISC license][license]. You are responsible for reviewing your
submission, including content produced with AI-assisted tools, and for ensuring
that you have the right to submit it.

## Human review before submission

First-time contributors must personally read, understand, and review their changes
before publishing them to this repository. This applies regardless of which tools
produced the changes.

Review the full source and documentation diff, remove unrelated or unintended
changes, and validate the intended behavior. Follow this guide's instructions for
regenerating and checking generated output rather than reviewing generated bundles.
You are responsible for the submission and should be able to explain its changes.
Automated checks and coding-agent review support, but do not replace, your own review.

Use the [pull request template](../.github/pull_request_template.md), including its
Summary, Testing, and Checklist sections. Describe the validation you performed and
any gaps. Only you, the human contributor, should check **I have read and reviewed
my own submission**, after completing that review. Maintainers may ask for further
author review or close pull requests that are not ready for review.

### Instructions for coding agents

When helping prepare a contribution, explicitly ask the human contributor to read
and review the full changes before publishing them to this repository. Use the
repository's pull request template and preserve its sections and checklist
items. Leave **I have read and reviewed my own submission** unchecked for the human
to check themselves; do not check it on their behalf or treat your own review or
passing tests as their confirmation. Do not check policy-agreement items on the
human's behalf either.

## Submitting a pull request

1. [Fork][fork] and clone the repository.
2. Install the dependencies with `vp install`, then enable the commit hooks with
   `vp hooks enable`.
3. Create a branch with `git checkout -b my-branch-name`.
4. Make your change and add tests. Before you push, run `vp run ci`. This
   command checks formatting, lint rules, and types, runs tests, and builds the
   root action bundles and workspace packages. CI fails if the command changes a
   tracked generated file.
5. Push the branch to your fork and [submit a pull request][pr].

Follow these rules when you prepare a pull request:

- Run `vp run fix` to apply formatting and lint fixes, then run `vp run ci`
  and fix each reported error.
- Write and update tests.
- Keep the change focused. Submit independent changes as separate pull requests.
- Use a
  [conventional pull request title](https://www.conventionalcommits.org/en/v1.0.0/),
  such as `feat: add category matching` or `fix(config): handle missing input`.
  Release Drafter uses the pull request title to categorize changes and select
  the version increment.

Open a draft pull request to request early feedback or report a blocker.

## Workspace development

Release Drafter uses Vite+ with npm workspaces. Set up each new clone from the
repository root:

```sh
vp install
vp hooks enable
```

The `packageManager` field pins npm; installation links each workspace under
`packages/*` and updates `package-lock.json`. The repository's `.npmrc` sets
`ignore-scripts=true`, so installation skips the `prepare` script. Enable hooks
explicitly once per clone; `vp hooks status` verifies the setup. The pre-commit
hook runs `vp staged` to format, lint, and type-check staged files.

Use `vp run <name>` for repository scripts. Built-in commands such as `vp check`,
`vp test`, and `vp build` run their tools directly. `vp run build` builds both the
action bundles and workspace libraries; workspace libraries use `vp pack`.
Each package's `vite.config.ts` calls `createWorkspaceConfig(import.meta.dirname)`
from `vite.workspace.config.ts`. The factory resolves package metadata, build
paths, and the test root from that directory, independently of the caller's
working directory. Workspace test commands use their package-local config.
Library builds use `packages/*/tsconfig.build.json` to exclude test declarations.
`vp check` uses the normal TypeScript configurations, including test sources.

Action builds, workspace package builds, source test runs, schema and Action
metadata generation, and Knip checks use Vite Task caching. A cache hit restores
generated outputs and replays the previous result.
The public package caches its bundles and third-party notices in separate tasks,
so a notice cache hit cannot overwrite a newly built bundle.
Source tests also restore coverage reports and fingerprint both coverage
threshold environment variables. Run `vp run --no-cache ci` to execute all checks
fresh, or `vp cache clean` to clear local task results.

Build and artifact-test tasks declare their prerequisites in `vite.config.ts`.
Formatting, GraphQL generation, artifact and package-readiness checks, package
guards, forge conformance, and publication are not cached by default. GraphQL
generation reads GitHub's live schema and must fetch it each time.
Release workflows explicitly disable
task caching. Ordinary CI shares the task cache separately from installed
dependencies; cross-run caching is experimental, so compare cache transfer time
with execution savings before extending it to other jobs.

A global Vite+ installation is optional. Without one, set up the clone with:

```sh
npm ci
npm exec -- vp hooks enable
```

Then invoke the local CLI with `npm exec -- vp run ci` or `npm exec -- vp check`.
The devcontainer runs dependency installation and hook setup automatically.

Toolchain workflows use SHA-pinned `voidzero-dev/setup-vp`. They select Vite+
from `package.json`, Node from `.node-version`, and npm from `packageManager`.
Installation uses `vp install --frozen-lockfile`, which invokes `npm ci` for this
project and respects `.npmrc`. Main CI and forge jobs preserve their installed
dependency caches; other toolchain jobs use the action's package-manager cache.
The forge scope job only runs Node scripts and retains `actions/setup-node`.

### Node.js versions

Workspace packages require Node.js 24.16 or later (matching the GitHub Actions
`node24` runtime and ES2025 features such as `RegExp.escape()`). The root
`package.json` declares the supported development Node.js and npm versions.

Use the exact Node.js version in `.node-version` for development and CI.
`setup-vp` and `actions/setup-node` steps read that file, and `mise.toml` enables
it for local development. The devcontainer uses the Node.js 24 image; check its
installed version against `.node-version` when creating or rebuilding the container.

When changing the minimum Node.js version, update the root and workspace
`package.json` engine declarations, regenerate `package-lock.json`, and update
the root and public package READMEs. Review `.node-version`, the devcontainer
image, Renovate's `@types/node` rule, Vite's build targets, and the Action
`runs.using` values for compatibility. GitHub Action runtimes use major-only
identifiers such as `node24`; Vite's `node24` target specifies JavaScript syntax
compatibility rather than the installed runtime version.

### Workspace layout and commands

The public action entrypoints are `action.yml`, `drafter/action.yml`,
`autolabeler/action.yml`, and `check-pr/action.yml`. The tracked bundles are
under `dist/actions/*/run.js`. Workspace packages provide internal code
boundaries without changing the public action paths.

Edit authored Action fields such as names, branding, and runtime entrypoints in
`src/scripts/action-metadata/**/*.yml`. Input and output definitions live in
`src/scripts/action-metadata-config.ts`. Run `vp run generate:action-metadata` to
regenerate the public manifests; do not edit those generated manifests directly.
Schema generation depends on workspace builds and fingerprints their outputs.

Only the root `dist/` directory is tracked. GitHub runs these JavaScript bundles
directly from the repository. Builds generate `packages/*/dist/`, but Git
ignores these directories. npm includes the generated files when it packs a
workspace package.

Split Drafter end-to-end tests into files by behavior, keeping cases within each
file sequential. `src/tests/setup.ts` selects the directories that need Action
mocks; update it when adding an Action test directory.

Formatting uses Oxfmt through Vite+, with settings in the root `vite.config.ts`.
Oxlint handles linting through `vp lint` and `vp check`. `vp run fix` applies
formatting and lint fixes; `vp check` checks them without editing source files.
Lint warnings fail both `vp lint` and `vp check`; keep the warning count at zero.
`vp check` also checks TypeScript using each file’s project configuration, including
workspace NodeNext resolution and package boundaries. Separate `tsc` runs are not
needed for source validation. Consumer tests still use TypeScript to verify the
published declarations from an isolated project.

Common commands:

- `vp run format` formats supported source, configuration, and Markdown files.
  `vp run format:check` checks formatting without writing changes.

- `vp run ci` runs the standard repository checks and builds generated files. It
  checks formatting, lint rules, dependencies, package settings, and types,
  runs tests, generates schemas, and builds action bundles and workspace packages.
  Tooling tests check script syntax with Node. GitHub Actions sets
  `COVERAGE_THRESHOLD=90` and `BRANCH_COVERAGE_THRESHOLD=90`; set them locally
  to enforce the same statement and branch coverage.
- `vp run test:run` runs source tests. For a focused run, use
  `vp run test:run path/to/file.test.ts`.
- `vp run test:artifacts` builds the action bundles and workspace packages,
  then tests their generated output and package consumers.
- `vp run coverage` prints statement coverage and, in GitHub Actions, adds a
  coverage table to the job summary.
- `vp run check:dependencies` uses Knip to find unused files, unused
  dependencies, and unlisted dependencies. It does not report unused exports.
  It uses Knip's normal parser to avoid raw-transfer buffer allocation failures
  on memory-limited workers, including Mend Renovate.
- `vp run check:dependencies:production` uses Knip strict mode to report
  production imports missing from each private workspace's runtime dependencies.
  Type-only source imports may use development dependencies. The public
  `release-drafter` package bundles private workspaces from development
  dependencies, so its shipped imports are checked by the package consumer
  tests instead.
- `vp run check:packages` checks publication settings and workspace version
  alignment. Only the `release-drafter` package can be published.
- `vp run test:package-readiness` builds and packs the public
  `release-drafter` package. It runs the ESM, NodeNext, CLI, and isolated `npx`
  consumer contracts. It checks the package contents and metadata, then runs an
  offline `npm publish --dry-run` against the same tarball.
- `vp run check:clean` fails if generation leaves unstaged or untracked changes
  relative to the staged tree.
- `vp run build:workspaces` builds workspace packages.

### Forge conformance tests

`vp run test:run` and `vp run ci` do not start containers. Use these commands
to run Docker-backed forge conformance tests:

- `vp run test:conformance:gitea` runs the Gitea image.
- `vp run test:conformance:forgejo` runs the Forgejo image.
- `vp run test:conformance:gitea-forgejo` runs both images through the shared
  `ForgeAdapter` contract.
- `vp run test:conformance:gitlab` runs the GitLab suite serially and uses
  extended startup and teardown timeouts. It uses a GitLab CE image from
  [`jetersen/gitlab-ce-warm`](https://github.com/jetersen/gitlab-ce-warm) with
  Omnibus configuration and the test project already applied, so it starts in
  seconds without Sidekiq. Changes to the seeded project belong in that
  repository's `seeds/release-drafter.sh`, followed by an image digest update
  in `src/tests/integration/forge-conformance/images.ts`. The image does not
  run Workhorse, so tests cannot create files or commits through the API. Add
  that data to the seed instead.

The CI matrix tests Gitea, Forgejo, and GitLab. Failed GitLab jobs upload
redacted container logs and fixture metadata. Each job moves Docker's storage
to memory, then starts its forge container with
`node src/tests/integration/forge-conformance/containers.ts start <forge>`
before installing dependencies, and the suite attaches to it when
`FORGE_CONFORMANCE_PRESTARTED=true`. Without that variable, the suites start the
same container definitions with Testcontainers. CI and forge conformance jobs
restore `node_modules` from the Actions cache when `package-lock.json`,
workspace manifests, `.npmrc`, and `.node-version` are unchanged. Renovate updates the pinned images
in `images.ts`.

The CI forge conformance jobs run the matrix for changes to these inputs:

- Source or TypeScript configurations in the core, public package, or adapters
  (`github-adapter`, `rest-adapter`, `gitea-adapter`, `forgejo-adapter`, and
  `gitlab-adapter`). Source scope uses package directories so new shared helpers
  are included automatically. Unit tests and the public CLI entrypoint are excluded.
- The conformance suites and fixtures under `src/tests/integration/forge-conformance`
  and `src/tests/integration/gitlab`, excluding the mocked GitHub unit suite.
- `.github/workflows/ci.yml`, `.node-version`, `.npmrc`, root
  TypeScript configurations, `vitest.forge.config.ts`, `vitest.gitlab.config.ts`,
  or `src/scripts/forge-conformance-router.ts`.
- Runtime dependency or module-resolution settings in the core, public package,
  or adapter manifests. Root manifest triggers are limited to conformance
  commands, Vite+, Vitest, Vite, Testcontainers, installation overrides, and runtime
  and workspace resolution settings.
- Lockfile changes affecting runtime dependencies of those packages, or Vite+, Vitest,
  Vite, and Testcontainers. The router follows transitive, nested, installed
  optional, required peer, and workspace dependencies in both lockfile versions.
  Workspace development dependencies and unused optional peer integrations
  such as coverage and browser runners are excluded.

Formatting, linting, code generation, publication metadata, unrelated unit tests,
CLI, autolabeler, and GitHub Actions changes use normal CI without starting forge
containers. A dependency update still runs the matrix if it changes a runtime
package shared with the forge suites. Shared package source changes remain
conservative triggers even when a particular function is not exercised.

For PRs outside this scope, use a `ci/` source branch containing `gitea`,
`forgejo`, or `gitlab` to run the named forges, for example `ci/gitlab-startup`.
Relevant changes still run all forges regardless of the branch name.
The same changed-file detection applies to pushes to `main`.

Pushes to `ci/` branches select forges by branch name instead of by changed
files. A branch name containing `gitea`, `forgejo`, or `gitlab` runs only those
forges, for example `ci/gitlab-startup`. Other `ci/` branches skip the matrix.
Use these branches to iterate on forge test infrastructure before opening a
pull request.

The workflow runs all forges if the base commit is missing or invalid, Git fails,
or changed dependency inputs cannot be inspected.

The scope job runs the checked-in TypeScript router with the repository's pinned
Node version. It passes fixed pathspec arguments directly to Git without shell
interpolation. The final gate also uses checked-in TypeScript and runs on
Node.js 24.

The shared contract tests the public API, normalized release listing, change
discovery, commitish resolution, release creation, and release updates.
Some forge fixtures also verify default-branch and repository configuration
loading. These commands require a working Docker-compatible daemon. They fail if
the daemon is not available.

The CI package-readiness job checks packaging only. It receives no
credentials and runs npm in offline and dry-run modes. It disables provenance
and grants only `contents: read`.

Only `.github/workflows/npm-publish.yml` may publish to npm. It uses npm trusted
publishing with GitHub OIDC and the protected `npm` environment; it does not use
a long-lived npm token. The trusted publisher must specify `npm-publish.yml`,
the `release-drafter/release-drafter` repository, and the `npm` environment.
Keep direct publishing and dist-tag management disabled; staging is always
allowed. Do not make a scoped `@release-drafter/*` workspace
publishable.

## Issue management policy

A bot manages stale issues with this policy:

Issues with the `info-needed` label become stale after 30 days without activity.
The repository closes the issue after a further 7 days without a response.

The stale bot asks for the missing information. A response removes the stale
label and keeps the issue open.

The policy has these purposes:

- Keep the issue tracker focused on active issues.
- Request missing information within a defined time.
- Close inactive discussions.

If the bot closes your issue, add the requested information in a comment or open
a new issue.

## Releasing

1. Run the **Release** workflow on `main`. Use `auto` for Release Drafter's
   proposed version, or enter `patch`, `minor`, `major`, or an exact stable version.
2. Review the generated version PR and merge it using GitHub's merge or squash
   method after checks pass. Release Drafter publishes the immutable GitHub
   release and updates the major tag automatically.
3. Approve the **Publish npm Package** workflow through the `npm` environment.
4. Review and approve the staged package on npm with 2FA to make it public.

Release PRs are excluded from the changelog automatically. Changelog entries
omit Conventional Commit prefixes.

A later push to `main` retries failed GitHub publication. For a failed npm
publication, rerun **Publish npm Package** with the existing release tag.

## Resources

- [How to Contribute to Open Source](https://opensource.guide/how-to-contribute/)
- [Using Pull Requests](https://help.github.com/articles/about-pull-requests/)
- [GitHub Help](https://help.github.com)
