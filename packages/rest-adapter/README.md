# @release-drafter/rest-adapter

This private workspace package contains the shared REST implementation for
Gitea-compatible `ForgeAdapter` instances. The package is not published
separately.

The package provides:

- native `fetch` transport with configurable server and API URLs,
  authentication, logging, timeouts, pagination limits, commit limits, and
  concurrency limits
- complete comparison validation using `total_commits`
- merged pull request lookup for each comparison commit
- normalized commits, pull requests, labels, optional fields, changed files,
  contributor status, refs/tags, and releases
- conservative new-contributor detection within the configured,
  author-filtered pull request history
- token redaction in transport and HTTP errors

The package exports the shared `GiteaRestAdapter` base class along with the
concrete `GiteaAdapter` and `ForgejoAdapter` implementations. Separate adapter
instances prevent shared mutable state.

The `preserveQualifiedRefs` option controls the handling of fully qualified
branch and tag refs. `GiteaAdapter` (`preserveQualifiedRefs: false`) normalizes
refs for versions that require short branch names or commit SHAs.
`ForgejoAdapter` (`preserveQualifiedRefs: true`) preserves the full refs that it
supports.

## Safety behavior

The adapter rejects comparison responses that time out or exceed commit limits.
It also rejects responses that omit completeness metadata or contain fewer
commits than reported. The adapter rejects pagination when a page or item limit
is reached before the final page.

If the configured history limit cannot confirm a new contributor, the adapter
emits a warning. It does not mark the pull request author as new.

The adapter paginates contributor history with its configured `pageSize` limit
(default 50) and stops early as soon as a prior contribution is proven. The
adapter's item and page limits still apply. Valid total count headers take
precedence over short pages. This supports servers that return fewer items than
the requested page size.

The default limits permit 499 comparison commits and 1,000 changed files, which
matches the item limit and the default capacity of 20 pages with 50 items per
page.

## Declarations

Workspace builds emit declarations for `GiteaRestAdapter`, `GiteaAdapter`,
`ForgejoAdapter`, default limits, option types, and limit types. Package type
entrypoints match the runtime entrypoints.
