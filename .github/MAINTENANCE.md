# Code-owner maintenance

Dependency upgrades are managed by code owners through Renovate and coordinated
maintenance changes.

## Updating Vite+

Upgrade Vite+ as one toolchain. Renovate uses `group:vitePlus` to group Vite+
and Vitest candidates, but grouping alone does not select compatible versions.
Keep the seven-day release-age policy and use the selected Vite+ release as the
source of truth, rather than independently choosing the latest Vite or Vitest.

Read the target release's pins before changing dependencies:

```sh
npm view vite-plus@<version> dependencies.vite dependencies.vitest
```

Update `vite-plus` in the root and every workspace manifest, the root `vite`
override to that exact npm alias, and the root `vitest` dependency, override,
and `@vitest/coverage-v8` dependency to that release's Vitest version. Alternatively,
run the target release's migrator as described in the
[Vite+ upgrade guide](https://viteplus.dev/guide/upgrade-project).
Use an explicit target version; the global CLI can be a different release.

Run `vp install` to refresh the lockfile, then `vp run check:packages`.
The existing package guard compares root and workspace pins with the installed
Vite+ release's dependency metadata. This catches overrides that silently replace
its required core or Vitest versions. The existing `vp run check:workspaces`
task includes this guard alongside Knip's dependency checks, and runs as part of
`vp run ci`. Frozen installation and the test/build suites validate the resulting
installed dependency graph.
Run `vp run ci` to verify the upgrade and regenerate the tracked action bundles;
toolchain changes also trigger the CI forge conformance matrix.

If a grouped Renovate PR selects an incompatible component, align it to the
selected Vite+ release before merging. Native Renovate reconciliation is tracked
in [renovatebot/renovate#45630](https://github.com/renovatebot/renovate/pull/45630).
Once released and deployed to the hosted service, review its `group:vitePlus`
integration; do not configure the unreleased `vitePlusSyncVersions` option yet.
