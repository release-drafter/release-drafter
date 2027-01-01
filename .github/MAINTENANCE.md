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

If a grouped Renovate PR selects an incompatible component—or a vulnerability
alert splits `vite-plus` out of `group:vitePlus` into a standalone `[SECURITY]`
PR—align the toolchain to the selected Vite+ release in one commit before
merging. Native Renovate reconciliation is tracked in
[renovatebot/renovate#45630](https://github.com/renovatebot/renovate/pull/45630).
Once released and deployed to the hosted service, review its `group:vitePlus`
integration; do not configure the unreleased `vitePlusSyncVersions` option yet.

## Action build diagnostics

Generate an on-demand Rolldown build report from the repository root:

```sh
vp run build:actions:report
```

This uncached task builds all three Actions with the normal build settings and
experimental report collection enabled. Diagnostic bundles go to
`node_modules/.vite/action-report`; tracked `dist/` bundles are not overwritten.
The task is opt-in and is not part of CI or release builds.

Reports are written to:

```text
node_modules/.rolldown/report/node_modules/.vite/action-report/
```

Start with `entry.md`, then use:

- `packages.md` for large dependencies and multiple bundled versions.
- `chunks.md` for chunk sizes and duplicated modules.
- `graph.md` for each Action's static initial load and retained module sizes.
- `timing.md` for build stages and plugin costs.
- `metrics.json` for machine-readable counts, byte sizes, and timings.
- `delta.md` for changes from the previous report build (available after a second
  run).

Review report metadata rather than generated JavaScript. Byte counts are
uncompressed bundle measurements, not startup-time measurements; summed plugin
timings can exceed elapsed build time because hooks overlap. Report collection
adds overhead, so use ordinary builds for performance comparisons too.
Treat size findings as leads: verify behavior with the existing tests before
changing dependency resolution or imports.

To compare several experiments against a fixed baseline, copy `.state.json` to
`baseline.json` within the report directory. Later reports include that comparison;
delete `baseline.json` to stop using it. Reports and diagnostic bundles are ignored
under `node_modules`, and `npm ci` removes them. Copy a baseline elsewhere before
a clean installation if it needs to survive. The experimental report format may
change with Rolldown upgrades.
