# Autolabeler action

This directory contains the public action entrypoint for Autolabeler. Use the
repository root to run the Drafter action.

```yaml
steps:
  # Runs Autolabeler.
  - uses: release-drafter/release-drafter/autolabeler@v8
  # Runs Drafter.
  - uses: release-drafter/release-drafter@v8
```

Pass the optional `pr-number` input to fetch and label a specific pull request
from events such as `workflow_run` or `workflow_dispatch`. See the
[Autolabeler documentation](../README.md#autolabeler) for configuration,
inputs, and a `workflow_run` example for fork pull requests.
